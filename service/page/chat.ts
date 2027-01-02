/** Runs the larger model beside the page. The document and the question come in, and the answer goes back to the page. Nothing leaves the browser. */
import { Engine, loadLiteRtLm } from '@litert-lm/core';
import type { Conversation } from '@litert-lm/core';
import { ANSWER_TOKENS, SYSTEM, TOKENS } from '../src/chat.ts';
import { download, QUIET } from '../src/download.ts';
import type { File } from '../src/download.ts';
import { shelf, tidy } from './shelf.ts';

type Ask = { id: number } & ({ load: Model } | { ask: string } | { stop: true });
// The model's program writes notes about itself to the console, which nobody here needs.
for (const k of ['log', 'info', 'debug', 'warn', 'error'] as const) console[k] = () => {};
let engine: Engine | undefined, talk: Conversation | undefined, busy: Promise<unknown> = Promise.resolve();
const tell = (id: number, note: object) => postMessage({ id, ...note });

export interface Model extends File { sha256: string }
/** Until the time is up, or the computer is online again. */
const wait = (seconds: number) => new Promise<void>(done => { const end = () => { clearTimeout(timer); removeEventListener('online', end); done() }, timer = setTimeout(end, seconds * 1000); addEventListener('online', end) });
/** One tab at a time, so that two don't download the same. */
const fetched = (id: number, model: Model): Promise<Blob> => navigator.locks.request('halfdoor-model', async () => {
  await tidy(model.sha256);
  return download(model, await shelf(model.sha256), p => tell(id, p), { fetch: fetch.bind(self), wait, quiet: QUIET });
});
async function load(id: number, model: Model): Promise<void> {
  if (!engine) {
    const blob = await fetched(id, model);
    tell(id, { got: model.size });
    await loadLiteRtLm(new URL('/chat/', self.location.href).href);
    engine = await Engine.create({ model: blob, maxNumTokens: TOKENS, benchmarkEnabled: true });
  }
  tell(id, { end: {} });
}
async function answer(id: number, text: string): Promise<void> {
  if (!engine) throw new Error('not loaded');
  const c = talk = await engine.createConversation({ systemMessage: SYSTEM, samplerConfig: { k: 1 }, sessionConfig: { maxOutputTokens: ANSWER_TOKENS } });
  try {
    let out = '';
    for await (const m of c.sendMessageStream(text)) { const more = typeof m.content === 'string' ? m.content : (m.content ?? []).map(p => p.type === 'text' ? p.text : '').join(''); if (more) tell(id, { text: out += more }) }
    const b = await c.getBenchmarkInfo().catch(() => undefined);
    tell(id, { end: { text: out.trim(), speed: b?.lastPrefillTokensPerSecond } });
  } finally { talk = undefined; await c.close() }
}
addEventListener('message', ({ data }: MessageEvent<Ask>) => {
  if ('stop' in data) return void talk?.cancel();
  // One at a time. An answer that was stopped ends before the next one starts.
  busy = busy.then(() => 'load' in data ? load(data.id, data.load) : answer(data.id, data.ask)).catch(e => tell(data.id, { error: String((e as Error)?.message ?? e).slice(0, 300) }));
});
