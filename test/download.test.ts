import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import test from 'node:test';
import { bytesIn, download, lengthOf, TRIES } from '../service/src/download.ts';
import type { File, Progress, Shelf } from '../service/src/download.ts';
import { PART, SUMS } from '../service/src/parts.ts';

const MB = 2 ** 20, whole = randomBytes(9 * MB + 12_345), part = 2 * MB;
const file: File = { url: 'https://files.test/model', size: whole.length, part, sums: Array.from({ length: Math.ceil(whole.length / part) }, (_, n) => createHash('sha256').update(whole.subarray(n * part, (n + 1) * part)).digest('hex')) };
function memory() {
  const kept = new Map<number, Buffer>();
  const shelf: Shelf = { numbers: async () => [...kept.keys()], get: async n => kept.has(n) ? new Blob([new Uint8Array(kept.get(n)!)]) : undefined, put: async (n, b) => { kept.set(n, Buffer.from(b)) }, drop: async n => { kept.delete(n) } };
  return { kept, shelf };
}
type Answer = { give?: number; silent?: boolean; no?: boolean; status?: number; ignoreRange?: boolean; change?: (b: Buffer) => void };
/** Answers each request by its number. `give` bytes come in before the connection breaks off. */
function line(answer: (n: number) => Answer) {
  const asked: number[] = [], waits: number[] = [], told: Progress[] = [];
  const get = (async (_: string, { headers, signal }: { headers: { range: string }; signal: AbortSignal }) => {
    const from = Number(/^bytes=(\d+)-$/.exec(headers.range)![1]), a = answer(asked.push(from));
    if (a.no) throw new TypeError('Failed to fetch');
    if (a.status) return new Response('busy', { status: a.status });
    const data = Buffer.from(whole.subarray(a.ignoreRange ? 0 : from)); a.change?.(data);
    let at = 0; const end = a.give ?? data.length;
    const body = new ReadableStream<Uint8Array>({ pull(c) {
      if (at >= end) { if (a.silent) return new Promise<void>(done => signal.addEventListener('abort', () => done())); if (a.give === undefined) c.close(); else c.error(new TypeError('network error')); return }
      const to = Math.min(end, at + 300_001); c.enqueue(new Uint8Array(data.subarray(at, to))); at = to;
    } });
    return new Response(body, a.ignoreRange ? {} : { status: 206, headers: { 'content-range': `bytes ${from}-${whole.length - 1}/${whole.length}` } });
  }) as unknown as typeof fetch;
  return { asked, waits, told, run: async (shelf: Shelf) => Buffer.from(await (await download(file, shelf, p => told.push(p), { fetch: get, wait: async s => { waits.push(s) }, quiet: .05 })).arrayBuffer()) };
}

test('a download whose connection breaks off many times goes on from the same byte each time', async () => {
  const { shelf } = memory(), l = line(n => n < 8 ? { give: 1_200_000 } : {});
  assert.ok((await l.run(shelf)).equals(whole));
  assert.deepEqual(l.asked, [0, 1, 2, 3, 4, 5, 6, 7].map(n => n * 1_200_000));
  // Each try brought something, so the waiting never grew.
  assert.deepEqual(new Set(l.waits), new Set([TRIES[0]]));
  const got = l.told.map(p => p.got); assert.deepEqual(got, [...got].sort((a, b) => a - b)); assert.equal(got.at(-1), whole.length);
});
test('it gives up after a few tries without a connection, and a later visit goes on from what was kept', async () => {
  const { shelf, kept } = memory(), l = line(n => n === 1 ? { give: 5 * MB } : n === 3 ? { status: 503 } : { no: true });
  await assert.rejects(l.run(shelf), /^Error: download$/);
  assert.deepEqual(l.waits, TRIES); assert.equal(l.told.at(-1)!.waiting, true);
  assert.deepEqual([...kept.keys()], [0, 1]); assert.equal(bytesIn(file, [...kept.keys()]), 4 * MB);
  const later = line(() => ({}));
  assert.ok((await later.run(shelf)).equals(whole)); assert.deepEqual(later.asked, [4 * MB]);
  const again = line(() => ({ no: true }));
  assert.ok((await again.run(shelf)).equals(whole)); assert.deepEqual(again.asked, []);
});
test('a connection that falls silent, one that ends early and a server that ignores the range are all survived', async () => {
  const l = line(n => n === 1 ? { give: 3 * MB, silent: true } : n === 2 ? { change: b => { b.fill(0, MB) }, give: MB } : n === 3 ? { ignoreRange: true } : {});
  assert.ok((await l.run(memory().shelf)).equals(whole)); assert.equal(l.asked.length, 3);
});
test('a part that is wrong is fetched again once, and a file that stays wrong is refused and not kept', async () => {
  const broken = (b: Buffer) => { b[10]! ^= 1 }, once = line(n => n === 1 ? { change: broken } : {}), m = memory();
  assert.ok((await once.run(m.shelf)).equals(whole)); assert.deepEqual(once.asked, [0, 0]);
  const other = memory(), always = line(() => ({ change: broken }));
  await assert.rejects(always.run(other.shelf), /^Error: wrong-file$/); assert.equal(other.kept.size, 0);
});
test('a kept part that went bad is found at the end and fetched again', async () => {
  const { shelf, kept } = memory(); await line(() => ({})).run(shelf);
  kept.get(1)![5]! ^= 1; kept.delete(3);
  const l = line(() => ({}));
  assert.ok((await l.run(shelf)).equals(whole)); assert.deepEqual(l.asked, [3 * part, part]);
});
test('a full disk is said as such and not tried again', async () => {
  const l = line(() => ({})), { shelf } = memory(), full = Object.assign(new Error('full'), { name: 'QuotaExceededError' });
  await assert.rejects(l.run({ ...shelf, put: async () => { throw full } }), full); assert.deepEqual(l.waits, []);
});
test('the list of checksums covers the whole model file', () => {
  const size = 2_386_877_044, f: File = { url: '', size, part: PART, sums: SUMS };
  assert.equal(SUMS.length, Math.ceil(size / PART)); assert.ok(SUMS.every(s => /^[0-9a-f]{64}$/.test(s)));
  assert.equal(bytesIn(f, SUMS.map((_, n) => n)), size); assert.ok(lengthOf(f, SUMS.length - 1) > 0);
});
