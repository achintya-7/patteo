import { useKeyboard, useTerminalDimensions } from "@opentui/react";
import { useEffect, useMemo } from "react";
import { isLocalHostUrl } from "../../config/hosts";
import { useApp, useSession } from "../../stores/context";
import { useTheme } from "../../theme/theme";
import { launchApp } from "../../util/open-app";
import { openUrl } from "../../util/open-url";
import { truncate } from "../text";
import { openTargets, type OpenTarget } from "../workspace/open-in-model";
import { Overlay, overlayInner } from "./Overlay";
import { SelectList, type ListItem } from "./SelectList";

/** "Open in…": the workspace's folder in an editor or Finder, or its branch/PR on GitHub. */
export function OpenInModal({
  hostId,
  workspaceId,
  launch = launchApp,
  openUrlInBrowser = openUrl,
}: {
  hostId: string;
  workspaceId: string;
  /** Injected by tests. */
  launch?: typeof launchApp;
  openUrlInBrowser?: (url: string) => boolean;
}) {
  const { ui } = useApp();
  const t = useTheme();
  const { width } = useTerminalDimensions();
  const host = useSession((s) => s.hosts[hostId]);
  const workspace = host?.workspaces[workspaceId];
  // A remote daemon's paths are not on this machine; only its URLs can be opened.
  const local = host ? isLocalHostUrl(host.config.url) : false;
  const targets = useMemo(() => (workspace ? openTargets({ platform: process.platform, local, workspace }) : []), [workspace, local]);

  useEffect(() => {
    if (!workspace || targets.length) return;
    ui.actions.toast("Nothing to open: no folder on this machine and no GitHub repository", "info", 5000);
    ui.actions.closeModal();
  }, [workspace, targets.length]);

  // Nothing selectable (the toast above is closing it): let Esc through anyway.
  useKeyboard((k) => {
    if (k.name === "escape" && !targets.length) ui.actions.closeModal();
  });

  const open = (target: OpenTarget) => {
    ui.actions.closeModal();
    if (target.kind === "url") {
      const ok = openUrlInBrowser(target.value);
      return ui.actions.toast(ok ? `Opened ${target.label}` : `Couldn't open ${target.value}`, ok ? "success" : "error", 6000);
    }
    const { ok, argv } = launch(process.platform, target.id as "vscode" | "zed" | "finder", target.value);
    ui.actions.toast(ok ? `Opening ${target.label}` : `Couldn't run ${argv[0]}`, ok ? "success" : "error", 6000);
  };

  const items: ListItem[] = targets.map((x) => ({
    id: x.id,
    label: x.label,
    detail: truncate(x.value, 60),
    marker: { glyph: x.id === "github" ? "↗" : "›", color: x.id === "github" ? t.info : t.subtle },
  }));

  return (
    <Overlay
      title={`Open in · ${workspace?.title || workspace?.name || workspaceId}`}
      width={64}
      height={Math.min(20, 6 + Math.max(1, items.length) * 2)}
      footer={local ? "⏎ open · esc close" : "remote daemon: its folder is not on this machine"}
    >
      {items.length === 0 ? (
        <text fg={t.subtle} wrapMode="word">
          {"Nothing to open here."}
        </text>
      ) : (
        <SelectList
          items={items}
          filterable={false}
          width={overlayInner(64, width)}
          height={items.length * 2}
          onCancel={() => ui.actions.closeModal()}
          onSelect={(it) => {
            const target = targets.find((x) => x.id === it.id);
            if (target) open(target);
          }}
        />
      )}
    </Overlay>
  );
}
