/** Where the browser keeps the parts of the larger model: a storage bucket of its own, so that removing it can't touch anything else. */
import type { Shelf } from '../src/download.ts';

interface Bucket { caches: CacheStorage; persist?(): Promise<boolean> }
interface Buckets { keys(): Promise<string[]>; open(name: string): Promise<Bucket>; delete(name: string): Promise<void> }
const NAME = 'litertlm-models', PARTS = 'parts';
/** Only Chrome and Edge have these, and only they read a large kept file without copying it. */
export const buckets = (): Buckets | undefined => (navigator as Navigator & { storageBuckets?: Buckets }).storageBuckets;
const address = (sha256: string, n: number | '') => new URL(`/model/${sha256.slice(0, 12)}/${n}`, location.origin).href;

export async function shelf(sha256: string): Promise<Shelf> {
  const bucket = await buckets()!.open(NAME), cache = await bucket.caches.open(PARTS), start = address(sha256, '');
  return {
    numbers: async () => (await cache.keys()).filter(r => r.url.startsWith(start)).map(r => Number(r.url.slice(start.length))),
    get: async n => (await cache.match(address(sha256, n)))?.blob(),
    put: (n, bytes) => cache.put(address(sha256, n), new Response(bytes)),
    drop: async n => { await cache.delete(address(sha256, n)) },
  };
}
/** Asks the browser not to clear it by itself, and clears what an older version of this page or of the model left. */
export async function tidy(sha256: string): Promise<void> {
  const bucket = await buckets()!.open(NAME), start = address(sha256, '');
  await bucket.persist?.().catch(() => false);
  for (const name of await bucket.caches.keys()) if (name !== PARTS) await bucket.caches.delete(name);
  const cache = await bucket.caches.open(PARTS);
  for (const r of await cache.keys()) if (!r.url.startsWith(start)) await cache.delete(r);
}
/** True for anything at all, half a download too. Makes nothing. */
export async function hasSome(): Promise<boolean> {
  const all = buckets();
  if (!all || !(await all.keys()).includes(NAME)) return false;
  const { caches } = await all.open(NAME);
  for (const name of await caches.keys()) if ((await (await caches.open(name)).keys()).length) return true;
  return false;
}
export const removeAll = async (): Promise<void> => { await buckets()?.delete(NAME) };
