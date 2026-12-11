import { describe, expect, test } from "bun:test";
import { testRender } from "@opentui/react/test-utils";
import { DEFAULT_SETTINGS } from "../src/config/settings";
import { AppContext } from "../src/stores/context";
import { createSessionStore } from "../src/stores/session";
import { createSettingsStore } from "../src/stores/settings";
import { createUiStore } from "../src/stores/ui";
import { Composer, composerHandle } from "../src/ui/agent/Composer";
import { APPLESCRIPT_PNG, applescriptPng, clipboardImageCommands, pngImage, readClipboardImage } from "../src/util/clipboard-image";

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
const text = new TextEncoder().encode("just some text");

describe("the clipboard image reader", () => {
  test("only PNG bytes count; the rest is left to the text path", () => {
    expect(pngImage(PNG)).toEqual({ data: Buffer.from(PNG).toString("base64"), mimeType: "image/png" });
    expect(pngImage(text)).toBeNull();
    expect(pngImage(new Uint8Array([0x89, 0x50]))).toBeNull();
    expect(pngImage(null)).toBeNull();
  });

  test("macOS falls back to AppleScript's hex PNG flavour", async () => {
    const hex = Buffer.from(PNG).toString("hex").toUpperCase();
    const out = new TextEncoder().encode(`«data PNGf${hex}»`);
    expect(applescriptPng(out)).toEqual(PNG);
    expect(applescriptPng(new TextEncoder().encode("<<data PNGfZZ>>"))).toBeNull();
    const image = await readClipboardImage("darwin", async (argv) =>
      argv[0] === "osascript" && argv[2] === APPLESCRIPT_PNG[2] ? out : new Uint8Array(),
    );
    expect(image?.data).toBe(Buffer.from(PNG).toString("base64"));
  });

  test("asks the platform's own tool, and tries the next one when the first has no PNG", async () => {
    expect(clipboardImageCommands("darwin")[0]).toEqual(["pbpaste", "-Prefer", "png"]);
    expect(clipboardImageCommands("linux").map((c) => c[0])).toEqual(["wl-paste", "xclip"]);
    const tried: string[] = [];
    const image = await readClipboardImage("linux", async (argv) => {
      tried.push(argv[0]!);
      return argv[0] === "wl-paste" ? text : PNG; // Wayland has text, X11 has the screenshot
    });
    expect(tried).toEqual(["wl-paste", "xclip"]);
    expect(image?.mimeType).toBe("image/png");
    expect(await readClipboardImage("darwin", async () => null)).toBeNull();
    expect(await readClipboardImage("darwin", async () => text)).toBeNull();
  });

  test("on Windows the tool writes a file and prints its path", async () => {
    const image = await readClipboardImage(
      "win32",
      async () => new TextEncoder().encode("/tmp/patteo-clip.png\n"),
      async (p) => (p === "/tmp/patteo-clip.png" ? PNG : null),
    );
    expect(image?.data).toBe(Buffer.from(PNG).toString("base64"));
  });
});

async function composer(send: (text: string, opts?: unknown) => void = () => {}) {
  const store = createSessionStore();
  store.actions.addHost({ id: "h", label: "h", url: "ws://x/ws" });
  store.actions.setActiveHost("h");
  store.actions.setAgents("h", [{ id: "a", status: "idle", cwd: "/r", workspaceId: "w", updatedAt: new Date().toISOString(), provider: "claude", model: "m", title: "A" } as never]);
  const ui = createUiStore();
  ui.actions.setFocus("composer");
  const settings = createSettingsStore(DEFAULT_SETTINGS, [], { persist: false });
  const runtimes = { get: () => ({ send: async (_id: string, text: string, opts?: unknown) => send(text, opts) }) } as never;
  const t = await testRender(
    <AppContext.Provider value={{ store, ui, runtimes, settings }}>
      <box width={80} height={20}><Composer hostId="h" agentId="a" width={80} /></box>
    </AppContext.Provider>,
    { width: 80, height: 20 },
  );
  await t.renderOnce();
  return { t, ui, tick: async () => { await Bun.sleep(25); await t.renderOnce(); } };
}

describe("pasting an image into the message", () => {
  test("shows what is attached and sends it with the message", async () => {
    const origError = console.error;
    console.error = () => {};
    try {
      const sent: { text: string; opts?: unknown }[] = [];
      const c = await composer((text, opts) => sent.push({ text, opts }));
      expect(composerHandle.attachImage({ data: "QUJD", mimeType: "image/png" })).toBe(true);
      await c.tick();
      expect(c.t.captureCharFrame()).toContain("1 image attached");
      for (const ch of "look") c.t.mockInput.pressKey(ch);
      await c.tick();
      c.t.mockInput.pressEnter();
      await c.tick();
      expect(sent).toEqual([{ text: "look", opts: { images: [{ data: "QUJD", mimeType: "image/png" }] } }]);
      expect(c.ui.getState().images["h:a"]).toBeUndefined(); // sent, not stuck
      c.t.renderer.destroy();
    } finally { console.error = origError; }
  });

  test("an image alone is a message, and ^D drops it without sending", async () => {
    const origError = console.error;
    console.error = () => {};
    try {
      const sent: { text: string; opts?: unknown }[] = [];
      const c = await composer((text, opts) => sent.push({ text, opts }));
      composerHandle.attachImage({ data: "QUJD", mimeType: "image/png" });
      await c.tick();
      c.t.mockInput.pressEnter();
      await c.tick();
      expect(sent).toEqual([{ text: "", opts: { images: [{ data: "QUJD", mimeType: "image/png" }] } }]);

      composerHandle.attachImage({ data: "QUJD", mimeType: "image/png" });
      await c.tick();
      c.t.mockInput.pressKey("d", { ctrl: true });
      await c.tick();
      expect(c.ui.getState().images["h:a"]).toBeUndefined();
      expect(c.t.captureCharFrame()).not.toContain("attached");
      c.t.renderer.destroy();
    } finally { console.error = origError; }
  });
});
