/**
 * Fetches a large file in parts and keeps each part as soon as it has come in and its checksum is right. A connection that
 * breaks off costs at most one part, and a later visit goes on from there.
 */
export interface File { url: string; size: number; part: number; sums: readonly string[] }
/** Where the parts are kept. */
export interface Shelf { numbers(): Promise<number[]>; get(n: number): Promise<Blob | undefined>; put(n: number, bytes: Uint8Array<ArrayBuffer>): Promise<void>; drop(n: number): Promise<void> }
/** `waiting` means that the connection broke off and it will try again. */
export interface Progress { got: number; waiting?: boolean }
export interface Ways { fetch: typeof fetch; wait(seconds: number): Promise<void>; quiet: number }

/** Seconds before each new try. After the last one it gives up. As soon as more comes in, it starts again from the first. */
export const TRIES = [1, 2, 5, 10, 20, 30];
/** So much has to come in before a try counts as one that worked. */
const WORKED = 2 ** 20;
/** Seconds without a byte after which a connection counts as broken. Some never say so. */
export const QUIET = 30;

export const lengthOf = (f: File, n: number): number => Math.min(f.part, f.size - n * f.part);
export const bytesIn = (f: File, numbers: readonly number[]): number => numbers.reduce((sum, n) => sum + lengthOf(f, n), 0);
const sum = async (data: BufferSource) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', data))].map(b => b.toString(16).padStart(2, '0')).join('');

/** Bytes of the file from `from` on. Fails when the connection does, when it falls silent, or when something else answers. */
async function* bytes(f: File, from: number, { fetch, quiet }: Ways): AsyncGenerator<Uint8Array> {
  const stop = new AbortController(), within = async <T>(p: Promise<T>): Promise<T> => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try { return await Promise.race([p, new Promise<never>((_, no) => { timer = setTimeout(() => no(new Error('silent')), quiet * 1000) })]) } finally { clearTimeout(timer) }
  };
  try {
    const r = await within(fetch(f.url, { headers: { range: `bytes=${from}-` }, signal: stop.signal }));
    // A server that ignores the range sends the whole file, and the start is skipped.
    let skip = r.status === 200 ? from : 0;
    if (!r.body || (r.status !== 200 && r.status !== 206)) throw new Error(`answer ${r.status}`);
    const range = r.headers.get('content-range');
    if (r.status === 206 && range && range !== `bytes ${from}-${f.size - 1}/${f.size}`) throw new Error('another range');
    const reader = r.body.getReader();
    for (;;) {
      const { done, value } = await within(reader.read());
      if (done) return;
      const cut = Math.min(skip, value.length); skip -= cut;
      if (cut < value.length) yield value.subarray(cut);
    }
  } finally { stop.abort() }
}

/** The whole file, from what is kept and what is fetched. Every byte is checked when it comes in and again at the end. */
export async function download(f: File, shelf: Shelf, tell: (p: Progress) => void, ways: Ways): Promise<Blob> {
  const have = new Set(await shelf.numbers()), wrong = new Set<number>();
  const next = () => { for (let n = 0; n < f.sums.length; n++) if (!have.has(n)) return n; return -1 };
  const refuse = (n: number) => { if (wrong.has(n)) throw new Error('wrong-file'); wrong.add(n) };
  let fetched = false, fails = 0, n = next(), part = new Uint8Array(0), filled = 0;
  const start = (at: number) => { n = at; filled = 0; part = new Uint8Array(at < 0 ? 0 : lengthOf(f, at)) }, got = () => bytesIn(f, [...have]) + filled;
  start(n);
  for (;;) {
    while (n >= 0) {
      fetched = true;
      let fresh = 0; const from = bytes(f, n * f.part + filled, ways);
      if (!fails) tell({ got: got() });
      try {
        part: for (;;) {
          let step: IteratorResult<Uint8Array>;
          try { step = await from.next(); if (step.done) throw new Error('ended early') } catch {
            if (fresh >= WORKED) fails = 0;
            if (fails >= TRIES.length) throw new Error('download');
            tell({ got: got(), waiting: true });
            await ways.wait(TRIES[fails++]!);
            break;
          }
          for (let data = step.value; data.length;) {
            const some = data.subarray(0, part.length - filled);
            part.set(some, filled); filled += some.length; fresh += some.length; data = data.subarray(some.length);
            if (filled < part.length) continue;
            if (await sum(part) !== f.sums[n]) { refuse(n); start(n); break part }
            await shelf.put(n, part); have.add(n);
            const after = next(), follows = after === n + 1;
            start(after);
            if (!follows) break part;
          }
          tell({ got: got() });
        }
      } finally { await from.return(undefined) }
    }
    tell({ got: got() });
    const blobs: Blob[] = [];
    for (let i = 0; i < f.sums.length; i++) {
      const b = await shelf.get(i);
      if (b?.size === lengthOf(f, i) && (!fetched || await sum(await b.arrayBuffer()) === f.sums[i])) { blobs.push(b); continue }
      refuse(i); await shelf.drop(i); have.delete(i);
    }
    if (blobs.length === f.sums.length) return new Blob(blobs);
    start(next());
  }
}
