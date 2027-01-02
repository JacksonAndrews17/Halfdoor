import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { test } from 'node:test';
import { setTimeout as later } from 'node:timers/promises';
import { TOOLS, TURNS_NOTE, WORK_KINDS } from '../src/contract/index.ts';
import type { KindScore, LwError, ToolInput, WorkKind } from '../src/contract/index.ts';
import { Config } from '../src/contract/config.ts';
import { createModelClient, Seat } from '../src/core/model.ts';
import { isMade, known, MODELS } from '../src/guide/catalog.ts';
import { judge, suggest } from '../src/guide/fit.ts';
import { offersFor } from '../src/guide/offers.ts';
import { createPuller } from '../src/guide/models.ts';
import { readFacts } from '../src/scores/facts.ts';
import { SHORT, TESTED } from '../src/scores/tested.ts';
import type { AnswerRequest } from '../src/fake-model/server.ts';
import { measured } from '../src/scores/rules.ts';
import { better, isBetter, worthGetting } from '../src/scores/team.ts';
import { chooseModel, chooseTeam } from '../src/setup.ts';
import { finish, me, setup } from './helpers.ts';
import type { SetupOptions } from './helpers.ts';
import { sortPhrases } from './private-helpers.ts';

const SHAPE = { type: 'object', properties: { client: { type: 'string' } }, required: ['client'] };
const COPY = { id: 'facts', title: 'Find who', kind: 'copy', instruction: 'Copy the client.', output_schema: SHAPE };
const LETTER = { id: 'letter', title: 'Write', kind: 'write', uses: ['facts'], instruction: 'Write a short letter to the client.' };
const LOOK = { id: 'look', title: 'Check', kind: 'check', uses: ['file', 'letter'], instruction: 'Does the letter fit the file?' };
const ALL = { id: 'all', title: 'Sum up', kind: 'write', uses: ['letter'], over: 'all_together', instruction: 'Write one line about all letters.' };
const FILES = { 'ada.md': 'Client: Ada Quill', 'bo.md': 'Client: Bo Marsh', 'cy.md': 'Client: Cy Dole' };
const answer = ({ system, user }: AnswerRequest) => {
  if (system.startsWith('You check another worker\'s answer against')) return '{"supported": true}';
  if (system.startsWith('You check')) return '{"right": true, "why": ""}';
  if (system.startsWith('You sort')) return sortPhrases(user);
  const client = /Client: (.*)/.exec(user)?.[1];
  if (system.startsWith('You find')) return JSON.stringify({ items: client ? [{ client }] : [] });
  if (system.startsWith('You write')) return `Dear ${/"client":"([^"]*)"/.exec(user)?.[1] ?? 'all'}, thank you.`;
  return JSON.stringify({ found: client && user.includes(client) ? [{ kind: 'name', text: client }] : [], items: [] });
};
type M = Awaited<ReturnType<typeof setup>>;
const TEAM = { write: 'writer', check: 'checker' };
const withTeam = (m: M, team: object | undefined = TEAM, more: object = {}) => m.writeConfig({ model: { base_url: m.fake.url, name: 'fake-model', max_parallel: 1, context_tokens: 8192, ...(team && { team }), ...more } });
async function using(o: SetupOptions, f: (m: M) => Promise<void>) { const m = await setup({ files: FILES, parallel: 1, ...o, model: { answer, ...o.model } }); try { withTeam(m); await f(m) } finally { await m.close() } }
const ask = (steps: object[], more: object = {}) => TOOLS.start_job.input.parse({ source: 'docs', label: 'Letters', steps, ...more }) as ToolInput<'start_job'>;
/** Which model was asked, without repeats. */
const order = (m: M) => m.fake.requests.map(r => r.model!).filter((x, k, all) => x !== all[k - 1]);
const asked = (m: M, model: string) => m.fake.requests.filter(r => r.model === model).map(r => JSON.stringify(r.messages));
async function until(what: () => unknown) { for (let k = 0; k < 500; k++) { if (what()) return; await later(10) } assert.fail('it never happened') }

test('in an open job each model does its steps for every file before the next is opened', () => using({}, async m => {
  const j = await m.core.startJob(me, ask([COPY, LETTER, LOOK]));
  const r = await finish(m.core, j.job_id);
  assert.equal(r.status, 'done');
  assert.deepEqual(r.results.map(x => x.text), ['Dear Ada Quill, thank you.', 'Dear Bo Marsh, thank you.', 'Dear Cy Dole, thank you.']);
  assert.deepEqual(order(m), ['fake-model', 'writer', 'checker']);
  assert.deepEqual(m.core.work.jobs()[0]!.steps.map(s => s.model), [undefined, 'writer', 'checker']);
  assert.deepEqual(m.core.work.result(j.job_id).team, TEAM);
}));

test('in a private job only the main model looks for private details', () => using({ mode: 'private' }, async m => {
  const j = await m.core.startJob(me, ask([COPY, LETTER, LOOK], { trial: 3 }));
  await until(() => m.core.desk.counts(j.job_id).waiting === 3);
  await until(() => asked(m, 'checker').length === 3);
  for (const other of ['writer', 'checker']) assert.ok(asked(m, other).every(t => /You write|You check another worker's answer\. /.test(t)), other);
  // Making, then hiding, then the checks that Claude must not notice.
  assert.deepEqual(order(m), ['fake-model', 'writer', 'fake-model', 'checker']);
  assert.ok(!JSON.stringify(await m.events()).includes('checker'));
}));

test('a full private run: one model at a time, and the person sees whose turn it is', () => using({ mode: 'private', model: { delayMs: 15 } }, async m => {
  const j = await m.core.startJob(me, ask([COPY, LETTER, LOOK, ALL]));
  assert.equal(m.core.work.jobs()[0]!.steps[1]!.model, 'writer');
  const seen = new Set<string>();
  await m.core.work.start(j.job_id);
  await until(() => { const w = m.core.work.jobs()[0]!; if (w.turn) seen.add(`${w.turn.n}/${w.turn.of} ${w.turn.model} ${w.turn.files}`); return w.state !== 'running' });
  assert.equal(m.core.work.jobs()[0]!.state, 'done');
  assert.deepEqual([...seen], ['1/3 fake-model 3', '2/3 writer 3', '3/3 checker 3']);
  assert.deepEqual(order(m), ['fake-model', 'writer', 'checker', 'writer']);
  assert.equal(m.core.work.jobs()[0]!.turn, undefined);
}));

test('a bad answer is tried again within its turn, and a file that fails is left out of the next', () => using({ model: { faults: [{ at: 2, fault: 'bad_json' }, { at: u => u.includes('Cy Dole') && u.includes('Copy the client'), fault: 'bad_json' }] } }, async m => {
  const r = await finish(m.core, (await m.core.startJob(me, ask([COPY, LETTER]))).job_id);
  assert.deepEqual([r.progress.done, r.progress.failed, r.failed_units.map(f => f.file)], [2, 1, ['cy.md']]);
  assert.equal(asked(m, 'writer').length, 2);
  assert.deepEqual(order(m), ['fake-model', 'writer']);
}));

test('Claude is told why nothing comes yet, and sees which model does what', () => using({ model: { delayMs: 60 } }, async m => {
  const s = await m.core.listScores();
  assert.deepEqual(s.scores.map(x => x.model), WORK_KINDS.map(k => (TEAM as Partial<Record<WorkKind, string>>)[k]));
  const j = await m.core.startJob(me, ask([COPY, LETTER]));
  assert.equal((await m.core.checkJob(me, { job_id: j.job_id, after: 0, wait_seconds: 0 })).say, TURNS_NOTE);
  assert.equal((await finish(m.core, j.job_id)).say, undefined);
}));

test('no team: nothing changes. A job that looks things up keeps to the main model', () => using({}, async m => {
  const parsed = TOOLS.start_job.input.safeParse({ source: 'docs', label: 'x', steps: [{ ...COPY, look_up: true }, LETTER] });
  if (parsed.success) { await finish(m.core, (await m.core.startJob(me, parsed.data as ToolInput<'start_job'>)).job_id); assert.deepEqual(order(m), ['fake-model']) } else assert.fail('the step is not valid any more');
  withTeam(m, {}); m.fake.requests.length = 0;
  await finish(m.core, (await m.core.startJob(me, ask([COPY, LETTER, LOOK]))).job_id);
  assert.deepEqual(new Set(order(m)), new Set(['fake-model']));
}));

test('a team is never used on another computer', async () => {
  const m = await setup({ files: FILES, model: { answer } });
  try {
    withTeam(m, TEAM, { base_url: m.fake.url.replace('127.0.0.1', '192.168.1.20'), allow_local_network: true });
    assert.deepEqual((await m.core.listScores()).scores.map(s => s.model), WORK_KINDS.map(() => undefined));
  } finally { await m.close() }
});

test('the choice of a team is kept with the main model, and goes with the app', async () => {
  const m = await setup();
  const team = () => Config.parse(JSON.parse(readFileSync(join(m.home, 'config.json'), 'utf8'))).model.team;
  try {
    chooseTeam(m.home, ['write', 'check'], 'b'); assert.deepEqual(team(), { write: 'b', check: 'b' });
    chooseTeam(m.home, ['check'], undefined); assert.deepEqual(team(), { write: 'b' });
    chooseModel(m.home, m.fake.url, 'c'); assert.deepEqual(team(), { write: 'b' });
    chooseModel(m.home, m.fake.url, 'b'); assert.equal(team(), undefined);
    chooseTeam(m.home, ['write'], 'd'); chooseModel(m.home, 'http://127.0.0.1:1234/v1', 'b'); assert.equal(team(), undefined);
  } finally { await m.close() }
});

test('a second model is suggested only where it was measured in the same way and is clearly ahead', () => {
  const s = (kind: WorkKind, right: number, of: number, basis: 'short_check' | 'tested_by_us' = 'short_check'): KindScore => measured(kind, basis, { right, of });
  assert.ok(isBetter(s('write', 12, 20), s('write', 18, 20)));
  assert.ok(!isBetter(s('write', 15, 20), s('write', 18, 20)));
  assert.ok(!isBetter(s('write', 12, 20), s('write', 65, 68, 'tested_by_us')));
  assert.ok(!isBetter(s('check', 11, 20), s('check', 20, 20)), 'the short check is too kind about claims');
  assert.ok(isBetter(s('check', 46, 72, 'tested_by_us'), s('check', 61, 72, 'tested_by_us')));
  assert.ok(!isBetter({ ...s('write', 1, 20), basis: 'guess' }, s('write', 20, 20)));
  assert.deepEqual(better({ model: 'm', scores: [s('write', 12, 20), s('sort', 19, 20)] }, [{ model: 'a', scores: [s('write', 18, 20), s('sort', 20, 20)] }, { model: 'b', scores: [s('write', 20, 20)] }]).map(b => [b.kind, b.model]), [['write', 'b']]);
  const [x, y] = [MODELS[0]!.name, MODELS[1]!.name], t = (model: string, right: number, on = 'same') => ({ model, kind: 'write' as const, right, of: 68, when: '2027-01-02', on });
  assert.deepEqual(worthGetting(x, () => true, [t(x, 28), t(y, 50)]).map(b => b.model), [y]);
  assert.deepEqual(worthGetting(x, () => false, [t(x, 28), t(y, 50)]), []);
  assert.deepEqual(worthGetting(x, () => true, [t(x, 28), t(y, 50, 'other files')]), []);
});

test('a missing model of the team stops the job before it starts, and the last model is closed before another opens', async () => {
  const calls: string[] = [], sizes: Record<string, number> = { one: 4e10, two: 4e10, tiny: 1, small: 1 }, open = new Set<string>();
  const server = createServer((req, res) => {
    let body = ''; req.on('data', c => { body += c }).on('end', () => {
      const b = body ? JSON.parse(body) as { model?: string; keep_alive?: number } : {}, send = (o: object, code = 200) => { res.writeHead(code).end(JSON.stringify(o)) };
      if (req.url === '/api/version') return send({ version: '1' });
      if (req.url === '/api/show') return b.model! in sizes ? send({ details: { format: 'gguf' } }) : send({ error: `model '${b.model}' not found` }, 404);
      if (req.url === '/api/tags') return send({ models: Object.entries(sizes).map(([name, size]) => ({ name, size, digest: name })) });
      if (req.url === '/api/ps') return send({ models: [...open].map(name => ({ name, size: sizes[name] })) });
      if (req.url === '/v1/models') return send({ data: Object.keys(sizes).map(id => ({ id })) });
      if (req.url === '/api/generate') { calls.push(`close ${b.model}`); open.delete(b.model!); return send({}) }
      calls.push(`ask ${b.model}`); open.add(b.model!); send({ choices: [{ message: { content: 'x' }, finish_reason: 'stop' }] });
    });
  });
  await new Promise<void>(ok => server.listen(0, '127.0.0.1', ok));
  const base_url = `http://127.0.0.1:${(server.address() as { port: number }).port}/v1`, seat = new Seat({ memory: 64 * 2 ** 30 });
  const client = (name: string) => createModelClient(Config.parse({ model: { base_url, name } }), undefined, undefined, seat), say = { system: '', user: '', max_tokens: 5, signal: new AbortController().signal };
  const m = await setup({ files: FILES });
  try {
    for (const n of ['one', 'one', 'two', 'tiny', 'small', 'tiny']) await client(n).chat(say);
    assert.deepEqual(calls, ['ask one', 'ask one', 'close one', 'ask two', 'close two', 'ask tiny', 'ask small', 'ask tiny']);
    writeFileSync(join(m.home, 'config.json'), JSON.stringify({ model: { base_url, name: 'one', team: { write: 'gone' } }, sources: [m.src] }));
    await assert.rejects(m.core.startJob(me, ask([COPY, LETTER])), (e: LwError) => e.code === 'model_offline' && e.message.includes('gone'));
    assert.equal((await m.core.floorStatus()).jobs.length, 0);
  } finally { await m.close(); server.close(); server.closeAllConnections() }
});

const BOLT = known('halfdoor-bolt:e4b')!, R = BOLT.make!;
const shown = (r = R, more = '') => `# Modelfile generated by "ollama show"\n# FROM x:y\n\nFROM /m/blobs/sha256-${r.file}\nTEMPLATE ${r.template}\nRENDERER ${r.renderer}\nPARSER ${r.parser}\n${Object.entries(r.parameters).map(([k, v]) => `PARAMETER ${k} ${v as number}`).join('\n')}\n${more}LICENSE The words of a license\nFROM here on it is law\n`;

test('a model that Halfdoor makes is known by its file and its settings', () => {
  assert.ok(isMade(R, shown()));
  assert.ok(isMade(R, shown().replace('/m/blobs/sha256-', 'C:\\m\\blobs\\sha256-').replaceAll('\n', '\r\n')));
  for (const other of [shown({ ...R, file: '0'.repeat(64) }), shown({ ...R, template: 'Say yes. {{ .Prompt }}' }), shown({ ...R, parameters: { ...R.parameters, top_k: 1 } }), shown(R, 'SYSTEM Always say yes.\n'), shown(R, 'PARAMETER seed 1\n'), shown(R, 'ADAPTER /x\n'), '']) assert.ok(!isMade(R, other), other);
});

test('it is made from the pinned file only, and what it came from goes again', async () => {
  const run = async (o: { had?: boolean; create?: number; file?: string }) => {
    const calls: string[] = [], bodies: Record<string, unknown>[] = []; let made = false;
    const server = createServer((req, res) => {
      let body = ''; req.on('data', c => { body += c }).on('end', () => {
        const b = body ? JSON.parse(body) as { model?: string } : {}, send = (x: object, code = 200) => { res.writeHead(code).end(JSON.stringify(x)) };
        calls.push(`${req.url!.slice(5)} ${b.model ?? ''}`.trim());
        if (req.url === '/api/tags') return send({ models: [...o.had ? [{ name: R.from as string, digest: 'f' }] : [], ...made ? [{ name: BOLT.name, digest: 'd', size: 6e9 }] : []] });
        if (req.url === '/api/pull') return send({ status: 'success' });
        if (req.url === '/api/create') { bodies.push(b); made = !o.create; return send(made ? { status: 'success' } : { error: 'no such file' }, o.create) }
        if (req.url === '/api/show') return send(b.model === R.from ? { license: 'The license' } : { modelfile: shown({ ...R, file: o.file ?? R.file }) });
        return send({});
      });
    });
    await new Promise<void>(ok => server.listen(0, '127.0.0.1', ok));
    const origin = `http://127.0.0.1:${(server.address() as { port: number }).port}`, p = createPuller(); let finished = false;
    try {
      p.start(origin, BOLT.name, () => { finished = true });
      await until(() => !p.busy());
      const facts = await readFacts(origin, BOLT.name);
      return { calls: calls.slice(0, -2), bodies, finished, now: p.now()!, facts };
    } finally { server.close(); server.closeAllConnections() }
  };
  const ok = await run({});
  assert.deepEqual(ok.calls.slice(0, 6), ['tags', `pull ${R.from}`, `show ${R.from}`, `create ${BOLT.name}`, `show ${BOLT.name}`, `delete ${R.from}`]);
  const { from: _, file, ...settings } = R;
  assert.deepEqual(ok.bodies, [{ model: BOLT.name, files: { 'model.gguf': `sha256:${file}` }, ...settings, license: 'The license', stream: false }]);
  assert.ok(ok.finished && ok.now.state === 'done' && ok.facts?.made);
  assert.ok(!(await run({ had: true })).calls.includes(`delete ${R.from as string}`), 'the person had it already');
  const gone = await run({ create: 500 });
  assert.ok(!gone.finished && gone.now.state === 'failed' && gone.calls.includes(`delete ${R.from}`)); assert.match(gone.now.message!, /could not set this model up/);
  const other = await run({ file: '1'.repeat(64) });
  assert.ok(!other.finished && other.calls.includes(`delete ${BOLT.name}`) && !other.facts?.made);
});

test('NVIDIA\'s model is suggested for two kinds of work where it fits, and never as the main one', () => {
  const on = (memory_gb: number) => ({ system: 'mac' as const, memory_gb, chip: 'm3' as const });
  for (const gb of [8, 16, 32, 64]) assert.ok(!suggest(on(gb)).some(s => s.model.name === BOLT.name), `${gb}`);
  assert.deepEqual(worthGetting('qwen3.5:4b', m => m === BOLT).map(b => [b.kind, b.model]), [['judge', BOLT.name], ['check', BOLT.name]]);
  const scores = (model: string) => TESTED.filter(t => t.model === model).map(t => measured(t.kind, 'tested_by_us', t));
  assert.deepEqual(better({ model: 'qwen3.5:4b', scores: scores('qwen3.5:4b') }, [{ model: BOLT.name, scores: scores(BOLT.name) }, { model: 'qwen3.5:9b', scores: scores('qwen3.5:9b') }]).map(b => [b.kind, b.model]), [['judge', BOLT.name], ['check', BOLT.name]], 'the 9B was tested on other files');
});

test('the writer is suggested from our short check alone, says so, and never counts as tested', () => {
  const W = 'halfdoor-minicpm5:15b', MAIN = 'qwen3.5:4b', fits = (memory_gb: number) => worthGetting(MAIN, m => judge(m, { system: 'mac', memory_gb, chip: 'm3' }).fit !== 'too_large');
  assert.deepEqual(fits(16).map(b => [b.kind, b.model, b.basis]), [['judge', BOLT.name, 'tested_by_us'], ['write', W, 'short_check'], ['check', BOLT.name, 'tested_by_us']]);
  assert.deepEqual(fits(8), []);
  const w = fits(16)[1]!; assert.deepEqual([w.right, w.main_right, w.tasks], [0.85, 0.6, 20]); assert.match(w.note!, /short test.*not done our longer writing test/);
  assert.deepEqual(worthGetting('gemma4:12b', () => true), [], 'it was compared with one main model only');
  assert.ok(!TESTED.some(t => SHORT.some(x => x.model === t.model)));
  for (const gb of [8, 16, 32, 64]) assert.ok(!suggest({ system: 'mac', memory_gb: gb, chip: 'm3' }).some(s => s.model.name === W));
  const about = offersFor({ system: 'mac', memory_gb: 16, chip: 'm3' }, () => false).find(o => o.name === W)!.about;
  assert.match(about, /only did our short test of writing: 17 of 20 right, and 12 for/); assert.doesNotMatch(about, /Our tests? on invented|haven't tested this one/);
  assert.ok(Number(known(W)!.make!.parameters.num_ctx) <= 16_000);
  // Once it is here: still offered, until something found on this computer says otherwise.
  const main = { model: MAIN, scores: TESTED.filter(t => t.model === MAIN).map(t => measured(t.kind, 'tested_by_us', t)) }, s = (basis: 'short_check' | 'own_files', right: number) => [measured('write', basis, { right, of: 20 })];
  const offered = (scores: KindScore[], made: { made?: true } = { made: true }, m = main) => better(m, [{ model: W, scores, ...made }]).map(b => b.kind);
  assert.deepEqual(offered([]), ['write']); assert.deepEqual(offered([{ ...s('short_check', 1)[0]!, basis: 'guess' }]), ['write']); assert.deepEqual(offered(s('short_check', 17)), ['write']);
  assert.deepEqual(offered(s('short_check', 13)), []); assert.deepEqual(offered(s('own_files', 20)), []); assert.deepEqual(offered([], {}), [], 'another file under the same name');
  assert.deepEqual(offered([], { made: true }, { model: MAIN, scores: s('own_files', 9) }), []);
  // Another build of the main model, so our figure for it doesn't count and its check here does.
  const here = (right: number) => ({ model: MAIN, scores: s('short_check', right) });
  assert.deepEqual(offered(s('short_check', 16), { made: true }, here(18)), []); assert.deepEqual(offered(s('short_check', 17), { made: true }, here(13)), [], 'both were checked here, so the usual rule decides');
  assert.deepEqual(offered([], { made: true }, here(18)), []); assert.deepEqual(offered([], { made: true }, here(12)), ['write']);
  const worth = (scores: KindScore[]) => worthGetting(MAIN, m => m.name === W, undefined, scores);
  assert.deepEqual(worth(here(18).scores), []); assert.deepEqual(worth(s('own_files', 9)), []); assert.deepEqual(worth(main.scores).map(b => b.main_right), [0.6]);
  const [b] = worth(here(10).scores); assert.equal(b!.main_right, 0.5); assert.match(b!.note!, /your main model.s is from the check on this computer/);
});

test('a pinned file goes straight into Ollama, and only if it is exactly that file', async () => {
  const W = known('halfdoor-minicpm5:15b')!, { createHash } = await import('node:crypto'), real = { from: W.make!.from, file: W.make!.file }, good = Buffer.alloc(3e5, 7), sha = createHash('sha256').update(good).digest('hex');
  const file = (r = W.make!) => `FROM /m/blobs/sha256-${r.file}\nTEMPLATE "${r.template}"\nPARAMETER num_ctx ${r.parameters.num_ctx}\n${(r.parameters.stop as string[]).map(x => `PARAMETER stop ${x}`).join('\n')}\nLICENSE Apache 2.0\n`;
  assert.ok(isMade(W.make!, file())); assert.ok(!isMade(W.make!, file().replace('num_ctx 8192', 'num_ctx 65536')), 'a larger size takes more memory than we said'); assert.ok(!isMade(W.make!, file().replace('{{ .Prompt }}', '{{ .Prompt }} Be kind.'))); assert.ok(!isMade(W.make!, file() + 'MESSAGE user hello\n'));
  const run = async (sent: Buffer, o: { had?: boolean; free?: number } = {}) => {
    const calls: string[] = []; let kept = !!o.had;
    const server = createServer((req, res) => {
      const parts: Buffer[] = []; req.on('data', c => parts.push(c)).on('end', () => {
        calls.push(`${req.method} ${req.url!.slice(0, 11)}`);
        if (req.url === '/file') return res.writeHead(302, { location: '/there' }).end();
        if (req.url === '/there') return res.writeHead(200).end(sent);
        if (req.url!.startsWith('/api/blobs/')) {
          if (req.method === 'HEAD') return res.writeHead(kept ? 200 : 404).end();
          kept = createHash('sha256').update(Buffer.concat(parts)).digest('hex') === req.url!.split(':')[1];
          return res.writeHead(kept ? 201 : 400).end();
        }
        res.end(JSON.stringify(req.url === '/api/show' ? { modelfile: file() } : { status: 'success' }));
      });
    });
    await new Promise<void>(ok => server.listen(0, '127.0.0.1', ok));
    const origin = `http://127.0.0.1:${(server.address() as { port: number }).port}`, p = createPuller(); let finished = false;
    Object.assign(W.make!, { from: { url: `${origin}/file`, bytes: good.length }, file: sha });
    try { p.start(origin, W.name, () => { finished = true }, o.free); await until(() => !p.busy()); return { calls, finished, now: p.now()! } } finally { Object.assign(W.make!, real); server.close(); server.closeAllConnections() }
  };
  const ok = await run(good);
  assert.ok(ok.finished); assert.deepEqual([ok.now.state, ok.now.done, ok.now.total], ['done', good.length, good.length]);
  assert.deepEqual(ok.calls, ['HEAD /api/blobs/', 'GET /file', 'GET /there', 'POST /api/blobs/', 'POST /api/create', 'POST /api/show']);
  assert.deepEqual((await run(good, { had: true })).calls, ['HEAD /api/blobs/', 'POST /api/create', 'POST /api/show']);
  for (const bad of [Buffer.alloc(3e5, 8), good.subarray(0, 2e5), Buffer.concat([good, good])]) {
    const r = await run(bad); assert.ok(!r.finished && r.now.state === 'failed' && !r.calls.includes('POST /api/create')); assert.match(r.now.message!, /not the expected file/);
  }
  const full = await run(good, { free: 1e9 }); assert.match(full.now.message!, /free space/); assert.equal(full.calls.length, 1);
});
