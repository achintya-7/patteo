/** What the sidebar's context menu offers for a row, as pure data. */
import type { PaseoAgent, PaseoProject, PaseoWorkspace } from "@getpaseo/client";
import type { AgentTarget, SidebarMenuTarget } from "../../stores/ui";
import { compareWorkspaces, workspaceLabel } from "./model";

export type MenuAction =
  | "open"
  | "newAgent"
  | "copyPath"
  | "openIn"
  | "rename"
  | "favourite"
  | "hide"
  | "unhide"
  | "showHidden"
  | "archive"
  | "toggle"
  | "removeProject";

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
  /** Hidden workspace keys and whether they are listed, for the project menu's "Show N hidden". */
  hidden?: Record<string, true>;
  showHidden?: boolean;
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
  const hidden = target.kind === "workspace" && !!host.hidden?.[`${hostId}:${target.workspaceId}`];
  if (target.kind === "project") {
    const collapsed = !!host.collapsed[`${hostId}:${target.projectId}`];
    const hiddenHere = Object.values(host.workspaces).filter(
      (x) => x.projectId === target.projectId && !x.archivingAt && !!host.hidden?.[`${hostId}:${x.id}`],
    ).length;
    return [
      { id: "newAgent", label: "New agent", disabled: !w },
      ...(hiddenHere ? [{ id: "showHidden" as const, label: host.showHidden ? "Hide hidden workspaces" : `Show ${hiddenHere} hidden` }] : []),
      { id: "toggle", label: collapsed ? "Expand" : "Collapse", hint: "h l" },
      { id: "removeProject", label: "Remove project…", danger: true },
    ];
  }
  return [
    { id: "open", label: "Open", hint: "⏎" },
    { id: "newAgent", label: "New agent", disabled: !w },
    { id: "favourite", label: w?.pinnedAt ? "Unfavourite" : "Favourite", hint: "f" },
    { id: "openIn", label: "Open in…", hint: "O", disabled: !w },
    { id: "rename", label: "Rename…", disabled: !w },
    { id: "copyPath", label: "Copy path", disabled: !w || !workspaceDirectory(w) },
    hidden
      ? { id: "unhide" as const, label: "Show in the sidebar again" }
      : { id: "hide" as const, label: "Hide", hint: "local only" },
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
