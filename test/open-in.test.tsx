import { describe, expect, test } from "bun:test";
import { testRender } from "@opentui/react/test-utils";
import { isLocalHostUrl } from "../src/config/hosts";
import { DEFAULT_SETTINGS } from "../src/config/settings";
import { dispatchGlobal, installDispatcher } from "../src/keyboard/dispatch";
import { AppContext } from "../src/stores/context";
import { createSessionStore } from "../src/stores/session";
import { createSettingsStore } from "../src/stores/settings";
import { createUiStore } from "../src/stores/ui";
import { OpenInModal } from "../src/ui/modals/OpenInModal";
import { appLaunchArgs, launchApp } from "../src/util/open-app";
import { branchUrl, githubRepoFromProjectKey, openTargets } from "../src/ui/workspace/open-in-model";

const workspace = (extra: Record<string, unknown> = {}) =>
  ({ id: "w1", title: "patteo", name: "patteo", workspaceDirectory: "/code/patteo", projectRootPath: "/code/patteo",
     forge: "github", project: { projectKey: "remote:github.com/acme/patteo", checkout: { currentBranch: "feat/x" } },
     githubRuntime: { pullRequest: null }, ...extra }) as never;

describe("open-in targets", () => {
  test("a local workspace offers both editors, Finder, and the branch on GitHub", () => {
    const t = openTargets({ platform: "darwin", local: true, workspace: workspace() });
    expect(t.map((x) => [x.id, x.label])).toEqual([
      ["vscode", "VS Code"],
      ["zed", "Zed"],
      ["finder", "Finder"],
      ["github", "Branch feat/x on GitHub"],
    ]);
    expect(t[0]!.value).toBe("/code/patteo");
    expect(t[3]!.value).toBe("https://github.com/acme/patteo/tree/feat/x");
    expect(t.every((x) => x.kind === (x.id === "github" ? "url" : "path"))).toBe(true);
  });

  test("an open pull request wins over the branch page; slashes in a branch stay slashes", () => {
    const pr = openTargets({ platform: "darwin", local: true, workspace: workspace({ githubRuntime: { pullRequest: { url: "https://github.com/acme/patteo/pull/7", number: 7 } } }) });
    expect(pr.at(-1)).toMatchObject({ id: "github", label: "Pull request #7 on GitHub", value: "https://github.com/acme/patteo/pull/7" });
    expect(branchUrl({ host: "github.com", owner: "a", repo: "b" }, "feat/a b")).toBe("https://github.com/a/b/tree/feat/a%20b");
  });

  test("a remote daemon keeps only the URL: its paths are not on this machine", () => {
    const t = openTargets({ platform: "darwin", local: false, workspace: workspace() });
    expect(t.map((x) => x.id)).toEqual(["github"]);
  });

  test("a non-GitHub forge, or no folder and no repo, offers nothing rather than a wrong link", () => {
    const gitlab = openTargets({ platform: "darwin", local: true, workspace: workspace({ forge: "gitlab", project: { projectKey: "remote:gitlab.com/acme/patteo", checkout: { currentBranch: "main" } } }) });
    expect(gitlab.map((x) => x.id)).toEqual(["vscode", "zed", "finder"]);
    expect(openTargets({ platform: "darwin", local: true, workspace: workspace({ forge: null, workspaceDirectory: null, projectRootPath: null, project: { projectKey: null } }) })).toEqual([]);
  });

  test("project keys parse to a repo, with a .git suffix dropped", () => {
    expect(githubRepoFromProjectKey("remote:github.com/acme/patteo.git")).toEqual({ host: "github.com", owner: "acme", repo: "patteo" });
    expect(githubRepoFromProjectKey("remote:github.com/acme")).toBeNull();
    expect(githubRepoFromProjectKey(null)).toBeNull();
  });
});

describe("launching", () => {
  test("macOS uses open -a for apps and open for Finder; Linux and Windows use their CLIs", () => {
    expect(appLaunchArgs("darwin", "vscode", "/p")).toEqual(["open", "-a", "Visual Studio Code", "/p"]);
    expect(appLaunchArgs("darwin", "zed", "/p")).toEqual(["open", "-a", "Zed", "/p"]);
    expect(appLaunchArgs("darwin", "finder", "/p")).toEqual(["open", "/p"]);
    expect(appLaunchArgs("linux", "vscode", "/p")).toEqual(["code", "/p"]);
    expect(appLaunchArgs("linux", "finder", "/p")).toEqual(["xdg-open", "/p"]);
    expect(appLaunchArgs("win32", "zed", "C:\\p")).toEqual(["zed", "C:\\p"]);
    expect(appLaunchArgs("win32", "finder", "C:\\p")).toEqual(["explorer", "C:\\p"]);
  });

  test("a launcher that cannot start says so instead of throwing", () => {
    expect(launchApp("darwin", "vscode", "/p", () => true)).toEqual({ argv: ["open", "-a", "Visual Studio Code", "/p"], ok: true });
    expect(launchApp("darwin", "vscode", "/p", () => false).ok).toBe(false);
  });

  test("only a loopback daemon is local", () => {
    expect(isLocalHostUrl("ws://127.0.0.1:6767/ws")).toBe(true);
    expect(isLocalHostUrl("ws://localhost:6767/ws")).toBe(true);
    expect(isLocalHostUrl("wss://box.example.com/ws")).toBe(false);
    expect(isLocalHostUrl("not a url")).toBe(false);
  });
});

function withWorkspace(url = "ws://127.0.0.1:6767/ws") {
  const store = createSessionStore();
  store.actions.addHost({ id: "h", label: "h", url });
  store.actions.setActiveHost("h");
  store.actions.setProjects("h", [{ projectId: "p", projectDisplayName: "patteo" } as never]);
  store.actions.setWorkspaces("h", [workspace() as never]);
  const ui = createUiStore();
  ui.actions.selectWorkspace("h", "w1");
  const settings = createSettingsStore(DEFAULT_SETTINGS, [], { persist: false });
  const runtimes = { get: () => ({}) } as never;
  return { store, ui, settings, runtimes };
}

describe("the Open in dialog", () => {
  test("lists the targets and opens the chosen one", async () => {
    const origError = console.error;
    console.error = () => {};
    try {
      const s = withWorkspace();
      const launched: string[][] = [];
      const urls: string[] = [];
      const t = await testRender(
        <AppContext.Provider value={s}>
          <OpenInModal hostId="h" workspaceId="w1"
            launch={(platform, target, path) => { launched.push(appLaunchArgs(platform, target, path)); return { argv: [], ok: true }; }}
            openUrlInBrowser={(u) => { urls.push(u); return true; }} />
        </AppContext.Provider>,
        { width: 90, height: 20 },
      );
      await t.renderOnce();
      const frame = t.captureCharFrame();
      expect(frame).toContain("VS Code");
      expect(frame).toContain("Zed");
      expect(frame).toMatch(/Finder|File manager/); // the label follows the platform
      expect(frame).toContain("Branch feat/x on GitHub");
      t.mockInput.pressEnter(); // first row: VS Code
      await Bun.sleep(10);
      // Whatever this platform launches, for the row that was picked.
      expect(launched).toEqual([appLaunchArgs(process.platform, "vscode", "/code/patteo")]);
      expect(s.ui.getState().modal).toBeNull();
      t.renderer.destroy();
    } finally {
      console.error = origError;
    }
  });

  test("on a remote host the folder rows are absent, and GitHub still opens", async () => {
    const origError = console.error;
    console.error = () => {};
    try {
      const s = withWorkspace("wss://box.example.com/ws");
      const urls: string[] = [];
      const t = await testRender(
        <AppContext.Provider value={s}>
          <OpenInModal hostId="h" workspaceId="w1" openUrlInBrowser={(u) => { urls.push(u); return true; }} />
        </AppContext.Provider>,
        { width: 90, height: 20 },
      );
      await t.renderOnce();
      const frame = t.captureCharFrame();
      expect(frame).not.toContain("VS Code");
      expect(frame).toContain("remote daemon");
      t.mockInput.pressEnter();
      await Bun.sleep(10);
      expect(urls).toEqual(["https://github.com/acme/patteo/tree/feat/x"]);
      t.renderer.destroy();
    } finally {
      console.error = origError;
    }
  });

  test("O opens it for the selected workspace", () => {
    const s = withWorkspace();
    installDispatcher({ ...s, quit: () => {} });
    const key = (name: string, mods: Record<string, boolean> = {}) =>
      ({ name, sequence: name, ctrl: false, meta: false, shift: false, ...mods }) as never;
    expect(dispatchGlobal(key("o", { shift: true }))).toBe(true);
    expect(s.ui.getState().modal).toEqual({ kind: "openIn", hostId: "h", workspaceId: "w1" });
    expect(dispatchGlobal(key("o"))).toBe(false); // plain o is not the command
  });
});
