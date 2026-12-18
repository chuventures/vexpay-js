/**
 * Shared by `checkout.ts` and `onboard.ts`: a `message` listener that trusts only one
 * window on one origin, and only `vexpay:*` messages.
 */
export const PREFIX = 'vexpay:';

export type FrameMessage = { type: string } & Record<string, unknown>;

/** Listens for `vexpay:*` messages from `source()` on `origin`. Returns a function that stops listening. */
export function listenToFrame(
  origin: string,
  source: () => Window | null | undefined,
  handler: (data: FrameMessage, event: MessageEvent) => void,
): () => void {
  const onMessage = (event: MessageEvent) => {
    const expected = source();
    if (!expected || event.source !== expected || event.origin !== origin) return;
    const data = event.data as { type?: unknown } | null;
    if (!data || typeof data.type !== 'string' || !data.type.startsWith(PREFIX)) return;
    handler(data as FrameMessage, event);
  };
  window.addEventListener('message', onMessage);
  return () => window.removeEventListener('message', onMessage);
}

/** The sandbox both embeds use: scripts and forms on our origin, popups that escape the sandbox. */
export const FRAME_SANDBOX =
  'allow-scripts allow-forms allow-same-origin allow-popups allow-popups-to-escape-sandbox allow-top-navigation-by-user-activation';
