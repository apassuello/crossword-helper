// The assistant's turn, read as a stream (theme-assistant spec, section 4.4).
import { describe, it, expect, vi, afterEach } from 'vitest';
import { readEvents, sendAssistantTurn } from '../assistant';
import { ApiError } from '../client';

const bytes = (text) => new TextEncoder().encode(text);
const bodyOf = (...chunks) =>
  new ReadableStream({
    start(controller) {
      chunks.forEach((chunk) => controller.enqueue(typeof chunk === 'string' ? bytes(chunk) : chunk));
      controller.close();
    },
  });
const eventsOf = async (...chunks) => {
  const seen = [];
  for await (const event of readEvents(bodyOf(...chunks))) seen.push(event);
  return seen;
};

const DONE = { type: 'done', stop: 'end', conversation: [{ role: 'user' }] };
const answerWith = (body, init) => vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(body, init));

afterEach(() => vi.restoreAllMocks());

describe('readEvents', () => {
  it('reads several events from one chunk', async () => {
    expect(await eventsOf('data: {"a":1}\n\ndata: {"a":2}\n\n')).toEqual([{ a: 1 }, { a: 2 }]);
  });

  it('joins an event split between chunks, its blank line included', async () => {
    expect(await eventsOf('da', 'ta: {"a"', ':1}\n', '\ndata: {"a":2}\n\n')).toEqual([{ a: 1 }, { a: 2 }]);
  });

  it('joins a letter whose bytes are split between chunks', async () => {
    const all = bytes('data: {"a":"é"}\n\n');
    const cut = all.indexOf(0xc3) + 1;
    expect(await eventsOf(all.slice(0, cut), all.slice(cut))).toEqual([{ a: 'é' }]);
  });

  it('skips the keep-alive comment', async () => {
    expect(await eventsOf(': heartbeat\n\n: heartbeat\n\ndata: {"a":1}\n\n')).toEqual([{ a: 1 }]);
  });
});

describe('sendAssistantTurn', () => {
  it('posts the turn and hands over each event in order', async () => {
    const fetched = answerWith(`data: {"type":"text","text":"Hi"}\n\ndata: ${JSON.stringify(DONE)}\n\n`);
    const onEvent = vi.fn();
    await sendAssistantTurn({ message: 'm', size: 15, theme: { entries: [] }, conversation: undefined }, onEvent);

    const [url, options] = fetched.mock.calls[0];
    expect(url).toBe('/api/assistant/turns');
    expect(options.method).toBe('POST');
    expect(options.headers).toEqual({ 'Content-Type': 'application/json' });
    expect(JSON.parse(options.body)).toEqual({ message: 'm', size: 15, theme: { entries: [] } });
    expect(onEvent.mock.calls.map(([event]) => event)).toEqual([{ type: 'text', text: 'Hi' }, DONE]);
  });

  it('throws the refusal of a turn that never began', async () => {
    const refusal = { error: { code: 'ASSISTANT_UNAVAILABLE', message: 'no', details: { missing: ['package'] } } };
    answerWith(JSON.stringify(refusal), { status: 503 });
    const error = await sendAssistantTurn({}, vi.fn()).catch((e) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 503, code: 'ASSISTANT_UNAVAILABLE', details: { missing: ['package'] } });
  });

  it('throws when the stream ends without a last event', async () => {
    answerWith('data: {"type":"text","text":"Hi"}\n\n');
    await expect(sendAssistantTurn({}, vi.fn())).rejects.toMatchObject({ code: 'CUT_OFF' });
  });

  it('throws when the connection drops in the middle', async () => {
    const dropped = new ReadableStream({
      pull(controller) {
        controller.error(new TypeError('network error'));
      },
    });
    answerWith(dropped);
    await expect(sendAssistantTurn({}, vi.fn())).rejects.toMatchObject({ code: 'CUT_OFF' });
  });

  it('gives the signal to the request, so that aborting it ends the turn', async () => {
    const fetched = answerWith(`data: ${JSON.stringify(DONE)}\n\n`);
    const { signal } = new AbortController();
    await sendAssistantTurn({}, vi.fn(), signal);
    expect(fetched.mock.calls[0][1].signal).toBe(signal);
  });

  it('throws NETWORK when the backend cannot be reached', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('refused'));
    await expect(sendAssistantTurn({}, vi.fn())).rejects.toMatchObject({ status: 0, code: 'NETWORK' });
  });
});
