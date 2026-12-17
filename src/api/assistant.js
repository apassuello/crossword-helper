/**
 * The theme assistant's turn (theme-assistant spec, section 4.4). Its answer is a stream, which
 * `request` in client.js cannot read, and the turn has a body, which an EventSource cannot send.
 */
import { ApiError, clean, normalizeError, parseBody } from './client';

/** The objects of a stream of `data: <json>` lines; its keep-alive comments are skipped. */
export async function* readEvents(body) {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let pending = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return;
    pending += decoder.decode(value, { stream: true });
    const blocks = pending.split('\n\n');
    pending = blocks.pop();
    for (const block of blocks) {
      if (block.startsWith('data: ')) yield JSON.parse(block.slice('data: '.length));
    }
  }
}

const cutOff = () => new ApiError({ status: 0, code: 'CUT_OFF', message: 'The answer was cut off.' });

/**
 * POST /api/assistant/turns. Hands each event to `onEvent` and resolves after the last one, `done`
 * or `error`. Throws an ApiError when the turn was refused, or when the stream ended without one.
 * Aborting `signal` ends the request, which is how a turn is stopped (section 4.3); it throws then too.
 */
export async function sendAssistantTurn(turn, onEvent, signal) {
  let response;
  try {
    response = await fetch('/api/assistant/turns', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(clean(turn)),
      signal,
    });
  } catch (e) {
    throw new ApiError({ status: 0, code: 'NETWORK', message: (e && e.message) || 'Network request failed' });
  }
  if (!response.ok) throw normalizeError(response.status, await parseBody(response));

  try {
    for await (const event of readEvents(response.body)) {
      onEvent(event);
      if (event.type === 'done' || event.type === 'error') return;
    }
  } catch {
    throw cutOff();
  }
  throw cutOff();
}
