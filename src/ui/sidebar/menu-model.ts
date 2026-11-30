/** What the sidebar's context menu offers for a row, as pure data. */
import type { PaseoAgent, PaseoProject, PaseoWorkspace } from "@getpaseo/client";
import type { AgentTarget, SidebarMenuTarget } from "../../stores/ui";
import { compareWorkspaces, workspaceLabel } from "./model";

export type MenuAction = "open" | "newAgent" | "copyPath" | "archive" | "toggle";

export interface MenuItem {
  id: MenuAction;
  label: string;
  /** Dim text on the right. */
  hint?: string;
  danger?: boolean;
  disabled?: boolean;
}

export interface MenuHost {
  projects: Record<string, PaseoProject>;
  workspaces: Record<string, PaseoWorkspace>;
  agents: Record<string, PaseoAgent>;
  collapsed: Record<string, true>;
}

export const workspaceDirectory = (w: PaseoWorkspace) => w.workspaceDirectory ?? w.projectRootPath ?? null;

/** The workspace a project's "new agent" goes to: its most recent one. */
export function projectWorkspace(host: Pick<MenuHost, "workspaces">, projectId: string): PaseoWorkspace | undefined {
  return Object.values(host.workspaces)
    .filter((w) => w.projectId === projectId && !w.archivingAt)
    .sort(compareWorkspaces)[0];
}

/** The workspace a menu acts on (a project acts through its most recent workspace). */
export function menuWorkspace(host: Pick<MenuHost, "workspaces">, target: SidebarMenuTarget): PaseoWorkspace | undefined {
  return target.kind === "workspace" ? host.workspaces[target.workspaceId] : projectWorkspace(host, target.projectId);
}

export function menuTitle(host: Pick<MenuHost, "projects" | "workspaces">, target: SidebarMenuTarget): string {
  if (target.kind === "workspace") {
    const w = host.workspaces[target.workspaceId];
    return w ? workspaceLabel(w) : "Workspace";
  }
  return host.projects[target.projectId]?.projectDisplayName ?? "Project";
}

export function menuItems(host: MenuHost, hostId: string, target: SidebarMenuTarget): MenuItem[] {
  const w = menuWorkspace(host, target);
  if (target.kind === "project") {
    const collapsed = !!host.collapsed[`${hostId}:${target.projectId}`];
    return [
      { id: "newAgent", label: "New agent", disabled: !w },
      { id: "toggle", label: collapsed ? "Expand" : "Collapse", hint: "h l" },
    ];
  }
  return [
    { id: "open", label: "Open", hint: "⏎" },
    { id: "newAgent", label: "New agent", disabled: !w },
    { id: "copyPath", label: "Copy path", disabled: !w || !workspaceDirectory(w) },
    { id: "archive", label: "Archive…", danger: true },
  ];
}

/** Where "new agent" runs for this menu, or null when the workspace is gone. */
export function menuAgentTarget(host: Pick<MenuHost, "workspaces">, hostId: string, target: SidebarMenuTarget): AgentTarget | null {
  const w = menuWorkspace(host, target);
  if (!w) return null;
  const cwd = workspaceDirectory(w);
  const label = (cwd ?? w.id).split("/").filter(Boolean).pop() ?? w.id;
  return { hostId, workspaceId: w.id, cwd: cwd ?? "", label };
}

/** The confirm dialog's text; an archive takes the workspace's agents with it. */
export function archiveBody(label: string, agents: Record<string, PaseoAgent>, workspaceId: string, isWorktree = false): string {
  const live = Object.values(agents).filter((a) => a.workspaceId === workspaceId && !a.archivedAt);
  const running = live.filter((a) => a.status === "running").length;
  const which = live.length === 0 ? "" : ` and its ${live.length} agent${live.length === 1 ? "" : "s"}`;
  const warn = running ? ` ${running} ${running === 1 ? "is" : "are"} still working.` : "";
  const tail = isWorktree ? " This is a git worktree: the daemon decides whether its checkout is removed." : "";
  return `"${label}"${which} will be archived.${warn}${tail}`;
}
