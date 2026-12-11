/**
 * Reading an image off the clipboard, for "paste a screenshot into the message". The
 * clipboard has no portable API, so this asks the platform's own tools and keeps the first
 * answer that really is a PNG.
 */

export interface ClipboardImage {
  /** base64, as the daemon wants it */
  data: string;
  mimeType: "image/png";
}

const PNG_MAGIC = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

/** PNG bytes → the payload, or null when the bytes are something else (text, an old bitmap…). */
export function pngImage(bytes: Uint8Array | null | undefined): ClipboardImage | null {
  if (!bytes || bytes.length < PNG_MAGIC.length) return null;
  if (!PNG_MAGIC.every((b, i) => bytes[i] === b)) return null;
  return { data: Buffer.from(bytes).toString("base64"), mimeType: "image/png" };
}

/**
 * macOS: `pbpaste -Prefer png` works on some setups; AppleScript always has the PNG flavour and
 * prints it as hex (`«data PNGf89504E47…»`), which is what actually answered here.
 */
export const APPLESCRIPT_PNG = ["osascript", "-e", "the clipboard as «class PNGf»"];

export function clipboardImageCommands(platform: string): string[][] {
  if (platform === "darwin") return [["pbpaste", "-Prefer", "png"], APPLESCRIPT_PNG];
  if (platform === "win32") return [["pwsh", "-NoProfile", "-Command", WINDOWS_SCRIPT]];
  // Wayland first, then X11.
  return [
    ["wl-paste", "--type", "image/png"],
    ["xclip", "-selection", "clipboard", "-t", "image/png", "-o"],
  ];
}

/** Saves the clipboard image as a PNG and prints its path; the caller reads the file. */
const WINDOWS_SCRIPT =
  "Add-Type -AssemblyName System.Windows.Forms; Add-Type -AssemblyName System.Drawing; " +
  "$i=[System.Windows.Forms.Clipboard]::GetImage(); " +
  "if ($i) { $p=Join-Path $env:TEMP 'patteo-clip.png'; $i.Save($p,[System.Drawing.Imaging.ImageFormat]::Png); Write-Output $p }";

/** `«data PNGf<hex>»` → bytes; the AppleScript form of the PNG flavour. */
export function applescriptPng(out: Uint8Array | null | undefined): Uint8Array | null {
  if (!out || !out.length) return null;
  const text = new TextDecoder().decode(out);
  const m = /PNGf([0-9A-Fa-f]+)/.exec(text);
  if (!m || m[1]!.length % 2) return null;
  return new Uint8Array(Buffer.from(m[1]!, "hex"));
}

export type RunCommand = (argv: string[]) => Promise<Uint8Array | null>;

/** Runs a command and keeps its stdout; a missing tool or a non-zero exit is just null. */
export const runForBytes: RunCommand = async (argv) => {
  try {
    const proc = Bun.spawn(argv, { stdin: "ignore", stdout: "pipe", stderr: "ignore", timeout: 1500 });
    const bytes = new Uint8Array(await new Response(proc.stdout).arrayBuffer());
    return (await proc.exited) === 0 ? bytes : null;
  } catch {
    return null;
  }
};

export async function readClipboardImage(
  platform: string = process.platform,
  run: RunCommand = runForBytes,
  readFile: (path: string) => Promise<Uint8Array | null> = async (p) => {
    try {
      return new Uint8Array(await Bun.file(p).arrayBuffer());
    } catch {
      return null;
    }
  },
): Promise<ClipboardImage | null> {
  for (const argv of clipboardImageCommands(platform)) {
    const out = await run(argv);
    if (!out || !out.length) continue;
    // Windows writes a file and prints its path instead of the bytes themselves.
    if (platform === "win32") {
      const path = new TextDecoder().decode(out).trim();
      if (!path) continue;
      const image = pngImage(await readFile(path));
      if (image) return image;
      continue;
    }
    const image = pngImage(out) ?? pngImage(applescriptPng(out));
    if (image) return image;
  }
  return null;
}
