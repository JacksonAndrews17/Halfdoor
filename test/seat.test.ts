/** Which models are open at once. Stand-ins for Ollama here report too small a size, as the real one did for NVIDIA's model on a Mac. */
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { test } from 'node:test';
import type { TestContext } from 'node:test';
import { setTimeout as later } from 'node:timers/promises';
import type { LwError } from '../src/contract/index.ts';
import { Config } from '../src/contract/config.ts';
import { createModelClient, Seat } from '../src/core/model.ts';
import type { Own } from '../src/core/model.ts';
import { me, setup } from './helpers.ts';

const GB = 2 ** 30, BOLT = 'halfdoor-bolt:e4b', MAIN = 'qwen3.5:4b', WRITER = 'halfdoor-minicpm5:15b';
/** As measured on the Mac: what Ollama said, and the size of the file. */
const PS: Record<string, number> = { [MAIN]: 3.97e9, [BOLT]: 3347526451, [WRITER]: 3e9, theirs: 1e9, small: 1e9 }, FILE: Record<string, number> = { [MAIN]: 3.4e9, [BOLT]: 6180449047, [WRITER]: 7231010496, theirs: 1e9, small: 1e9 };

async function ollama(t: TestContext, o: { format?: string; /** How long a model stays listed after it was asked to close. */ closing?: number; answers?: () => Promise<unknown> | undefined } = {}) {
  const open = new Set<string>(), log: string[] = [], now = { cloud: false, most: 0, stays: false, fail: false };
  const s = createServer((q, r) => {
    let body = ''; q.on('data', d => { body += d }).on('end', () => void (async () => {
      const b = JSON.parse(body || '{}') as { model: string }, send = (x: object, code = 200) => { r.writeHead(code).end(JSON.stringify(x)) };
      if (q.url === '/api/version') return send({ version: '1' });
      if (q.url === '/api/show') return send({ details: { format: b.model === MAIN ? o.format ?? 'gguf' : 'gguf' }, ...(now.cloud && { remote_host: 'https://ollama.com' }) });
      if (q.url === '/api/tags') return send({ models: Object.entries(FILE).map(([name, size]) => ({ name, size, digest: name })) });
      if (q.url === '/api/ps') return send({ models: [...open].map(name => ({ name, size: PS[name] })) });
      if (q.url === '/v1/models') return send({ data: [] });
      if (q.url === '/api/generate') { log.push(`close ${b.model}`); send({}); if (!now.stays) { await later(o.closing ?? 0); open.delete(b.model) } return }
      log.push(`ask ${b.model}`); open.add(b.model); now.most = Math.max(now.most, open.size);
      await o.answers?.();
      if (now.fail) return send({}, 500);
      send({ choices: [{ message: { content: 'x' }, finish_reason: 'stop' }] });
    })());
  });
  await new Promise<void>(ok => s.listen(0, '127.0.0.1', ok));
  t.after(() => { s.close(); s.closeAllConnections() });
  const origin = `http://127.0.0.1:${(s.address() as AddressInfo).port}`;
  const ask = (seat: Seat, name: string, signal = new AbortController().signal, own?: Own) => createModelClient(Config.parse({ model: { base_url: `${origin}/v1`, name } }), undefined, own, seat).chat({ system: '', user: '', max_tokens: 5, signal });
  return { open, log, now, origin, ask, asks: () => log.filter(l => l.startsWith('ask')) };
}
const seatOf = (gb: number, o: { closeMs?: number; idleMs?: number } = {}) => { const s = new Seat({ memory: gb * GB, ...o }); s.main = MAIN; s.ours = new Set([MAIN, BOLT]); return s };
const gate = () => { let open!: () => void; const shut = new Promise<void>(ok => { open = ok }); return { open, shut } };
async function until(what: () => unknown) { for (let k = 0; k < 500; k++) { if (what()) return; await later(10) } assert.fail('it never happened') }

for (const gb of [8, 16, 18]) test(`${gb} GB: only one model is open, in both directions of a change, though Ollama reports too small a size`, async t => {
  const m = await ollama(t, { closing: 60 }), seat = seatOf(gb);
  for (const n of [MAIN, BOLT, MAIN, MAIN, BOLT]) await m.ask(seat, n);
  assert.deepEqual(m.log, [`ask ${MAIN}`, `close ${MAIN}`, `ask ${BOLT}`, `close ${BOLT}`, `ask ${MAIN}`, `ask ${MAIN}`, `close ${MAIN}`, `ask ${BOLT}`]);
  assert.equal(m.now.most, 1);
});

test('three models take turns too, each gone before the next, and one left by an earlier run goes first', async t => {
  const m = await ollama(t, { closing: 60 }), seat = seatOf(16); m.open.add(WRITER);
  for (const n of [MAIN, BOLT, WRITER, BOLT, MAIN]) await m.ask(seat, n);
  assert.deepEqual(m.asks(), [MAIN, BOLT, WRITER, BOLT, MAIN].map(n => `ask ${n}`)); assert.equal(m.now.most, 1);
  assert.deepEqual(m.log.filter(l => l.startsWith('close')), [WRITER, MAIN, BOLT, WRITER, BOLT].map(n => `close ${n}`));
});

test('with 16 GB even two small models are not open together, and with more both stay if everything open fits', async t => {
  const a = await ollama(t), b = await ollama(t), c = await ollama(t);
  const one = seatOf(16), two = seatOf(24), three = seatOf(24);
  for (const n of [MAIN, 'small', MAIN]) await a.ask(one, n);
  assert.equal(a.now.most, 1); assert.ok(a.log.includes('close small'));
  for (const n of [MAIN, BOLT, MAIN]) await b.ask(two, n);
  assert.deepEqual(b.log.filter(l => l.startsWith('close')), []); assert.equal(b.now.most, 2);
  // 7.4 and 4.1 fit in half of 24 GB. With 4 more of the person's own they don't, and theirs is not the one that goes.
  PS.theirs = 3.5e9; c.open.add('theirs');
  for (const n of [MAIN, BOLT]) await c.ask(three, n);
  PS.theirs = 1e9;
  assert.deepEqual(c.log, [`ask ${MAIN}`, `close ${MAIN}`, `ask ${BOLT}`]); assert.ok(c.open.has('theirs'));
});

test('a model that an earlier run left open goes first, in either copy of Ollama, and the person\'s own stays', async t => {
  const usual = await ollama(t, { format: 'safetensors', closing: 40 }), mine = await ollama(t, { format: 'safetensors' });
  usual.open.add(BOLT); usual.open.add('theirs');
  const own: Own = { ollama: { origin: async () => mine.origin, again() {}, close() {} }, allowed: () => false, told() {} }, seat = seatOf(16);
  await usual.ask(seat, MAIN, undefined, own);
  assert.deepEqual(usual.log, [`close ${BOLT}`]); assert.deepEqual([...usual.open], ['theirs']); assert.deepEqual(mine.log, [`ask ${MAIN}`]);
  // And back: now it is Halfdoor's own copy that has to let go.
  await usual.ask(seat, BOLT, undefined, own);
  assert.deepEqual(mine.log, [`ask ${MAIN}`, `close ${MAIN}`]); assert.equal(mine.open.size, 0); assert.deepEqual(usual.asks(), [`ask ${BOLT}`]);
});

test('a question for another model waits for the answers being written, and later ones wait behind it', async t => {
  const g = gate(), m = await ollama(t, { answers: () => g.shut }), seat = seatOf(16);
  const first = m.ask(seat, MAIN); await until(() => m.log.length === 1);
  const other = m.ask(seat, BOLT); await later(30);
  const late = m.ask(seat, MAIN); await later(50);
  assert.deepEqual(m.log, [`ask ${MAIN}`]);
  g.open(); await Promise.all([first, other, late]);
  assert.deepEqual(m.asks(), [MAIN, BOLT, MAIN].map(n => `ask ${n}`)); assert.equal(m.now.most, 1);
});

test('stopping ends the wait at once, and the place is given back then and after an error', async t => {
  const g = gate(), m = await ollama(t, { answers: () => g.shut }), seat = seatOf(16), stop = new AbortController(), stop2 = new AbortController();
  const first = m.ask(seat, MAIN); await until(() => m.log.length === 1);
  const gone = m.ask(seat, BOLT, stop.signal), behind = m.ask(seat, MAIN, stop2.signal), last = m.ask(seat, MAIN); await later(40);
  const t0 = Date.now(); stop2.abort(); await assert.rejects(behind, (e: LwError) => e.code === 'cancelled');
  stop.abort(); await assert.rejects(gone, (e: LwError) => e.code === 'cancelled'); assert.ok(Date.now() - t0 < 150);
  g.open(); await first; await last;
  assert.ok(!m.log.some(l => l.includes(BOLT)));
  m.now.fail = true; await assert.rejects(m.ask(seat, MAIN)); m.now.fail = false;
  await m.ask(seat, BOLT); assert.equal(m.now.most, 1);
});

test('what was checked before a wait is checked again after it', async t => {
  const g = gate(), m = await ollama(t, { answers: () => g.shut }), seat = seatOf(16);
  const first = m.ask(seat, MAIN); await until(() => m.log.length === 1);
  const other = m.ask(seat, BOLT); await later(40);
  m.now.cloud = true; g.open(); await first;
  await assert.rejects(other, (e: LwError) => e.code === 'cloud_model_refused');
  assert.deepEqual(m.asks(), [`ask ${MAIN}`]);
});

test('a model that does not close counts as the model being away, and names nothing', async t => {
  const m = await ollama(t), seat = seatOf(16, { closeMs: 80 });
  await m.ask(seat, BOLT); m.now.stays = true;
  await assert.rejects(m.ask(seat, MAIN), (e: LwError) => e.code === 'model_offline' && !/bolt|qwen/i.test(e.message));
  assert.equal(await seat.stuck(), true); assert.deepEqual(m.asks(), [`ask ${BOLT}`]);
  m.open.clear(); assert.equal(await seat.stuck(), false);
  await m.ask(seat, MAIN); assert.equal(m.now.most, 1);
});

test('a job waits for room and goes on, and only fails once the usual time is over', async t => {
  const m = await ollama(t), job = { source: 'docs', role: 'reader', instruction: 'Sum up', label: 'x' } as never;
  const run = async (graceMs: number) => {
    const s = await setup({ files: { 'a.md': 'Some words.' }, core: { seat: seatOf(16, { closeMs: 30 }), offlineGraceMs: graceMs, offlineProbeMs: 20 } as never });
    s.writeConfig({ model: { base_url: `${m.origin}/v1`, name: MAIN, context_tokens: 8192, team: { write: BOLT } } });
    t.after(() => s.close());
    m.open.clear(); m.open.add(BOLT); m.now.stays = true;
    const { job_id } = await s.core.startJob(me, job);
    return { s, status: async () => (await s.core.floorStatus()).jobs.find(j => j.job_id === job_id)!.status };
  };
  const long = await run(60_000); await later(250);
  assert.ok(['queued', 'running'].includes(await long.status()));
  m.open.clear(); m.now.stays = false;
  for (let k = 0; k < 300 && await long.status() !== 'done'; k++) await later(10);
  assert.equal(await long.status(), 'done');
  const short = await run(150);
  for (let k = 0; k < 300 && await short.status() !== 'failed'; k++) await later(10);
  assert.equal(await short.status(), 'failed');
});

test('a second model is closed soon after its work and when Halfdoor quits, and the main one is left', async t => {
  const m = await ollama(t), seat = seatOf(64, { idleMs: 40 });
  await m.ask(seat, MAIN); await m.ask(seat, BOLT); await until(() => !m.open.has(BOLT));
  assert.deepEqual([...m.open], [MAIN]);
  // Also while the main model goes on working.
  const busy = seatOf(64, { idleMs: 80 }); await m.ask(busy, BOLT);
  for (let k = 0; k < 15 && m.open.has(BOLT); k++) { await m.ask(busy, MAIN); await later(20) }
  assert.deepEqual([...m.open], [MAIN]);
  const quits = seatOf(64); await m.ask(quits, MAIN); await m.ask(quits, BOLT); await quits.end();
  await until(() => !m.open.has(BOLT)); assert.deepEqual([...m.open], [MAIN]);
});
