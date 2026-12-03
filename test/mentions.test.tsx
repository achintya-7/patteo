import { describe, expect, test } from "bun:test";
import { testRender } from "@opentui/react/test-utils";
import { DEFAULT_SETTINGS } from "../src/config/settings";
import { AppContext } from "../src/stores/context";
import { createSessionStore } from "../src/stores/session";
import { createSettingsStore } from "../src/stores/settings";
import { createUiStore } from "../src/stores/ui";
import { Composer } from "../src/ui/agent/Composer";
import { applyMention, filterMentions, mentionAt, scoreMention } from "../src/ui/agent/mentions";

describe("@mentions", () => {
  test("a mention is an @ at a word start with no space after it", () => {
    expect(mentionAt("@au", 3)).toEqual({ start: 0, query: "au" });
    expect(mentionAt("look at @src/a", 15)).toEqual({ start: 8, query: "src/a" });
    expect(mentionAt("mail me@example.com", 18)).toBeNull(); // not at a word start
    expect(mentionAt("@src/a and more", 17)).toBeNull(); // a space ends it
    expect(mentionAt("no mention", 10)).toBeNull();
    expect(mentionAt("(@x", 3)).toEqual({ start: 1, query: "x" }); // after "(" counts as a start
  });

  test("file names beat folders, and gaps cost", () => {
    expect(scoreMention("src/auth.ts", "auth")).toBeLessThan(scoreMention("auth-docs/setup.md", "auth"));
    expect(scoreMention("src/auth.ts", "zzz")).toBe(-1);
    expect(filterMentions(["src/auth.ts", "auth-docs/setup.md", "README.md"], "auth")).toEqual(["src/auth.ts", "auth-docs/setup.md"]);
    expect(filterMentions(["b/x.ts", "a/x.ts"], "x.ts")).toEqual(["a/x.ts", "b/x.ts"]); // shorter path first
    expect(filterMentions(["a", "b"], "", 1)).toHaveLength(1);
  });

  test("picking one replaces the token and puts the cursor after it", () => {
    expect(applyMention("see @au please", 7, "src/auth.ts")).toEqual({ text: "see @src/auth.ts  please", cursor: 17 });
    expect(applyMention("@x", 2, "a.ts")).toEqual({ text: "@a.ts ", cursor: 6 });
    expect(applyMention("nothing", 7, "a.ts")).toEqual({ text: "nothing", cursor: 7 });
  });
});

async function composer(send: (t: string) => void = () => {}) {
  const store = createSessionStore();
  store.actions.addHost({ id: "h", label: "h", url: "ws://x/ws" });
  store.actions.setActiveHost("h");
  store.actions.setAgents("h", [{ id: "a", status: "idle", cwd: "/r", workspaceId: "w", updatedAt: new Date().toISOString(), provider: "claude", model: "m", title: "A" } as never]);
  const ui = createUiStore();
  ui.actions.setFocus("composer");
  const settings = createSettingsStore(DEFAULT_SETTINGS, [], { persist: false });
  let asked = 0;
  const runtimes = {
    get: () => ({
      send: async (_id: string, text: string) => send(text),
      mentionFiles: async () => { asked++; return ["src/auth.ts", "src/app.tsx", "README.md"]; },
    }),
  } as never;
  const t = await testRender(
    <AppContext.Provider value={{ store, ui, runtimes, settings }}>
      <box width={80} height={20}><Composer hostId="h" agentId="a" width={80} /></box>
    </AppContext.Provider>,
    { width: 80, height: 20 },
  );
  await t.renderOnce();
  const tick = async () => { await Bun.sleep(20); await t.renderOnce(); };
  return { t, ui, tick, asked: () => asked };
}

describe("@ in the composer", () => {
  test("typing @ lists the workspace files and Tab completes the highlighted one", async () => {
    const origError = console.error;
    console.error = () => {};
    try {
      const c = await composer();
      for (const ch of "@au") c.t.mockInput.pressKey(ch);
      await c.tick();
      expect(c.t.captureCharFrame()).toContain("@src/auth.ts");
      c.t.mockInput.pressTab();
      await c.tick();
      expect(c.ui.getState().drafts["h:a"]).toBe("@src/auth.ts ");
      expect(c.asked()).toBe(1); // the tree is read once, not per keystroke
      c.t.renderer.destroy();
    } finally {
      console.error = origError;
    }
  });

  test("Enter completes instead of sending while the list is open; arrows move the pick", async () => {
    const origError = console.error;
    console.error = () => {};
    try {
      const sent: string[] = [];
      const c = await composer((x) => sent.push(x));
      for (const ch of "@a") c.t.mockInput.pressKey(ch);
      await c.tick();
      c.t.mockInput.pressArrow("down");
      await c.tick();
      c.t.mockInput.pressEnter();
      await c.tick();
      expect(sent).toEqual([]); // Enter picked a file, it did not send
      // "@a" ranks src/app.tsx first (its file name starts with the query); one ↓ is src/auth.ts.
      expect(c.ui.getState().drafts["h:a"]).toBe("@src/auth.ts ");
      c.t.mockInput.pressEnter(); // now the menu is gone: this sends
      await c.tick();
      expect(sent).toEqual(["@src/auth.ts"]);
      c.t.renderer.destroy();
    } finally {
      console.error = origError;
    }
  });

  test("an email address does not open the list", async () => {
    const origError = console.error;
    console.error = () => {};
    try {
      const c = await composer();
      for (const ch of "me@example.com") c.t.mockInput.pressKey(ch);
      await c.tick();
      expect(c.asked()).toBe(0);
      expect(c.t.captureCharFrame()).not.toContain("@src/auth.ts");
      c.t.renderer.destroy();
    } finally {
      console.error = origError;
    }
  });
});
