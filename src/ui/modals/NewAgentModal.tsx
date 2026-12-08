import { TextAttributes, type TextareaRenderable } from "@opentui/core";
import { useKeyboard, useTerminalDimensions } from "@opentui/react";
import { useEffect, useRef, useState } from "react";
import { selection } from "../../keyboard/commands";
import { useApp, useSettings } from "../../stores/context";
import { tabsKey, type AgentTarget } from "../../stores/ui";
import { useTheme } from "../../theme/theme";
import { openTab } from "../workspace/tabs-model";
import { Skeleton, WorkingLine } from "../motion/Motion";
import { truncate } from "../text";
import { Overlay, overlayInner } from "./Overlay";
import { SelectList } from "./SelectList";
import { modelLabel, normalizeModels, usableProviders, type ProviderInfo } from "./simple";

type Field = "provider" | "model" | "mode" | "prompt";
type Picker = "provider" | "model";
const FIELDS: Field[] = ["provider", "model", "mode", "prompt"];

/** Where the agent goes: an explicit target (from "new agent in this folder") or the selection. */
export function agentTarget(
  target: AgentTarget | undefined,
  sel: { hostId: string | null; workspaceId?: string; workspace?: { id: string; workspaceDirectory?: string; projectRootPath?: string } },
): { hostId: string; workspaceId: string; cwd: string | undefined; label: string } | null {
  if (target) return { hostId: target.hostId, workspaceId: target.workspaceId, cwd: target.cwd, label: target.label };
  if (!sel.hostId || !sel.workspace) return null;
  const cwd = sel.workspace.workspaceDirectory ?? sel.workspace.projectRootPath;
  const label = (cwd ?? sel.workspace.id).split("/").filter(Boolean).pop() ?? sel.workspace.id;
  return { hostId: sel.hostId, workspaceId: sel.workspace.id, cwd, label };
}

export function NewAgentModal({ target }: { target?: AgentTarget }) {
  const t = useTheme();
  const { ui, store, runtimes } = useApp();
  const defaults = useSettings((s) => s.settings.agentDefaults);
  const { width, height } = useTerminalDimensions();
  const sel = selection({ ui, store });
  const where = agentTarget(target, sel);
  const runtime = where ? runtimes.get(where.hostId) : undefined;

  const [providers, setProviders] = useState<ProviderInfo[] | null>(null);
  const [pi, setPi] = useState(0);
  const [catalog, setCatalog] = useState<{ provider: string; models: ReturnType<typeof normalizeModels> } | null>(null);
  const [mi, setMi] = useState(0);
  const [modeIdx, setModeIdx] = useState(0);
  // The rows hold the focus: the prompt traps the arrows in its text (typing a first
  // message is one Tab away, and Enter still starts the agent from it).
  const [field, setField] = useState<Field>("provider");
  const [picker, setPicker] = useState<Picker | null>(null);
  const [pickerQuery, setPickerQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const promptRef = useRef<TextareaRenderable>(null);

  useEffect(() => {
    runtime
      ?.providers()
      .then((snap) => {
        const list = usableProviders(snap);
        setProviders(list);
        const preferred = defaults.provider ?? sel.agent?.provider;
        const idx = list.findIndex((p) => p.provider === preferred);
        setPi(idx >= 0 ? idx : 0);
      })
      .catch((e) => setError(String(e?.message ?? e)));
  }, []);

  const provider = providers?.[pi];
  const models = catalog && catalog.provider === provider?.provider ? catalog.models : null;
  useEffect(() => {
    if (!provider || !runtime) return;
    let active = true;
    setCatalog(null);
    runtime
      .listModels(provider.provider)
      .then((r) => {
        if (!active) return;
        const list = normalizeModels(r);
        const preferred = provider.provider === (defaults.provider ?? sel.agent?.provider) ? defaults.model ?? sel.agent?.model : undefined;
        const idx = list.findIndex((m) => m.id === preferred);
        setMi(idx >= 0 ? idx : 0);
        setCatalog({ provider: provider.provider, models: list });
      })
      .catch(() => {
        if (active) setCatalog({ provider: provider.provider, models: [] });
      });
    const modeIdx = provider.modes.findIndex((m) => m.id === (defaults.modeId ?? provider.defaultModeId));
    setModeIdx(modeIdx >= 0 ? modeIdx : 0);
    return () => { active = false; };
  }, [provider?.provider]);

  const submit = async () => {
    if (!runtime || !provider || !where || busy) return;
    const prompt = promptRef.current?.plainText.trim() ?? "";
    const model = models?.[mi]?.id;
    const mode = provider.modes[modeIdx]?.id;
    setBusy(true);
    setError(null);
    try {
      const handle = await runtime.createAgent({
        workspaceId: where.workspaceId,
        cwd: where.cwd,
        config: { provider: model ? `${provider.provider}/${model}` : provider.provider, ...(mode ? { modeId: mode } : {}) },
        ...(prompt ? { prompt } : {}),
      });
      const key = tabsKey(where.hostId, where.workspaceId);
      ui.actions.updateTabs(key, (s) => openTab(s, handle.id, { after: "active" }));
      ui.actions.setPickerOpen(false);
      ui.actions.closeModal();
      ui.actions.setFocus(prompt ? "main" : "composer");
      ui.actions.toast(`Started ${provider.label} agent`, "success");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setBusy(false);
    }
  };

  const cycle = (d: number) => {
    const field = fieldRef.current;
    if (field === "provider" && providers?.length) setPi((i) => (i + d + providers.length) % providers.length);
    if (field === "model" && models?.length) setMi((i) => (i + d + models.length) % models.length);
    if (field === "mode" && provider?.modes.length) setModeIdx((i) => (i + d + provider.modes.length) % provider.modes.length);
  };

  const fieldRef = useRef(field);
  fieldRef.current = field;
  const go = (f: Field) => {
    fieldRef.current = f;
    setField(f);
  };

  /** Opens a list row's searchable list, optionally with the letter that opened it. */
  const openPicker = (which: Picker, query = "") => {
    setPickerQuery(query);
    setPicker(which);
  };

  useKeyboard((k) => {
    if (busy || picker) return;
    if (k.name === "escape") return ui.actions.closeModal();
    const field = fieldRef.current;
    const fi = FIELDS.indexOf(field);
    if (k.name === "tab") return go(FIELDS[(fi + (k.shift ? FIELDS.length - 1 : 1)) % FIELDS.length]!);
    if (field !== "prompt") {
      if (k.name === "up") return go(FIELDS[Math.max(0, fi - 1)]!);
      if (k.name === "down") return go(FIELDS[fi + 1]!);
      if (k.name === "left" || k.name === "h") return cycle(-1);
      if (k.name === "return" || k.name === "space") {
        if (field === "provider" && providers?.length) return openPicker("provider");
        if (field === "model" && models?.length) return openPicker("model");
        if (k.name === "return" && field === "mode") return void submit();
      }
      if (k.name === "right" || k.name === "l" || k.name === "space") return cycle(1);
    }
    // Typing on a list row searches that list, like a desktop select.
    const typed = k.sequence;
    if (k.name !== "tab" && typed && typed.length === 1 && typed >= " " && !k.ctrl && !k.meta && !k.super) {
      if (field === "provider" && providers?.length) return openPicker("provider", typed);
      if (field === "model" && models?.length) return openPicker("model", typed);
    }
  });

  const inner = overlayInner(72, width);
  const choices = picker === "provider"
    ? (providers ?? []).map((p) => ({ id: p.provider, label: p.label }))
    : picker === "model"
      ? (models ?? []).map((m) => ({ id: m.id, label: modelLabel(m), detail: m.description }))
      : [];
  const selectedId = picker === "provider" ? provider?.provider : models?.[mi]?.id;
  const fieldHint: Record<Field, string> = {
    provider: providers?.length ? "⏎ browse providers" : "",
    model: models?.length ? "⏎ browse models" : "",
    mode: "⏎ starts the agent",
    prompt: "⏎ starts the agent · ⇧⏎ new line",
  };
  const pickRow = (f: Field, label: string, value: string | null, extra?: string, browsable = false) => {
    const on = field === f;
    return (
      <box height={1} flexShrink={0} backgroundColor={on ? t.element : undefined}>
        <text wrapMode="none">
          <span fg={on ? t.accent : t.subtle}>{on ? "▌ " : "  "}</span>
          <span fg={on ? t.text : t.muted}>{label.padEnd(10)}</span>
          {value === null ? (
            <span fg={t.subtle}>{"loading…"}</span>
          ) : (
            <>
              <span fg={on ? t.accent : t.subtle}>{"‹ "}</span>
              <span fg={t.text} attributes={TextAttributes.BOLD}>{truncate(value, inner - 22)}</span>
              <span fg={on ? t.accent : t.subtle}>{browsable ? " ›▾" : " ›"}</span>
              {extra ? <span fg={t.subtle}>{`  ${extra}`}</span> : null}
            </>
          )}
        </text>
      </box>
    );
  };

  return (
    <Overlay
      title={picker === "provider" ? "Provider for new agent" : picker === "model" ? `Model · ${provider?.label ?? ""}` : `New agent · ${truncate(where?.label ?? "", 30)}`}
      width={72}
      height={20}
      footer={picker ? "↑↓ move · ⏎ select · esc back" : "↑↓ rows · ←→ change · ⏎ browse · tab message · esc cancel"}
    >
      {picker ? (
        <SelectList
          items={choices.map((item) => ({
            ...item,
            hint: item.id === selectedId ? "current" : "",
            marker: { glyph: item.id === selectedId ? "●" : "○", color: item.id === selectedId ? t.accent : t.subtle },
          }))}
          initialId={selectedId}
          width={inner}
          height={Math.min(20, height - 2) - 2}
          placeholder={picker === "provider" ? "Search providers" : "Search models"}
          initialQuery={pickerQuery}
          onCancel={() => setPicker(null)}
          onSelect={(item) => {
            const index = choices.findIndex((choice) => choice.id === item.id);
            if (picker === "provider") setPi(index);
            else setMi(index);
            setPicker(null);
          }}
        />
      ) : null}
      <box flexDirection="column" flexGrow={1} visible={!picker}>
        {!providers && !error ? (
          <Skeleton rows={3} width={inner} />
        ) : (
          <>
            {pickRow("provider", "Provider", provider?.label ?? "none available", providers ? `${pi + 1}/${providers.length}` : undefined, true)}
            {pickRow("model", "Model", models === null ? null : models[mi] ? modelLabel(models[mi]!) : "default", models?.length ? `${mi + 1}/${models.length}` : undefined, true)}
            {pickRow("mode", "Mode", provider?.modes[modeIdx]?.label ?? "default")}
            <box height={1} />
            <text fg={field === "prompt" ? t.accent : t.muted} attributes={field === "prompt" ? TextAttributes.BOLD : TextAttributes.NONE}>{"First message (optional)"}</text>
            <box border borderStyle="rounded" borderColor={field === "prompt" ? t.accent : t.border} flexGrow={1} paddingLeft={1} paddingRight={1}>
              <textarea
                ref={promptRef}
                focused={field === "prompt" && !busy && !picker}
                placeholder="What should it work on?"
                placeholderColor={t.subtle}
                textColor={t.text}
                focusedTextColor={t.text}
                backgroundColor={t.overlay}
                focusedBackgroundColor={t.overlay}
                cursorColor={t.accent}
                keyBindings={[
                  { name: "return", action: "submit" },
                  { name: "return", shift: true, action: "newline" },
                  { name: "linefeed", action: "newline" },
                ]}
                // Clicking the editor puts the form's focus back on the prompt (#17).
                onMouseDown={(event) => {
                  if (event.button !== 0) return;
                  if (busy) event.preventDefault();
                  else go("prompt");
                }}
                onSubmit={() => void submit()}
              />
            </box>
          </>
        )}
        <box height={1} flexShrink={0}>
          {busy ? <WorkingLine label="Starting agent…" /> : error ? <text fg={t.error}>{truncate(error, inner)}</text> : (
            <text fg={t.subtle}>{fieldHint[field]}</text>
          )}
        </box>
      </box>
    </Overlay>
  );
}
