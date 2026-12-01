import { TextAttributes } from "@opentui/core";
import { useKeyboard, useTerminalDimensions } from "@opentui/react";
import { useMemo, useState } from "react";
import { useApp } from "../../stores/context";
import { useTheme } from "../../theme/theme";
import { Shimmer } from "../motion/Motion";
import { Overlay, overlayInner } from "./Overlay";

/** Wraps text to the given width, a terminal cell per character (answers are plain text). */
export function wrapText(text: string, width: number): string[] {
  width = Math.max(1, width); // a tiny terminal must not make the loop below spin forever
  const out: string[] = [];
  for (const para of text.split("\n")) {
    if (!para) {
      out.push("");
      continue;
    }
    let line = "";
    for (const word of para.split(" ")) {
      if (line && line.length + 1 + word.length > width) {
        out.push(line);
        line = "";
      }
      line = line ? `${line} ${word}` : word;
      while (line.length > width) {
        out.push(line.slice(0, width));
        line = line.slice(width);
      }
    }
    out.push(line);
  }
  return out;
}

/** `/btw`: the question, then the answer from a throwaway fork of the agent. */
export function BtwModal({ question, status, answer }: { question: string; status: "asking" | "done"; answer?: string }) {
  const { ui } = useApp();
  const t = useTheme();
  const { width, height } = useTerminalDimensions();
  const inner = overlayInner(76, width);
  const boxHeight = Math.min(28, height - 2);
  const view = Math.max(3, boxHeight - 7);
  const lines = useMemo(() => (answer ? wrapText(answer, inner - 1) : []), [answer, inner]);
  const [scroll, setScroll] = useState(0);
  const max = Math.max(0, lines.length - view);
  useKeyboard((k) => {
    if (k.name === "escape" || k.name === "q") {
      k.preventDefault();
      ui.actions.closeModal();
      return;
    }
    if (k.name === "j" || k.name === "down") return setScroll((s) => Math.min(max, s + 1));
    if (k.name === "k" || k.name === "up") return setScroll((s) => Math.max(0, s - 1));
    if (k.name === "pagedown" || k.name === "space") return setScroll((s) => Math.min(max, s + view));
    if (k.name === "pageup") return setScroll((s) => Math.max(0, s - view));
    if (k.name === "g") return setScroll(k.shift ? max : 0);
  });
  const shown = question.length > inner - 3 ? `${question.slice(0, inner - 4)}…` : question;
  return (
    <Overlay title="Btw" width={76} height={boxHeight} footer={status === "asking" ? "esc close" : `${max > 0 ? "j/k scroll · " : ""}esc close`}>
      <text wrapMode="none">
        <span fg={t.accent} attributes={TextAttributes.BOLD}>{"? "}</span>
        <span fg={t.text}>{shown}</span>
      </text>
      <box height={1} flexShrink={0} />
      {status === "asking" ? (
        <text wrapMode="none">
          <Shimmer text="Asking a throwaway copy of this conversation; the agent itself is not touched" />
        </text>
      ) : lines.length === 0 ? (
        <text fg={t.muted}>{"No answer."}</text>
      ) : (
        lines.slice(scroll, scroll + view).map((l, i) => (
          <text key={i} wrapMode="none" fg={t.text}>
            {l}
          </text>
        ))
      )}
    </Overlay>
  );
}
