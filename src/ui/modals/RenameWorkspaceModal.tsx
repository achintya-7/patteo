import { useKeyboard } from "@opentui/react";
import { useRef, useState } from "react";
import { useApp, useSession } from "../../stores/context";
import { useTheme } from "../../theme/theme";
import { Overlay } from "./Overlay";

/** Renames a workspace (its title); Enter saves, and an empty name goes back to the daemon's own. */
export function RenameWorkspaceModal({ hostId, workspaceId }: { hostId: string; workspaceId: string }) {
  const { ui, store, runtimes } = useApp();
  const t = useTheme();
  const host = useSession((s) => s.hosts[hostId]);
  const workspace = host?.workspaces[workspaceId];
  const current = workspace?.title ?? "";
  const [value, setValue] = useState(current);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inFlight = useRef(false);

  const save = async () => {
    if (inFlight.current || !workspace) return;
    const name = value.trim();
    if (name === (workspace.title ?? "").trim()) return ui.actions.closeModal(); // nothing to do
    inFlight.current = true;
    setBusy(true);
    // The list updates at once; the daemon's answer (or the error) settles it.
    store.actions.upsertWorkspace(hostId, { ...workspace, title: name || null });
    try {
      await runtimes.get(hostId)!.setWorkspaceTitle(workspaceId, name || null);
      ui.actions.closeModal();
      ui.actions.toast(name ? `Renamed to ${name}` : "Name reset", "success");
    } catch (err) {
      store.actions.upsertWorkspace(hostId, workspace);
      setError(err instanceof Error ? err.message : String(err));
      inFlight.current = false;
      setBusy(false);
    }
  };

  useKeyboard((k) => {
    if (busy) return;
    if (k.name === "escape") return ui.actions.closeModal();
    if (k.name === "return" || k.name === "enter") return void save();
  });

  return (
    <Overlay
      title={`Rename · ${workspace?.name || workspaceId}`}
      width={56}
      height={8}
      footer={busy ? "renaming…" : "⏎ save · esc cancel"}
    >
      <text fg={t.muted}>{"Name"}</text>
      <box border borderStyle="rounded" borderColor={t.accent} height={3} paddingLeft={1}>
        <input
          focused={!busy}
          value={value}
          placeholder={workspace?.name ?? "workspace name"}
          onInput={(v: string) => {
            setValue(v);
            setError(null);
          }}
          textColor={t.text}
          placeholderColor={t.subtle}
          backgroundColor={t.overlay}
          focusedBackgroundColor={t.overlay}
          cursorColor={t.accent}
        />
      </box>
      <text fg={error ? t.error : t.subtle} wrapMode="word">
        {error ?? "Empty puts the daemon's own name back"}
      </text>
    </Overlay>
  );
}
