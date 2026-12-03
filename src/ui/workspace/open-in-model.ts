/**
 * The "Open in…" targets for a workspace, as data: an editor or Finder opens its folder
 * (only when the daemon is on this machine), GitHub opens its pull request or branch.
 */

export type OpenTargetId = "vscode" | "zed" | "finder" | "github";

export interface OpenTarget {
  id: OpenTargetId;
  label: string;
  /** The path or URL that will be opened. */
  value: string;
  kind: "path" | "url";
}

/** `remote:github.com/owner/repo` → the repo, as the daemon keys projects by their remote. */
export function githubRepoFromProjectKey(projectKey: string | null | undefined): { host: string; owner: string; repo: string } | null {
  const m = /^remote:([^/]+)\/([^/]+)\/(.+)$/.exec(projectKey ?? "");
  if (!m) return null;
  const repo = m[3]!.replace(/\.git$/, "");
  return repo ? { host: m[1]!, owner: m[2]!, repo } : null;
}

/** GitHub's web URL for a branch; slashes in the name stay as they are (GitHub resolves the longest ref). */
export const branchUrl = (repo: { host: string; owner: string; repo: string }, branch: string) =>
  `https://${repo.host}/${repo.owner}/${repo.repo}/tree/${branch.split("/").map(encodeURIComponent).join("/")}`;

/** The parts of a workspace this needs (kept narrow so tests need no full snapshot). */
export interface OpenInWorkspace {
  workspaceDirectory?: string | null;
  projectRootPath?: string | null;
  project?: { projectKey?: string | null; checkout?: { currentBranch?: string | null } | null } | null;
  /** The forge the daemon detected ("github", …); only GitHub gets a link. */
  forge?: unknown;
  githubRuntime?: { pullRequest?: { url?: string | null; number?: number | null } | null } | null;
}

export interface OpenInInput {
  platform: string;
  /** Whether the daemon runs on this machine (otherwise its paths mean nothing here). */
  local: boolean;
  workspace: OpenInWorkspace;
}

export function openTargets({ platform, local, workspace }: OpenInInput): OpenTarget[] {
  const out: OpenTarget[] = [];
  const dir = workspace.workspaceDirectory ?? workspace.projectRootPath ?? null;
  if (local && dir) {
    out.push({ id: "vscode", label: "VS Code", value: dir, kind: "path" });
    out.push({ id: "zed", label: "Zed", value: dir, kind: "path" });
    out.push({ id: "finder", label: platform === "darwin" ? "Finder" : "File manager", value: dir, kind: "path" });
  }
  const pr = workspace.githubRuntime?.pullRequest ?? null;
  const repo = githubRepoFromProjectKey(workspace.project?.projectKey);
  // A gitlab/bitbucket remote has the same key shape; only link the forge we can build URLs for.
  const onGithub = workspace.forge ? workspace.forge === "github" : !!repo && /github\./.test(repo.host);
  if (!onGithub) return out;
  if (pr?.url) {
    out.push({ id: "github", label: pr.number ? `Pull request #${pr.number} on GitHub` : "Pull request on GitHub", value: pr.url, kind: "url" });
  } else {
    const branch = workspace.project?.checkout?.currentBranch ?? null;
    if (repo) {
      out.push({
        id: "github",
        label: branch ? `Branch ${branch} on GitHub` : "Repository on GitHub",
        value: branch ? branchUrl(repo, branch) : `https://${repo.host}/${repo.owner}/${repo.repo}`,
        kind: "url",
      });
    }
  }
  return out;
}
