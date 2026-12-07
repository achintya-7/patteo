import { TextAttributes, type TextareaRenderable } from "@opentui/core";
import { useKeyboard } from "@opentui/react";
import { useEffect, useRef, useState } from "react";
import { selection } from "../../keyboard/commands";
import type { TimelineEntry } from "../../paseo/timeline";
import { timelineKey } from "../../stores/session";
import { useApp, useSession, useUi } from "../../stores/context";
import { useTheme } from "../../theme/theme";
import { truncate } from "../text";
import { sendSideChat } from "./side-chat";

/** The side conversation shown on the left: forked from the agent, kept for follow-ups. */
export function BtwPane({ width, height }: { width: number; height: number }) {
  const t = useTheme();
  const { ui, store, runtimes } = useApp();
  const sel = selection({ ui, store });
  const mainKey = sel.hostId && sel.agentId ? `${sel.hostId}:${sel.agentId}` : null;
  const session = useUi((s) => (mainKey ? s.btwSessions[mainKey] : undefined));
  const focused = useUi((s) => s.focus === "btw" && !s.modal);
  const timeline = useSession((s) => (session ? s.timelines[timelineKey(session.hostId, session.agentId)] : undefined));
  // A restored draft fills the box when the pane reopens.
  const initial = useRef(mainKey ? ui.getState().btwDrafts[mainKey] ?? "" : "").current;
  const ref = useRef<TextareaRenderable>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // The fork's conversation is the pane's content; the runtime ref-counts the subscription.
  useEffect(() => (session ? runtimes.get(session.hostId)?.openTimeline(session.agentId) : undefined), [session?.hostId, session?.agentId]);

  const send = async () => {
    const text = (ref.current?.plainText ?? "").trim();
    const hostId = sel.hostId;
    const agentId = sel.agentId;
    if (!text || busy || !mainKey || !hostId || !agentId) return;
    setBusy(true);
    setError(null);
    ui.actions.setBtwDraft(mainKey, "");
    ref.current?.setText("");
    try {
      await sendSideChat({ ui, runtimes }, { hostId, agentId, text });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      ref.current?.setText(text);
      ui.actions.setBtwDraft(mainKey, text);
    } finally {
      setBusy(false);
    }
  };

  useKeyboard((k) => {
    if (!focused) return;
    if (k.name === "escape") {
      k.preventDefault();
      ref.current?.blur();
      ui.actions.setFocus("main");
    }
  });

  const entries = timeline?.entries ?? [];
  const messages = entries.filter(
    (e): e is TimelineEntry => e.item.type === "user_message" || (e.item.type === "assistant_message" && !!e.item.text.trim()),
  );
  const asking = busy || timeline?.turn === "running";
  const inner = Math.max(8, width - 4);

  return (
    <box
      width={width}
      height={height}
      flexShrink={0}
      flexDirection="column"
      backgroundColor={t.panel}
      border
      borderStyle="rounded"
      borderColor={focused ? t.borderActive : t.border}
      title={truncate(` Btw · ${sel.agent?.title || "side chat"} `, inner)}
      titleColor={focused ? t.accent : t.muted}
      bottomTitle={asking ? " asking… " : " esc leave · B hide "}
      bottomTitleAlignment="right"
      paddingLeft={1}
      paddingRight={1}
      onMouseDown={() => ui.actions.setFocus("btw")}
    >
      <scrollbox flexGrow={1} stickyScroll stickyStart="bottom" viewportCulling scrollY contentOptions={{ flexDirection: "column", paddingRight: 1 }}>
        {messages.length === 0 ? (
          <text fg={t.subtle} wrapMode="word">
            {"A copy of this conversation answers here. Nothing you ask lands in it, and the agent keeps working."}
          </text>
        ) : (
          messages.map((e) => {
            const user = e.item.type === "user_message";
            const text = e.item.type === "user_message" || e.item.type === "assistant_message" ? e.item.text.trim() : "";
            return (
              <box key={e.key} flexShrink={0} marginBottom={1} flexDirection="column">
                <text wrapMode="none">
                  <span fg={user ? t.accent : t.subtle} attributes={TextAttributes.BOLD}>{user ? "you" : "btw"}</span>
                </text>
                <text fg={user ? t.text : t.muted} wrapMode="word">
                  {text}
                </text>
              </box>
            );
          })
        )}
        {asking ? (
          <text fg={t.subtle} wrapMode="none">
            {"…"}
          </text>
        ) : null}
      </scrollbox>
      {error ? (
        <text fg={t.error} wrapMode="word">
          {truncate(error, inner)}
        </text>
      ) : null}
      <box
        border
        borderStyle="rounded"
        borderColor={focused ? t.accent : t.border}
        height={3}
        paddingLeft={1}
        paddingRight={1}
        flexDirection="row"
        flexShrink={0}
      >
        <text fg={focused ? t.accent : t.subtle} flexShrink={0}>{"› "}</text>
        <textarea
          ref={ref}
          flexGrow={1}
          initialValue={initial}
          focused={focused}
          placeholder={session ? "Ask a follow-up…" : "Ask a side question…"}
          placeholderColor={t.subtle}
          textColor={t.text}
          focusedTextColor={t.text}
          backgroundColor={t.overlay}
          focusedBackgroundColor={t.overlay}
          cursorColor={t.accent}
          keyBindings={[
            { name: "return", shift: true, action: "newline" },
            { name: "return", meta: true, action: "newline" },
            { name: "linefeed", action: "newline" },
            { name: "return", action: "submit" },
            { name: "kpenter", action: "submit" },
          ]}
          onSubmit={() => void send()}
          onContentChange={() => {
            if (mainKey) ui.actions.setBtwDraft(mainKey, ref.current?.plainText ?? "");
          }}
        />
      </box>
    </box>
  );
}
