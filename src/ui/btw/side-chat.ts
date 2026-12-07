/** Sends one message to the side conversation, forking it on the first one. Shared by the pane and /btw. */
import type { RuntimeManager } from "../../paseo/runtime-manager";
import type { UiStore } from "../../stores/ui";

export const sideChatKey = (hostId: string, agentId: string) => `${hostId}:${agentId}`;

export async function sendSideChat(
  ctx: { ui: UiStore; runtimes: RuntimeManager },
  params: { hostId: string; agentId: string; text: string },
): Promise<void> {
  const { hostId, agentId } = params;
  const text = params.text.trim();
  if (!text) return;
  const runtime = ctx.runtimes.get(hostId);
  if (!runtime) throw new Error("Host not connected");
  const key = sideChatKey(hostId, agentId);
  const session = ctx.ui.getState().btwSessions[key];
  if (session) await runtime.send(session.agentId, text);
  else {
    const fork = await runtime.openSideChat(agentId, text);
    ctx.ui.actions.setBtwSession(key, { hostId, agentId: fork });
  }
  ctx.ui.actions.setBtwDraft(key, "");
}
