import { describe, expect, test } from "bun:test";
import { testRender } from "@opentui/react/test-utils";
import { DEFAULT_SETTINGS } from "../src/config/settings";
import { installDispatcher } from "../src/keyboard/dispatch";
import { AppContext } from "../src/stores/context";
import { createSessionStore } from "../src/stores/session";
import { createSettingsStore } from "../src/stores/settings";
import { createUiStore } from "../src/stores/ui";
import { App } from "../src/ui/App";
import { menuPlacement } from "../src/ui/sidebar/ContextMenu";
import { archiveBody, menuAgentTarget, menuItems, projectWorkspace } from "../src/ui/sidebar/menu-model";

const ws = (id: string, extra: Record<string, unknown> = {}) =>
  ({ id, projectId: "p", projectDisplayName: "proj", name: id, title: id, status: "done", workspaceKind: "local_checkout", workspaceDirectory: `/r/${id}`,
     createdAt: "2026-01-01T00:00:00Z", activityAt: null, statusEnteredAt: null, pinnedAt: null, archivingAt: null, ...extra }) as any;
const agent = (id: string, workspaceId: string, extra: Record<string, unknown> = {}) =>
  ({ id, workspaceId, status: "idle", archivedAt: null, ...extra }) as any;

const host = (extra: Record<string, unknown> = {}) => ({
  projects: { p: { projectId: "p", projectDisplayName: "proj" } as any },
  workspaces: { a: ws("a", { activityAt: "2026-02-01T00:00:00Z" }), b: ws("b", { activityAt: "2026-03-01T00:00:00Z" }) },
  agents: {},
  collapsed: {},
  ...extra,
});

describe("sidebar menu model", () => {
  test("a workspace offers open, new agent, copy path and a danger-styled archive", () => {
    const items = menuItems(host(), "h", { kind: "workspace", workspaceId: "a" });
    expect(items.map((i) => i.id)).toEqual(["open", "newAgent", "copyPath", "archive"]);
    expect(items.find((i) => i.id === "archive")?.danger).toBe(true);
  });

  test("copy path is unavailable without a directory; a project with no workspace cannot start an agent", () => {
    const noDir = host({ workspaces: { a: ws("a", { workspaceDirectory: null, projectRootPath: null }) } });
    expect(menuItems(noDir, "h", { kind: "workspace", workspaceId: "a" }).find((i) => i.id === "copyPath")?.disabled).toBe(true);
    const empty = host({ workspaces: {} });
    expect(menuItems(empty, "h", { kind: "project", projectId: "p" }).find((i) => i.id === "newAgent")?.disabled).toBe(true);
  });

  test("a project's menu folds it and starts agents in its most recent workspace", () => {
    expect(projectWorkspace(host(), "p")?.id).toBe("b");
    expect(menuItems(host(), "h", { kind: "project", projectId: "p" }).map((i) => i.label)).toEqual(["New agent", "Collapse"]);
    expect(menuItems(host({ collapsed: { "h:p": true } }), "h", { kind: "project", projectId: "p" })[1]!.label).toBe("Expand");
    expect(menuAgentTarget(host(), "h", { kind: "project", projectId: "p" })).toEqual({ hostId: "h", workspaceId: "b", cwd: "/r/b", label: "b" });
  });

  test("the archive dialog says how many agents go with the workspace", () => {
    const agents = { x: agent("x", "a", { status: "running" }), y: agent("y", "a"), z: agent("z", "a", { archivedAt: "2026-01-01" }), o: agent("o", "b") };
    expect(archiveBody("a", agents, "a")).toBe('"a" and its 2 agents will be archived. 1 is still working.');
    expect(archiveBody("b", agents, "b")).toBe('"b" and its 1 agent will be archived.');
    expect(archiveBody("c", agents, "c")).toBe('"c" will be archived.');
  });

  test("the menu stays on screen", () => {
    const term = { width: 80, height: 24 };
    expect(menuPlacement(5, 4, 20, 6, term)).toEqual({ left: 5, top: 4 });
    expect(menuPlacement(75, 22, 20, 6, term)).toEqual({ left: 60, top: 17 });
  });
});

function setup() {
  const store = createSessionStore();
  store.actions.addHost({ id: "h", label: "h", url: "ws://x/ws" });
  store.actions.setActiveHost("h");
  store.actions.setProjects("h", [{ projectId: "p", projectDisplayName: "proj" } as never]);
  store.actions.setWorkspaces("h", [ws("w1", { activityAt: "2026-03-01T00:00:00Z" }), ws("w2")]);
  store.actions.setAgents("h", [agent("a1", "w1", { updatedAt: "2026-03-01T00:00:00Z" })]);
  const ui = createUiStore();
  ui.actions.selectWorkspace("h", "w1");
  ui.actions.updateTabs("h:w1", (s) => ({ ...s, tabs: ["a1"], active: "a1", mru: ["a1"] }));
  const archived: string[] = [];
  const runtimes = { get: () => ({ archiveWorkspace: async (id: string) => void archived.push(id) }) } as never;
  const settings = createSettingsStore(DEFAULT_SETTINGS, [], { persist: false });
  installDispatcher({ ui, store, runtimes, settings, quit: () => {} });
  return { store, ui, runtimes, settings, archived };
}

describe("sidebar menu in the app", () => {
  test("right-click opens the menu at the row; Archive… confirms, then drops the workspace's selection and tabs", async () => {
    const origError = console.error;
    console.error = () => {};
    try {
      const s = setup();
      const t = await testRender(
        <AppContext.Provider value={s}><App /></AppContext.Provider>,
        { width: 100, height: 28 },
      );
      await t.renderOnce();
      expect(t.captureCharFrame()).toContain("w1"); // rows: project at y=3, w1 at y=4-5
      await t.mockMouse.click(6, 4, 2);
      await t.renderOnce();
      expect(s.ui.getState().modal).toMatchObject({ kind: "sidebarMenu", hostId: "h", target: { kind: "workspace", workspaceId: "w1" }, x: 6, y: 4 });
      expect(t.captureCharFrame()).toContain("Copy path");

      for (let i = 0; i < 3; i++) t.mockInput.pressArrow("down");
      await Bun.sleep(10);
      await t.renderOnce();
      t.mockInput.pressEnter();
      await Bun.sleep(10);
      await t.renderOnce();
      expect(s.ui.getState().modal).toMatchObject({ kind: "confirm", action: "workspace.archive", payload: "h:w1" });
      expect(t.captureCharFrame()).toContain('"w1" and its 1 agent will be archived');
      expect(s.archived).toEqual([]); // nothing happens until confirmed

      t.mockInput.pressKey("y");
      await Bun.sleep(30);
      await t.renderOnce();
      expect(s.archived).toEqual(["w1"]);
      expect(s.ui.getState().selectedWorkspace.h).toBeUndefined();
      expect(s.ui.getState().tabs["h:w1"]).toBeUndefined();
      t.renderer.destroy();
    } finally {
      console.error = origError;
    }
  });

  test("clicking outside the menu closes it without acting; a left click never opens it", async () => {
    const origError = console.error;
    console.error = () => {};
    try {
      const s = setup();
      const t = await testRender(
        <AppContext.Provider value={s}><App /></AppContext.Provider>,
        { width: 100, height: 28 },
      );
      await t.renderOnce();
      await t.mockMouse.click(6, 4, 0);
      await t.renderOnce();
      expect(s.ui.getState().modal).toBeNull();
      await t.mockMouse.click(6, 4, 2);
      await t.renderOnce();
      expect(s.ui.getState().modal?.kind).toBe("sidebarMenu");
      await t.mockMouse.click(90, 20, 0);
      await t.renderOnce();
      expect(s.ui.getState().modal).toBeNull();
      expect(s.archived).toEqual([]);
      t.renderer.destroy();
    } finally {
      console.error = origError;
    }
  });
});
