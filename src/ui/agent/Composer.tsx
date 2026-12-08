import { TextAttributes, type TextareaRenderable } from "@opentui/core";
import { useKeyboard } from "@opentui/react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useApp, useSession, useUi } from "../../stores/context";
import { useTheme } from "../../theme/theme";
import { truncate } from "../text";
import { parseSlash, slashCompletion, slashMatches, slashQuery, visibleSlash, type SlashCommand } from "./slash";
import { composerHeight, composerLineCount } from "./composer-size";
import { applyMention, filterMentions, mentionAt, type MentionQuery } from "./mentions";
import { browseHistory, shouldBrowse, type Browse } from "./history";

const compactTokens = new Intl.NumberFormat("en-US", { notation: "compact" });

/** Lets the global Ctrl+C know whether to clear the composer instead of quitting. */
/** What the app (and the global key handler) can ask the open composer to do. */
export const composerHandle = {
  hasText: () => false,
  clear: () => {},
  /** Inserts text at the cursor; used when a terminal sends ⌘V as a key instead of pasting. */
  insert: (_text: string) => {},
  /** A screenshot on the clipboard, for the next message; false outside the composer. */
  attachImage: (_image: { data: string; mimeType: string }) => false,
};

/** Used until the pane passes its own cap (half the body height). */
export const COMPOSER_MAX_LINES = 8;

export function Composer({ hostId, agentId, width, maxLines = COMPOSER_MAX_LINES, onHeight }: { hostId: string; agentId: string; width: number; maxLines?: number; onHeight?: (h: number) => void }) {
  const t = useTheme();
  const { ui, store, runtimes } = useApp();
  const focused = useUi((s) => s.focus === "composer" && !s.modal);
  const draftKey = `${hostId}:${agentId}`;
  const draftText = useUi((x) => x.drafts[draftKey] ?? "");
  const images = useUi((x) => x.images[draftKey]);
  const slashList = visibleSlash({ ui, store, runtimes });
  const initial = useRef(ui.getState().drafts[draftKey] ?? "").current;
  const agent = useSession((s) => s.hosts[hostId]?.agents[agentId]);
  const ref = useRef<TextareaRenderable>(null);
  // Keep the name, not the index: a command can disappear when the agent's status changes.
  const slashPick = useRef<string | null>(null);
  const [slashName, setSlashName] = useState<string | null>(null);
  const pickSlash = (name: string | null) => {
    slashPick.current = name;
    setSlashName(name);
  };
  /** Usable text columns: border (2) + padding (2) + the "› " marker (2). */
  const textWidth = Math.max(8, width - 6);
  const [lines, setLines] = useState(composerLineCount(initial, textWidth));
  const [sending, setSending] = useState(false);
  /** Set while Up/Down walk the prompt history; `shown` is the entry on screen. Typing ends the walk. */
  const walk = useRef<{ state: Browse; shown: string } | null>(null);
  // "@" completion: the token under the cursor, the workspace's files, and the highlighted row.
  const [mention, setMention] = useState<MentionQuery | null>(null);
  const [files, setFiles] = useState<string[] | null>(null);
  const [pick, setPick] = useState(0);
  // The key handler is registered once, so it reads the index from a ref, not from the render.
  const pickRef = useRef(0);
  const choose = (next: number) => {
    pickRef.current = next;
    setPick(next);
  };
  const loadingFor = useRef<string | null>(null);
  const matches = useMemo(() => (mention && files ? filterMentions(files, mention.query) : []), [mention, files]);
  const mentionOpen = focused && !!mention && matches.length > 0;

  // A restored draft sizes the layout immediately.
  useEffect(() => onHeight?.(composerHeight(lines, maxLines)), []);
  // Another workspace means another file list (the composer can be reused when the agent changes).
  useEffect(() => {
    setFiles(null);
    loadingFor.current = null;
  }, [agent?.workspaceId]);

  const sync = () => {
    const text = ref.current?.plainText ?? "";
    if (walk.current && walk.current.shown !== text) walk.current = null;
    ui.actions.setDraft(draftKey, text);
    pickSlash(null);
    const next = mentionAt(text, ref.current?.cursorOffset ?? 0);
    setMention((prev) => (prev?.start === next?.start && prev?.query === next?.query ? prev : next));
    choose(0);
    const ws = agent?.workspaceId;
    if (next && ws && files === null && loadingFor.current !== ws) {
      loadingFor.current = ws;
      void runtimes
        .get(hostId)
        ?.mentionFiles(ws)
        .then((list) => setFiles(list))
        .catch(() => setFiles([]));
    }
    const n = composerLineCount(text, textWidth);
    if (n !== lines) {
      setLines(n);
      onHeight?.(composerHeight(n, maxLines));
    }
  };

  composerHandle.hasText = () => focused && !!ref.current?.plainText.length;
  composerHandle.clear = () => {
    ref.current?.setText("");
    sync();
  };
  composerHandle.insert = (text: string) => {
    ref.current?.insertText(text);
    sync();
  };
  composerHandle.attachImage = (image: { data: string; mimeType: string }) => {
    if (!ref.current) return false;
    ui.actions.attachImage(draftKey, { data: image.data, mimeType: image.mimeType as "image/png" });
    ui.actions.setFocus("composer");
    return true;
  };

  const clear = () => {
    ref.current?.setText("");
    sync();
  };

  const send = async () => {
    const raw = ref.current?.plainText ?? "";
    const text = raw.trim();
    const attached = ui.getState().images[draftKey] ?? [];
    // An image on its own is a message ("look at this"); a "/" line never is.
    if ((!text && attached.length === 0) || sending) return;
    if (!text && attached.length) {
      setSending(true);
      ui.actions.dropImages(draftKey);
      try {
        await runtimes.get(hostId)!.send(agentId, "", { images: attached });
      } catch (err) {
        ui.actions.toast(`Not sent: ${err instanceof Error ? err.message : String(err)}`, "error", 6000);
      } finally {
        setSending(false);
      }
      return;
    }
    // "/fork" and friends act locally; anything else is a prompt.
    if (text.startsWith("/")) {
      const list = visibleSlash({ ui, store, runtimes });
      // A row the arrows highlighted wins: Enter runs what the menu is showing.
      const picked = slashPick.current ? slashMatches(raw, list).find((c) => c.name === slashPick.current) : undefined;
      // A picked row was chosen before any arguments were typed, so it takes none.
      const parsed = picked ? { command: picked, args: "" } : parseSlash(text, list);
      if (!parsed) {
        ui.actions.toast(`No command for "${text.split(" ")[0]}". Use ↑↓ to pick a command or Tab to complete it.`, "error", 5000);
        return;
      }
      clear();
      const { command, args } = parsed;
      try {
        await command.run({ ui, store, runtimes }, args);
      } catch (err) {
        ui.actions.toast(`${command.name}: ${err instanceof Error ? err.message : String(err)}`, "error", 6000);
      }
      return;
    }
    setSending(true);
    ui.actions.recordPrompt(text);
    walk.current = null;
    clear();
    const withImages = attached.length ? { images: attached } : undefined;
    if (attached.length) ui.actions.dropImages(draftKey);
    try {
      await runtimes.get(hostId)!.send(agentId, text, withImages);
    } catch (err) {
      ref.current?.setText(text);
      sync();
      ui.actions.toast(`Not sent: ${err instanceof Error ? err.message : String(err)}`, "error", 6000);
    } finally {
      setSending(false);
    }
  };

  /** Up in an empty box (or at the top of a recalled prompt) loads an earlier prompt; Down comes back. */
  const recall = (k: { preventDefault: () => void }, dir: "older" | "newer") => {
    const field = ref.current;
    if (!field) return;
    const text = field.plainText;
    if (!shouldBrowse(dir, text, field.cursorOffset, walk.current !== null)) return;
    const step = browseHistory(ui.getState().history, walk.current?.state ?? null, dir, text);
    if (!step) return;
    k.preventDefault();
    walk.current = step.state ? { state: step.state, shown: step.text } : null;
    field.setText(step.text);
    field.cursorOffset = step.text.length;
    sync();
  };

  /** Replaces the "@" token with the picked path. */
  const completeMention = (path: string | undefined) => {
    const field = ref.current;
    if (!field || !path) return;
    const next = applyMention(field.plainText, field.cursorOffset, path);
    field.setText(next.text);
    field.cursorOffset = next.cursor;
    setMention(null);
    sync();
  };

  useKeyboard((k) => {
    if (!focused) return;
    // ^D drops pasted screenshots; it means nothing else while writing.
    if (k.ctrl && k.name === "d" && (ui.getState().images[draftKey]?.length ?? 0) > 0) {
      k.preventDefault();
      ui.actions.dropImages(draftKey);
      return;
    }
    // The mention menu owns the arrows, Tab and Enter while it is showing.
    if (mentionOpen) {
      if (k.name === "down" || (k.ctrl && k.name === "n")) {
        k.preventDefault();
        return choose((pickRef.current + 1) % matches.length);
      }
      if (k.name === "up" || (k.ctrl && k.name === "p")) {
        k.preventDefault();
        return choose((pickRef.current - 1 + matches.length) % matches.length);
      }
      if (k.name === "tab" || k.name === "return" || k.name === "enter") {
        k.preventDefault();
        return completeMention(matches[Math.min(pickRef.current, matches.length - 1)]);
      }
    if (k.name === "escape") {
        k.preventDefault();
        return setMention(null); // dismiss the list, stay in the composer
      }
    }
    if (k.name === "escape") {
      pickSlash(null);
      return ui.actions.setFocus("main");
    }
    if (!k.defaultPrevented && !k.shift && !k.ctrl && !k.meta && !k.super && (k.name === "up" || k.name === "down")) {
      const text = ref.current?.plainText ?? "";
      const matches = slashMatches(text, slashList);
      if (matches.length > 0) {
        k.preventDefault();
        const dir = k.name === "up" ? -1 : 1;
        const i = matches.findIndex((c) => c.name === slashPick.current);
        const next = i < 0 ? (dir > 0 ? 0 : matches.length - 1) : (i + dir + matches.length) % matches.length;
        pickSlash(matches[next]!.name);
        return;
      }
    }
    if ((k.name === "up" || k.name === "down") && !k.ctrl && !k.meta && !k.shift) return recall(k, k.name === "up" ? "older" : "newer");
    // Tab belongs to the text you are writing: it completes a / command, or indents.
    // ⇧Tab cycles modes instead (a global command), and a key some command already
    // claimed (defaultPrevented) never seeds the draft — so only a bare Tab indents.
    if (k.name !== "tab" || k.shift || k.defaultPrevented) return;
    k.preventDefault();
    const text = ref.current?.plainText ?? "";
    const completion = slashCompletion(text, slashList);
    if (completion) {
      const field = ref.current;
      if (!field) return;
      if (completion.value.startsWith(text) && field.cursorOffset === text.length) {
        field.insertText(completion.value.slice(text.length)); // keeps the cursor at the end
      } else {
        field.setText(completion.value);
        field.cursorOffset = completion.value.length;
      }
      sync();
      return;
    }
    if (slashQuery(text) !== null) return; // a command with no match: leave the line alone
    ref.current?.insertText("  ");
    sync();
  });

  const running = agent?.status === "running";
  const mode = agent?.availableModes?.find((m) => m.id === agent.currentModeId)?.label ?? agent?.currentModeId ?? "";
  const model = agent?.model ?? agent?.provider ?? "";
  const slashMatchesNow = focused ? slashMatches(draftText, slashList) : [];
  const requestedThinking = agent?.thinkingOptionId;
  const effectiveThinking = agent?.effectiveThinkingOptionId;
  const thinking = requestedThinking && requestedThinking !== "default"
    ? requestedThinking
    : effectiveThinking && effectiveThinking !== "default" ? `${effectiveThinking} (default)` : "default";
  const hints = focused
    ? slashMatchesNow.length ? "↑↓ pick · ⏎ run · tab complete · esc" : `⏎ send · ⌥⏎ newline · ↑ history · ${running ? "^X stop · " : ""}esc`
    : running
      ? "i write · ^X stop"
      : "i to write";
  const shown = Math.max(1, Math.min(maxLines, lines));
  const modelStatus = [mode, model && `model ${model}`].filter(Boolean).join("  ·  ");
  const used = agent?.lastUsage?.contextWindowUsedTokens;
  const limit = agent?.lastUsage?.contextWindowMaxTokens;
  const tokenCount = used == null ? "" : `${compactTokens.format(used)} tokens`;
  const context = used != null && limit != null && limit > 0
    ? `${compactTokens.format(used)} / ${compactTokens.format(limit)} tokens (${Math.round(used / limit * 100)}%)`
    : tokenCount;
  const thinkingStatus = agent ? `thinking ${thinking}` : "";
  const statusTail = (usage: string) => [thinkingStatus, usage, sending ? "sending…" : ""].filter(Boolean).map((part) => `  ·  ${part}`).join("");
  const modelMin = Math.min(modelStatus.length, 16);
  const tail = [context, tokenCount].map(statusTail).find((part) => part.length <= width - 4 - modelMin) ?? statusTail("");
  const right = truncate(hints, width - 4 - tail.length - modelMin);
  const leftWidth = Math.max(0, width - right.length - 4);
  // Clip long model names before they can push thinking and usage off the row.
  const left = truncate(
    `${truncate(modelStatus, Math.max(1, leftWidth - tail.length))}${tail}`,
    leftWidth,
  );

  return (
    <box flexDirection="column" flexShrink={0}>
      <box
        border
        borderStyle="rounded"
        borderColor={focused ? t.accent : t.border}
        height={shown + 2}
        paddingLeft={1}
        paddingRight={1}
        flexDirection="row"
        onMouseDown={() => ui.actions.setFocus("composer")}
      >
        <text fg={focused ? t.accent : t.subtle} flexShrink={0}>{"› "}</text>
        <textarea
          ref={ref}
          flexGrow={1}
          initialValue={initial}
          focused={focused}
          placeholder={running ? "Agent is working — send to steer it…" : "Message the agent…"}
          placeholderColor={t.subtle}
          textColor={t.text}
          focusedTextColor={t.text}
          cursorColor={t.accent}
          // Specific bindings first: a plain `return` binding would also swallow shift+return,
          // which submitted half-typed messages instead of adding a line.
          keyBindings={[
            { name: "return", shift: true, action: "newline" },
            { name: "return", meta: true, action: "newline" },
            { name: "linefeed", action: "newline" },
            { name: "return", action: "submit" },
            { name: "kpenter", action: "submit" },
          ]}
          onSubmit={() => void send()}
          onContentChange={sync}
        />
      </box>
      {mention && files === null ? (
        <text fg={t.subtle} wrapMode="none" paddingLeft={2}>{"  reading the workspace…"}</text>
      ) : null}
      {mentionOpen ? <MentionHints matches={matches} pick={pick} width={width} /> : null}
      {images?.length ? (
        <text fg={t.info} wrapMode="none" paddingLeft={2}>
          {`  ${images.length === 1 ? "1 image" : `${images.length} images`} attached · ^D drop`}
        </text>
      ) : null}
      <SlashHints matches={slashMatchesNow} selected={slashName} width={width} />
      <box height={1} flexDirection="row" justifyContent="space-between" paddingLeft={1} paddingRight={1}>
        <text fg={t.accent} attributes={TextAttributes.BOLD} wrapMode="none">{left}</text>
        <text fg={t.subtle} wrapMode="none">{right}</text>
      </box>
    </box>
  );
}

/** The "@" menu above the box: the files the typed prefix matches, the highlighted one first. */
function MentionHints({ matches, pick, width }: { matches: string[]; pick: number; width: number }) {
  const t = useTheme();
  return (
    <box flexDirection="column" flexShrink={0} paddingLeft={2}>
      {matches.slice(0, 8).map((path, i) => {
        const sel = i === pick;
        return (
          <box key={path} height={1} backgroundColor={sel ? t.element : undefined}>
            <text wrapMode="none">
              <span fg={sel ? t.accent : t.subtle}>{sel ? "▌" : " "}</span>
              <span fg={sel ? t.text : t.muted}>{`@${truncate(path, Math.max(8, width - 8))}`}</span>
            </text>
          </box>
        );
      })}
    </box>
  );
}

function SlashHints({ matches, selected, width }: { matches: SlashCommand[]; selected: string | null; width: number }) {
  const t = useTheme();
  if (matches.length === 0) return null;
  const max = 6;
  const index = matches.findIndex((c) => c.name === selected);
  const start = Math.max(0, Math.min(index - max + 1, matches.length - max));
  const shown = matches.slice(start, start + max);
  const nameW = Math.max(...shown.map((c) => c.name.length)) + 1;
  return (
    <box flexDirection="column" flexShrink={0} paddingLeft={2} paddingBottom={0}>
      {shown.map((c, i) => {
        const sel = start + i === index;
        return (
          <box key={c.name} height={1} backgroundColor={sel ? t.element : undefined}>
            <text wrapMode="none">
              <span fg={sel ? t.accent : t.subtle}>{sel ? "▌" : " "}</span>
              <span fg={t.accent}>{`/${c.name.padEnd(nameW)}`}</span>
              <span fg={sel ? t.text : t.muted}>{` ${truncate(c.hint ?? c.title, Math.max(8, width - nameW - 6))}`}</span>
            </text>
          </box>
        );
      })}
    </box>
  );
}
