/**
 * Opening a folder in a GUI app from a terminal. The argv is built as data so the
 * per-platform differences are testable; the launch itself never throws.
 */

export type AppTarget = "vscode" | "zed" | "finder";

/** macOS needs `open -a` (the apps may not put a CLI on PATH); Linux and Windows have CLIs. */
export function appLaunchArgs(platform: string, target: AppTarget, path: string): string[] {
  if (platform === "darwin") {
    return target === "finder" ? ["open", path] : ["open", "-a", target === "vscode" ? "Visual Studio Code" : "Zed", path];
  }
  if (platform === "win32") {
    return target === "finder" ? ["explorer", path] : [target === "vscode" ? "code" : "zed", path];
  }
  return target === "finder" ? ["xdg-open", path] : [target === "vscode" ? "code" : "zed", path];
}

export interface Launch {
  argv: string[];
  ok: boolean;
}

/** Starts the app and reports whether it could be started at all (not whether it succeeded). */
export function launchApp(platform: string, target: AppTarget, path: string, spawn = spawnDetached): Launch {
  const argv = appLaunchArgs(platform, target, path);
  return { argv, ok: spawn(argv) };
}

function spawnDetached(argv: string[]): boolean {
  try {
    Bun.spawn(argv, { stdio: ["ignore", "ignore", "ignore"] });
    return true;
  } catch {
    return false;
  }
}
