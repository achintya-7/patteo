import { describe, expect, test } from "bun:test";
import { testRender } from "@opentui/react/test-utils";
import { DEFAULT_SETTINGS } from "../src/config/settings";
import { installDispatcher } from "../src/keyboard/dispatch";
import { AppContext } from "../src/stores/context";
import { createSessionStore } from "../src/stores/session";
import { createSettingsStore } from "../src/stores/settings";
import { createUiStore } from "../src/stores/ui";
import { App } from "../src/ui/App";
import { RenameWorkspaceModal } from "../src/ui/modals/RenameWorkspaceModal";

const ws = (id: string, extra: Record<string, unknown> = {}) =>
  ({ id, projectId: "p", projectDisplayName: "proj", name: id, title: id, status: "done", workspaceKind: "local_checkout",
     workspaceDirectory: `/r/${id}`, createdAt: "2026-01-01T00:00:00Z", activityAt: null, statusEnteredAt: null, pinnedAt: null, archivingAt: null, ...extra }) as any;

function setup(opts: { title?: string | null; reject?: boolean } = {}) {
  const store = createSessionStore();
  store.actions.addHost({ id: "h", label: "h", url: "ws://x/ws" });
  store.actions.setActiveHost("h");
  store.actions.setProjects("h", [{ projectId: "p", projectDisplayName: "proj" } as never]);
  store.actions.setWorkspaces("h", [ws("w1", { title: opts.title === undefined ? "w1" : opts.title })]);
  // An agent tab, so X would mean "delete agent" outside the sidebar.
  store.actions.setAgents("h", [{ id: "a", status: "idle", cwd: "/r", workspaceId: "w1", updatedAt: new Date().toISOString(), provider: "claude", model: "m", title: "A" } as never]);
  const ui = createUiStore();
  ui.actions.selectWorkspace("h", "w1");
  ui.actions.updateTabs("h:w1", (s) => ({ ...s, tabs: ["a"], active: "a" }));
  ui.actions.setFocus("sidebar");
  const calls: [string, string | null][] = [];
  const runtimes = {
    get: () => ({
      setWorkspaceTitle: async (id: string, title: string | null) => {
        calls.push([id, title]);
        if (opts.reject) throw new Error("daemon said no");
        return { title };
      },
    }),
  } as never;
  const settings = createSettingsStore(DEFAULT_SETTINGS, [], { persist: false });
  installDispatcher({ ui, store, runtimes, settings, quit: () => {} });
  return { store, ui, runtimes, settings, calls };
}

describe("renaming a workspace", () => {
  test("the modal starts from the current name and saves a typed one", async () => {
    const origError = console.error;
    console.error = () => {};
    try {
      const s = setup({ title: null });
      const t = await testRender(
        <AppContext.Provider value={s}><box width={80} height={16}><RenameWorkspaceModal hostId="h" workspaceId="w1" /></box></AppContext.Provider>,
        { width: 80, height: 16 },
      );
      await t.renderOnce();
      expect(t.captureCharFrame()).toContain("Name");
      for (const ch of "brand-new") t.mockInput.pressKey(ch);
      await Bun.sleep(20);
      t.mockInput.pressEnter();
      await Bun.sleep(30);
      expect(s.calls).toEqual([["w1", "brand-new"]]);
      expect(s.store.getState().hosts.h!.workspaces.w1!.title).toBe("brand-new");
      expect(s.ui.getState().modal).toBeNull();
      t.renderer.destroy();
    } finally {
      console.error = origError;
    }
  });

  test("an unchanged name closes without troubling the daemon; Esc cancels", async () => {
    const origError = console.error;
    console.error = () => {};
    try {
      const s = setup();
      const t = await testRender(
        <AppContext.Provider value={s}><box width={80} height={16}><RenameWorkspaceModal hostId="h" workspaceId="w1" /></box></AppContext.Provider>,
        { width: 80, height: 16 },
      );
      await t.renderOnce();
      t.mockInput.pressEnter();
      await Bun.sleep(20);
      expect(s.calls).toEqual([]);
      expect(s.ui.getState().modal).toBeNull();

      s.ui.actions.openModal({ kind: "renameWorkspace", hostId: "h", workspaceId: "w1" });
      await t.renderOnce();
      t.mockInput.pressKey("z");
      await Bun.sleep(20);
      t.mockInput.pressEscape();
      await Bun.sleep(20);
      expect(s.ui.getState().modal).toBeNull();
      expect(s.calls).toEqual([]);
      t.renderer.destroy();
    } finally {
      console.error = origError;
    }
  });

  test("a refused rename puts the old name back and stays open", async () => {
    const origError = console.error;
    console.error = () => {};
    try {
      const s = setup({ title: "keep-me", reject: true });
      s.ui.actions.openModal({ kind: "renameWorkspace", hostId: "h", workspaceId: "w1" });
      const t = await testRender(
        <AppContext.Provider value={s}><box width={80} height={16}><RenameWorkspaceModal hostId="h" workspaceId="w1" /></box></AppContext.Provider>,
        { width: 80, height: 16 },
      );
      await t.renderOnce();
      for (const ch of "!") t.mockInput.pressKey(ch);
      await Bun.sleep(20);
      t.mockInput.pressEnter();
      await Bun.sleep(30);
      expect(s.calls).toEqual([["w1", "keep-me!"]]);
      expect(s.store.getState().hosts.h!.workspaces.w1!.title).toBe("keep-me"); // rolled back
      expect(s.ui.getState().modal?.kind).toBe("renameWorkspace"); // still open on the error
      expect(t.captureCharFrame()).toContain("daemon said no");
      t.renderer.destroy();
    } finally {
      console.error = origError;
    }
  });
});

describe("the sidebar's archive keys and menu", () => {
  test("X archives the row's workspace, even with an agent open (it is not the delete-agent key there)", async () => {
    const origError = console.error;
    console.error = () => {};
    try {
      const s = setup();
      const t = await testRender(<AppContext.Provider value={s}><App /></AppContext.Provider>, { width: 100, height: 28 });
      await t.renderOnce();
      t.mockInput.pressKey("x", { shift: true });
      await Bun.sleep(20);
      await t.renderOnce();
      expect(s.ui.getState().modal).toMatchObject({ kind: "confirm", action: "workspace.archive", payload: { hostId: "h", workspaceId: "w1" } });
      t.renderer.destroy();
    } finally {
      console.error = origError;
    }
  });

  test("lowercase x still hides the workspace", async () => {
    const origError = console.error;
    console.error = () => {};
    try {
      const s = setup();
      const t = await testRender(<AppContext.Provider value={s}><App /></AppContext.Provider>, { width: 100, height: 28 });
      await t.renderOnce();
      t.mockInput.pressKey("x");
      await Bun.sleep(20);
      await t.renderOnce();
      expect(s.ui.getState().hiddenWorkspaces).toEqual({ "h:w1": true });
      expect(s.ui.getState().modal).toBeNull();
      t.renderer.destroy();
    } finally {
      console.error = origError;
    }
  });

  test("the right-click menu offers Rename and Archive, and Rename opens the dialog", async () => {
    const origError = console.error;
    console.error = () => {};
    try {
      const s = setup();
      const t = await testRender(<AppContext.Provider value={s}><App /></AppContext.Provider>, { width: 100, height: 28 });
      await t.renderOnce();
      await t.mockMouse.click(6, 4, 2);
      await Bun.sleep(20);
      await t.renderOnce();
      const frame = t.captureCharFrame();
      expect(frame).toContain("Rename…");
      expect(frame).toContain("Archive…");
      for (let i = 0; i < 4; i++) t.mockInput.pressArrow("down"); // Open, New agent, Favourite, Open in…, Rename…
      t.mockInput.pressEnter();
      await Bun.sleep(20);
      await t.renderOnce();
      expect(s.ui.getState().modal).toEqual({ kind: "renameWorkspace", hostId: "h", workspaceId: "w1" });
      t.renderer.destroy();
    } finally {
      console.error = origError;
    }
  });
});
