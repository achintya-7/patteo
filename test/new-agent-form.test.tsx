import { describe, expect, test } from "bun:test";
import { testRender } from "@opentui/react/test-utils";
import { DEFAULT_SETTINGS } from "../src/config/settings";
import { AppContext } from "../src/stores/context";
import { createSessionStore } from "../src/stores/session";
import { createSettingsStore } from "../src/stores/settings";
import { createUiStore } from "../src/stores/ui";
import { NewAgentModal } from "../src/ui/modals/NewAgentModal";

export function harness() {
  const store = createSessionStore();
  store.actions.addHost({ id: "h", label: "h", url: "ws://x/ws" });
  store.actions.setActiveHost("h");
  store.actions.setProjects("h", [{ projectId: "p", projectDisplayName: "proj" } as never]);
  store.actions.setWorkspaces("h", [{ id: "w1", projectId: "p", title: "patteo", workspaceDirectory: "/r/patteo", status: "done" } as never]);
  const ui = createUiStore();
  ui.actions.selectWorkspace("h", "w1");
  ui.actions.openModal({ kind: "newAgent" });
  const created: Record<string, unknown>[] = [];
  const runtimes = {
    get: () => ({
      providers: async () => ({ entries: [
        { provider: "claude", label: "Claude", enabled: true, status: "ready", modes: [{ id: "default", label: "Default" }] },
        { provider: "opencode", label: "OpenCode", enabled: true, status: "ready", modes: [{ id: "build", label: "Build" }] },
      ] }),
      listModels: async (p: string) => ({ models: p === "claude"
        ? [{ id: "haiku", label: "Haiku" }, { id: "sonnet", label: "Sonnet" }, { id: "opus", label: "Opus" }]
        : [{ id: "glm", label: "GLM" }] }),
      createAgent: async (o: Record<string, unknown>) => { created.push(o); return { id: "new-1" }; },
    }),
  } as never;
  const settings = createSettingsStore(DEFAULT_SETTINGS, [], { persist: false });
  return { store, ui, runtimes, settings, created };
}

async function open(h = harness()) {
  const t = await testRender(
    <AppContext.Provider value={h}><box width={100} height={26}><NewAgentModal /></box></AppContext.Provider>,
    { width: 100, height: 26 },
  );
  await Bun.sleep(30);
  await t.renderOnce();
  return { t, ...h };
}

describe("the new-agent form", () => {
  test("down/up move between the rows", async () => {
    const origError = console.error;
    console.error = () => {};
    try {
      const c = await open();
      // The row line itself (the label followed by the value), not any other line that says "Mode".
      const row = (frame: string, name: string) => frame.split("\n").find((l) => new RegExp(`${name}\\s+‹`).test(l)) ?? "";
      // Provider is focused first; ↓ goes to Model, ↓ to Mode, ↑ back to Model.
      expect(row(c.t.captureCharFrame(), "Provider")).toContain("▌");
      c.t.mockInput.pressArrow("down");
      await Bun.sleep(35); await c.t.renderOnce();
      expect(row(c.t.captureCharFrame(), "Model")).toContain("▌");
      c.t.mockInput.pressArrow("down");
      await Bun.sleep(35); await c.t.renderOnce();
      expect(row(c.t.captureCharFrame(), "Mode")).toContain("▌");
      c.t.mockInput.pressArrow("up");
      await Bun.sleep(35); await c.t.renderOnce();
      expect(row(c.t.captureCharFrame(), "Model")).toContain("▌");
      c.t.renderer.destroy();
    } finally { console.error = origError; }
  });

  test("Enter on Model opens the list and the arrows pick a model", async () => {
    const origError = console.error;
    console.error = () => {};
    try {
      const c = await open();
      c.t.mockInput.pressArrow("down"); // Model
      await Bun.sleep(35); await c.t.renderOnce();
      c.t.mockInput.pressEnter(); // browse
      await Bun.sleep(35); await c.t.renderOnce();
      expect(c.t.captureCharFrame()).toContain("Haiku");
      c.t.mockInput.pressArrow("down");
      await Bun.sleep(35); await c.t.renderOnce();
      c.t.mockInput.pressEnter();
      await Bun.sleep(35); await c.t.renderOnce();
      const frame = c.t.captureCharFrame();
      expect(frame).toContain("Sonnet"); // the row now shows the picked model
      expect(frame).not.toContain("Haiku"); // and the list is closed
      c.t.renderer.destroy();
    } finally { console.error = origError; }
  });

  test("typing a letter on a row opens its list already filtered", async () => {
    const origError = console.error;
    console.error = () => {};
    try {
      const c = await open(); // Provider row is focused
      c.t.mockInput.pressKey("o"); // OpenCode
      await Bun.sleep(35); await c.t.renderOnce();
      const frame = c.t.captureCharFrame();
      expect(frame).toContain("OpenCode");
      expect(frame).not.toContain("Claude"); // filtered out, not merely scrolled away
      c.t.mockInput.pressEnter();
      await Bun.sleep(35); await c.t.renderOnce();
      expect(c.t.captureCharFrame()).toContain("OpenCode"); // the Provider row now shows it
      c.t.renderer.destroy();
    } finally { console.error = origError; }
  });
});
