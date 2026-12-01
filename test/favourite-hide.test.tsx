import { describe, expect, test } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { testRender } from "@opentui/react/test-utils";
import { DEFAULT_SETTINGS } from "../src/config/settings";
import { installDispatcher } from "../src/keyboard/dispatch";
import { AppContext } from "../src/stores/context";
import { loadUiState, persistUiState } from "../src/stores/persist";
import { createSessionStore } from "../src/stores/session";
import { createSettingsStore } from "../src/stores/settings";
import { createUiStore } from "../src/stores/ui";
import { App } from "../src/ui/App";
import { SLASH_COMMANDS, parseSlash, visibleSlash } from "../src/ui/agent/slash";
import { buildSidebarRows } from "../src/ui/sidebar/model";
import { BtwModal, wrapText } from "../src/ui/modals/BtwModal";
import { menuItems } from "../src/ui/sidebar/menu-model";
import { hideWorkspace, setFavourite } from "../src/ui/sidebar/workspace-actions";

const ws = (id: string, extra: Record<string, unknown> = {}) =>
  ({ id, projectId: "p", projectDisplayName: "proj", name: id, title: id, status: "done", workspaceKind: "local_checkout",
     workspaceDirectory: `/r/${id}`, createdAt: "2026-01-01T00:00:00Z", activityAt: null, statusEnteredAt: null, pinnedAt: null, archivingAt: null, ...extra }) as any;

describe("slash commands with arguments", () => {
  const ctx = { ui: createUiStore(), store: createSessionStore(), runtimes: {} as never };
  test("a name takes the rest of the line as its arguments, by exact name or unique prefix", () => {
    expect(parseSlash("/btw why is auth slow?", SLASH_COMMANDS)).toMatchObject({ command: { name: "btw" }, args: "why is auth slow?" });
    expect(parseSlash("/bt why now?", SLASH_COMMANDS)?.args).toBe("why now?");
    expect(parseSlash("/fork", SLASH_COMMANDS)).toMatchObject({ command: { name: "fork" }, args: "" });
    expect(parseSlash("/nope hi", SLASH_COMMANDS)).toBeNull();
    expect(parseSlash("/m hi", SLASH_COMMANDS)).toBeNull(); // ambiguous: model or mode
    expect(parseSlash("hello /btw", SLASH_COMMANDS)).toBeNull();
  });

  test("/btw only applies with an agent open", () => {
    expect(visibleSlash(ctx as never).some((c) => c.name === "btw")).toBe(false); // needs an agent
  });
});

describe("favourite", () => {
  test("is the daemon pin: the row updates at once, is put back when the daemon refuses, sorted first", async () => {
    const store = createSessionStore();
    store.actions.addHost({ id: "h", label: "h", url: "ws://x/ws" });
    store.actions.setWorkspaces("h", [ws("a", { activityAt: "2026-02-01T00:00:00Z" }), ws("b", { activityAt: "2026-03-01T00:00:00Z" })]);
    const ui = createUiStore();
    const calls: [string, boolean][] = [];
    let refuse = false;
    const runtimes = { get: () => ({ setPinned: async (id: string, p: boolean) => { if (refuse) throw new Error("daemon said no"); calls.push([id, p]); } }) } as never;
    const ctx = { ui, store, runtimes, hostId: "h" };
    const order = () => buildSidebarRows({ hostId: "h", projects: {}, workspaces: store.getState().hosts.h!.workspaces, agents: {}, collapsed: {} })
      .filter((r) => r.kind === "workspace").map((r) => (r as any).workspaceId);
    expect(order()).toEqual(["b", "a"]);
    setFavourite(ctx, "a");
    await Bun.sleep(5);
    expect(calls).toEqual([["a", true]]);
    expect(order()).toEqual(["a", "b"]); // pinned first
    setFavourite(ctx, "a");
    await Bun.sleep(5);
    expect(calls.at(-1)).toEqual(["a", false]);
    refuse = true;
    setFavourite(ctx, "a");
    expect(store.getState().hosts.h!.workspaces.a!.pinnedAt).not.toBeNull(); // optimistic
    await Bun.sleep(5);
    expect(store.getState().hosts.h!.workspaces.a!.pinnedAt).toBeNull(); // rolled back
  });
});

describe("hidden workspaces", () => {
  const input = (hidden: Record<string, true>, show = false) => ({
    hostId: "h", projects: { p: { projectId: "p", projectDisplayName: "proj" } as any, q: { projectId: "q", projectDisplayName: "only-hidden" } as any },
    workspaces: { a: ws("a"), b: ws("b"), c: ws("c", { projectId: "q" }) }, agents: {} as any, collapsed: {} as any, hidden, showHiddenWorkspaces: show,
  });

  test("hiding takes the workspace out; the project stays with its count; showing lists it dimmed", () => {
    const hidden = { "h:a": true as const, "h:c": true as const };
    const rows = buildSidebarRows(input(hidden));
    expect(rows.filter((r) => r.kind === "workspace").map((r: any) => r.workspaceId)).toEqual(["b"]);
    const p = rows.find((r) => r.kind === "project" && r.projectId === "p") as any;
    expect(p).toMatchObject({ workspaceCount: 1, hiddenCount: 1 });
    expect(rows.find((r) => r.kind === "project" && r.projectId === "q")).toMatchObject({ workspaceCount: 0, hiddenCount: 1 });
    const shown = buildSidebarRows(input(hidden, true));
    // Projects with no activity sort alphabetically after the busy ones ("only-hidden" < "proj").
    expect(shown.filter((r) => r.kind === "workspace").map((r: any) => [r.workspaceId, r.hidden])).toEqual([["c", true], ["a", true], ["b", false]]);
  });

  test("hiding the workspace on screen moves the main pane to the next visible one", () => {
    const store = createSessionStore();
    store.actions.addHost({ id: "h", label: "h", url: "ws://x/ws" });
    store.actions.setWorkspaces("h", [ws("a"), ws("b")]);
    const ui = createUiStore();
    ui.actions.selectWorkspace("h", "a");
    const ctx = { ui, store, runtimes: { get: () => ({}) } as never, hostId: "h" };
    hideWorkspace(ctx, "a");
    expect(ui.getState().hiddenWorkspaces).toEqual({ "h:a": true });
    expect(ui.getState().selectedWorkspace.h).toBe("b");
    ui.actions.selectWorkspace("h", "b");
    hideWorkspace(ctx, "b"); // last one: nothing left to show
    expect(ui.getState().selectedWorkspace.h).toBeUndefined();
  });

  test("archiving a workspace forgets that it was hidden; a hidden row can be unhidden from its menu", () => {
    const store = createSessionStore();
    store.actions.addHost({ id: "h", label: "h", url: "ws://x/ws" });
    store.actions.setWorkspaces("h", [ws("a")]);
    const ui = createUiStore();
    ui.actions.hideWorkspace("h", "a");
    const menu = menuItems({ projects: {}, workspaces: { a: ws("a") }, agents: {}, collapsed: {}, hidden: { "h:a": true } }, "h", { kind: "workspace", workspaceId: "a" });
    expect(menu.map((i) => i.id)).toContain("unhide");
    expect(menu.map((i) => i.id)).not.toContain("hide");
    ui.actions.forgetWorkspace("h", "a");
    expect(ui.getState().hiddenWorkspaces).toEqual({});
    ui.actions.showWorkspace("h:a"); // already gone: no-op, no throw
    expect(ui.getState().hiddenWorkspaces).toEqual({});
  });

  test("hides are saved and survive a restart; junk is dropped", async () => {
    const file = join(mkdtempSync(join(tmpdir(), "patteo-")), "state.json");
    const ui = createUiStore();
    const stop = persistUiState(ui, file, 5);
    ui.actions.hideWorkspace("h", "a");
    ui.actions.toggleHiddenWorkspaces();
    await Bun.sleep(30);
    stop();
    expect(loadUiState(file)).toMatchObject({ hiddenWorkspaces: { "h:a": true }, showHiddenWorkspaces: true });
    await Bun.write(file, JSON.stringify({ hiddenWorkspaces: { "h:a": true, bad: 3 } }));
    expect(loadUiState(file).hiddenWorkspaces).toEqual({ "h:a": true });
  });

  test("f and x in the sidebar favourite and hide the row under the cursor", async () => {
    const origError = console.error;
    console.error = () => {};
    try {
      const store = createSessionStore();
      store.actions.addHost({ id: "h", label: "h", url: "ws://x/ws" });
      store.actions.setActiveHost("h");
      store.actions.setProjects("h", [{ projectId: "p", projectDisplayName: "proj" } as never]);
      store.actions.setWorkspaces("h", [ws("w1", { activityAt: "2026-03-01T00:00:00Z" }), ws("w2")]);
      const ui = createUiStore();
      const pinned: boolean[] = [];
      const runtimes = { get: () => ({ setPinned: async (_id: string, p: boolean) => void pinned.push(p) }) } as never;
      const settings = createSettingsStore(DEFAULT_SETTINGS, [], { persist: false });
      installDispatcher({ ui, store, runtimes, settings, quit: () => {} });
      const t = await testRender(<AppContext.Provider value={{ ui, store, runtimes, settings }}><App /></AppContext.Provider>, { width: 100, height: 28 });
      await t.renderOnce();
      expect(t.captureCharFrame()).toContain("w1");
      t.mockInput.pressKey("f"); // cursor starts on the first workspace row
      await Bun.sleep(10);
      await t.renderOnce();
      expect(pinned).toEqual([true]);
      expect(t.captureCharFrame()).toContain("★ w1");
      t.mockInput.pressKey("x");
      await Bun.sleep(10);
      await t.renderOnce();
      expect(ui.getState().hiddenWorkspaces).toEqual({ "h:w1": true });
      expect(t.captureCharFrame()).not.toContain("w1");
      expect(t.captureCharFrame()).toContain("+1h"); // the project still says one is hidden
      t.renderer.destroy();
    } finally {
      console.error = origError;
    }
  });
});

describe("/btw", () => {
  test("wrapping never loops, even at widths a terminal cannot really show", () => {
    expect(wrapText("one two", 0).join("")).toBe("onetwo"); // clamped to width 1
    expect(wrapText("abcdef", 3)).toEqual(["abc", "def"]);
    expect(wrapText("a\n\nb", 10)).toEqual(["a", "", "b"]);
  });

  test("asks a fork, shows the answer, and leaves the conversation alone", async () => {
    const store = createSessionStore();
    store.actions.addHost({ id: "h", label: "h", url: "ws://x/ws" });
    store.actions.setActiveHost("h");
    store.actions.setWorkspaces("h", [ws("w")]);
    store.actions.setAgents("h", [{ id: "a", status: "idle", cwd: "/r", workspaceId: "w", updatedAt: new Date().toISOString(), provider: "claude", model: "m", title: "A" } as never]);
    const ui = createUiStore();
    ui.actions.selectWorkspace("h", "w");
    ui.actions.updateTabs("h:w", (s) => ({ ...s, tabs: ["a"], active: "a" }));
    const asked: string[] = [];
    const runtimes = { get: () => ({ sideQuestion: async (_id: string, q: string) => { asked.push(q); return { status: "idle", answer: "Auth lives in src/auth.ts.", error: null }; } }) } as never;
    const ctx = { ui, store, runtimes };
    const btw = SLASH_COMMANDS.find((c) => c.name === "btw")!;
    expect(btw.when!(ctx as never)).toBe(true);
    await btw.run(ctx as never, "where is auth?");
    expect(asked).toEqual(["where is auth?"]);
    expect(ui.getState().modal).toEqual({ kind: "btw", question: "where is auth?", status: "done", answer: "Auth lives in src/auth.ts." });
    expect(ui.getState().drafts["h:a"]).toBeUndefined(); // not added to the conversation
  });

  test("no question: says how to use it and asks nothing", async () => {
    const store = createSessionStore();
    store.actions.addHost({ id: "h", label: "h", url: "ws://x/ws" });
    store.actions.setActiveHost("h");
    store.actions.setAgents("h", [{ id: "a", status: "idle", cwd: "/r", workspaceId: "w", updatedAt: new Date().toISOString(), title: "A" } as never]);
    store.actions.setWorkspaces("h", [ws("w")]);
    const ui = createUiStore();
    ui.actions.selectWorkspace("h", "w");
    ui.actions.updateTabs("h:w", (s) => ({ ...s, tabs: ["a"], active: "a" }));
    let called = 0;
    const runtimes = { get: () => ({ sideQuestion: async () => { called++; return {}; } }) } as never;
    await SLASH_COMMANDS.find((c) => c.name === "btw")!.run({ ui, store, runtimes } as never, "  ");
    expect(called).toBe(0);
    expect(ui.getState().modal).toBeNull();
    expect(ui.getState().toasts.at(-1)?.text).toBe("Usage: /btw <question>");
  });

  test("the modal wraps a long answer, asks with a question, then shows it", async () => {
    const origError = console.error;
    console.error = () => {};
    try {
      const ui = createUiStore();
      const store = createSessionStore();
      const settings = createSettingsStore(DEFAULT_SETTINGS, [], { persist: false });
      const long = "Auth lives in src/auth.ts. ".repeat(12);
      const t = await testRender(
        <AppContext.Provider value={{ ui, store, runtimes: { get: () => ({}) } as never, settings }}>
          <BtwModal question="where is auth?" status="done" answer={long} />
        </AppContext.Provider>,
        { width: 100, height: 24 },
      );
      await t.renderOnce();
      const frame = t.captureCharFrame();
      expect(frame).toContain("where is auth?");
      expect(frame).toContain("Auth lives in src/auth.ts.");
      t.mockInput.pressEscape();
      await Bun.sleep(10);
      expect(ui.getState().modal).toBeNull();
      t.renderer.destroy();
    } finally {
      console.error = origError;
    }
  });
});
