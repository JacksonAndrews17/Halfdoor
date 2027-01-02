/**
 * The larger model that can answer in the browser, so that nothing has to go to Claude. It needs a graphics chip and a
 * large download, so the page only offers it where it will work, and starts it only after a yes.
 */
import { ask, reading, room } from '../src/chat.ts';
import { machine } from '../src/choose.ts';
import { bytesIn } from '../src/download.ts';
import { PART, SUMS as PARTS } from '../src/parts.ts';
import type { Model } from './chat.ts';
import { graphics } from './graphics.ts';
import { buckets, hasSome, removeAll, shelf } from './shelf.ts';

export type Why = 'phone' | 'browser' | 'graphics' | 'memory' | 'space';
/** One fixed version. Every part of it has its checksum in parts.ts. */
const MODEL: Model = { url: 'https://huggingface.co/litert-community/gemma-4-E2B-it-litert-lm/resolve/c6a1202a829ddd234650c1adaebfa7215c935c8b/gemma-4-E2B-it-gpu.litertlm', sha256: '3128b3d7ac7f261fce24d69fb25f1c6138be9abda54f54d6693c759564121396', size: 2_386_877_044, part: PART, sums: PARTS };
export const CHAT = { name: 'Gemma 4 E2B', maker: 'Google', license: 'Apache 2.0', bytes: MODEL.size, from: 'huggingface.co' };
/**
 * Below these a page would take too long to read, or an answer too long to write. They leave room, because the same chip can be
 * a third slower the next time. MEMORY, in GB, is the least we have tried. A browser that doesn't say gets no offer.
 */
const SUMS = 150, COPIES = 8, MEMORY = 16, SPARE = 1.2, SPEED = 'chat-speed';

export async function canAnswer(): Promise<{ ok: true } | { ok: false; why: Why }> {
  const no = (why: Why) => ({ ok: false as const, why }), { phone, memory } = machine(navigator as Navigator & { deviceMemory?: number });
  if (phone) return no('phone');
  // Without these the model would be downloaded again on every visit, or not run at all. Chrome and Edge have both.
  if (!navigator.gpu || !('Suspending' in WebAssembly) || !buckets()) return no('browser');
  if (memory === undefined || memory < MEMORY) return no('memory');
  const chip = await graphics();
  if (!chip?.fits || chip.sums < SUMS || chip.copies < COPIES) return no('graphics');
  const left = MODEL.size - await here();
  if (left) { const { quota = 0, usage = 0 } = await navigator.storage.estimate(); if (quota - usage < left * SPARE) return no('space') }
  return { ok: true };
}
/** How many bytes of the model are in the browser already. */
export async function here(): Promise<number> { return await hasSome() ? bytesIn(MODEL, await (await shelf(MODEL.sha256)).numbers()) : 0 }
export { hasSome };
/** Removes all of it, half a download included. */
export async function forget(): Promise<void> { unload(); await removeAll() }

type Note = { id: number; got?: number; waiting?: boolean; text?: string; error?: string; end?: { text?: string; speed?: number } };
let worker: Worker | undefined, ready = false, count = 0;
const waits = new Map<number, { note: (n: Note) => void; no: (e: Error) => void }>();
function drop(e: Error): void { worker?.terminate(); worker = undefined; ready = false; const all = [...waits.values()]; waits.clear(); for (const w of all) w.no(e) }
function send(message: object, note: (n: Note) => void): { id: number; end: Promise<NonNullable<Note['end']>> } {
  if (!worker) {
    worker = new Worker('/chat.js');
    worker.onerror = e => drop(new Error(e.message || 'The worker stopped.'));
    worker.onmessage = ({ data }: MessageEvent<Note>) => waits.get(data.id)?.note(data);
  }
  const id = ++count;
  const end = new Promise<NonNullable<Note['end']>>((yes, no) => waits.set(id, { no, note: n => { if (n.error) { waits.delete(id); no(new Error(n.error)) } else if (n.end) { waits.delete(id); yes(n.end) } else note(n) } }));
  worker.postMessage({ ...message, id });
  return { id, end };
}
/** Frees the memory. The download stays. */
export const unload = (): void => drop(new Error('stopped'));

/** Returns at once when the model is already running. */
export async function load(onProgress: (done: number, total: number, waiting: boolean) => void, signal: AbortSignal): Promise<void> {
  signal.throwIfAborted();
  if (ready && worker) return;
  signal.addEventListener('abort', unload, { once: true });
  try { await send({ load: MODEL }, n => { if (n.got !== undefined) onProgress(n.got, MODEL.size, !!n.waiting) }).end; ready = true }
  // A model that didn't start can leave the graphics chip's memory full.
  catch (e) { drop(e as Error); throw e } finally { signal.removeEventListener('abort', unload) }
}
const speed = (): number | undefined => { try { return Number(localStorage.getItem(SPEED)) || undefined } catch { return undefined } };
/** `picks` are the numbers of the lines the small model chose. `partial` means that only the parts around them were read. */
export async function answer({ question, text, picks }: { question: string; text: string; picks: readonly number[] }, onText: (text: string) => void, signal: AbortSignal): Promise<{ text: string; partial: boolean; seconds: number }> {
  signal.throwIfAborted();
  const part = reading(text, picks, room(speed())), from = performance.now(), { id, end } = send({ ask: ask(question, part) }, n => { if (n.text !== undefined) onText(n.text) });
  const stop = () => { worker?.postMessage({ id, stop: true }); waits.get(id)?.no(new Error('stopped')); waits.delete(id) };
  signal.addEventListener('abort', stop, { once: true });
  try {
    const out = await end;
    if (!out.text) throw new Error('no answer');
    // A short text says little about how fast long ones are read.
    if (out.speed && part.text.length > 3000) try { localStorage.setItem(SPEED, String(Math.round(out.speed))) } catch {}
    return { text: out.text, partial: part.partial, seconds: (performance.now() - from) / 1000 };
  } finally { signal.removeEventListener('abort', stop) }
}
