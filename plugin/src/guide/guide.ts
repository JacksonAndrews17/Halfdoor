/**
 * The setup page, at /setup on the same local server as the approval page. It has its own one-time
 * link and its own token. It can add folders as private, and protection. It can never approve, open or loosen anything.
 */
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { readFileSync, statfsSync, writeFileSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { homedir, totalmem } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import { LwError } from '../contract/index.ts';
import type { KindScore, WorkKind } from '../contract/index.ts';
import type { LocalCore } from '../core/api.ts';
import { loadConfig } from '../core/config.ts';
import { createModelClient } from '../core/model.ts';
import { openInBrowser } from '../private/browser.ts';
import { appShell, browserOnly, openOr } from '../private/window.ts';
import { modelPlace } from '../private/other-computer.ts';
import { otherRoutes } from '../private/routes.ts';
import type { PageModels } from '../private/types.ts';
import { addPractice, chooseModel, chooseTeam, findModels, removeFolder, UNCHOSEN } from '../setup.ts';
import type { Found } from '../setup.ts';
import { thisComputer } from './apps.ts';
import type { System } from './apps.ts';
import { applyBlock, planBlock } from './block.ts';
import type { BlockOptions, BlockPlan } from './block.ts';
import { createChat } from './chat.ts';
import type { Chat, HalfdoorApp, PrivacyCheck } from './chat.ts';
import { known } from './catalog.ts';
import type { Computer } from './fit.ts';
import { judge } from './fit.ts';
import { worthGetting } from '../scores/team.ts';
import type { Better } from '../scores/team.ts';
import { readHardware } from './hardware.ts';
import type { Parts } from './hardware.ts';
import { createPuller, removeModel } from './models.ts';
import { HIDING_TESTED, offersFor } from './offers.ts';
import type { Offer } from './offers.ts';
import { downloadSpecialist, specialistFiles } from '../private/specialist-files.ts';
import type { Download } from './models.ts';
import { PRACTICE_ID, PRACTICE_JOB, practicePath, removeLetters, writeLetters } from './practice.ts';

const PAGE = fileURLToPath(new URL('../../pages/setup.html', import.meta.url));
const CODE_MS = 60_000, REOPEN_MS = 3_000, SEEN_MS = 10_000, MAX_BODY = 100_000;
const GB = 1024 ** 3;

export interface GuideState {
  platform: 'mac' | 'windows' | 'other'; stopped: boolean;
  memory_gb: number; free_gb?: number;
  apps: Found[];
  /** Halfdoor's whole list, the two to four that suit this computer first. */
  offers: Offer[]; /** Memory of a separate graphics card, in GB. */ card_gb?: number;
  download?: Download;
  /** `ready` is false when the chosen model is not in any app that is open now. */
  model?: { name: string; app?: string; ready: boolean };
  practice: {
    path: string; added: boolean; done: boolean;
    /** A practice under way, whoever started it. */
    now?: 'running' | 'waiting';
    job?: { files: number; running: boolean; waiting: number; sent: number; held: number; failed: number; seconds?: number; ended: boolean };
  };
  folders: { source: string; path: string; private: boolean; warnings: string[] }[];
  block: BlockPlan;
}

export interface GuideOptions extends BlockOptions {
  home: string; core: LocalCore; port: () => number;
  /** The approval page, at a given place. */
  openApproval: (show?: string) => void; openFloor: () => void;
  openBrowser?: (url: string) => void; now?: () => number;
  apps?: readonly (readonly [string, string])[]; memoryGb?: number;
  /** For tests. A test that sets the memory gets no other parts unless it gives them. */ hardware?: () => Promise<Parts>;
  system?: System; openSite?: (url: string) => void; pollMs?: number;
  halfdoorApp?: () => HalfdoorApp | undefined;
  /** For tests: a stand-in for the download of the small private-detail model. */
  privacyCheck?: PrivacyCheck;
}
export interface GuideModels { state(): Promise<PageModels>; choose(app: string, name: string): Promise<void>; download(name: string, /** For these kinds of steps only, and the main model stays. */ kinds?: readonly WorkKind[]): Promise<void>; /** Gives kinds of steps to a model that is here, or back to the main one. */ team(kinds: readonly WorkKind[], name?: string): Promise<void>; /** Whether our tests found one on our list clearly better at something, and it fits here. */ worth(main: string, scores: readonly KindScore[]): Better[]; cancel(): void; /** Deletes one of the models Halfdoor offers from Ollama. */ remove(name: string): Promise<void> }
export interface Guide { handle(req: IncomingMessage, res: ServerResponse): boolean; open(): void; /** Keeps Claude Code out of private folders, for the app's Settings screen. */ guard: { plan(): BlockPlan; add(sandbox: boolean): void }; /** The models on this computer, for the app's Settings screen. */ models: GuideModels; /** Setup from the chat. */ chat: Chat; /** A page is up or a download is running, so the helper must not stop. */ busy(): boolean; close(): void }

const Body = {
  session: z.strictObject({ code: z.string().max(200) }),
  model: z.strictObject({ app: z.string().max(40), name: z.string().min(1).max(200) }),
  download: z.strictObject({ name: z.string().max(200) }),
  'folder-add': z.strictObject({ paths: z.array(z.string().min(1).max(4096)).min(1).max(200), confirm: z.boolean().default(false) }),
  block: z.strictObject({ sandbox: z.boolean() }),
  open: z.strictObject({ page: z.enum(['waiting', 'folders', 'dashboard']) }),
};
const secret = () => randomBytes(32).toString('base64url');
const same = (a: string, b: string) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && timingSafeEqual(x, y) };
const has = (f: Found, name: string) => f.models.find(m => m === name || m === `${name}:latest`);

export function createGuide(o: GuideOptions): Guide {
  const { home, core, now = Date.now } = o;
  const shell = o.openBrowser ? browserOnly(o.openBrowser) : appShell;
  let signedIn = () => { /* nothing was opened yet */ };
  const userHome = o.userHome ?? homedir(), practiceDir = practicePath(userHome), donePath = join(home, 'setup.json');
  const memory = o.memoryGb ?? totalmem() / GB, pull = createPuller();
  let parts: Promise<Parts> | undefined;
  /** Looked up once. A computer's parts don't change while it runs. */
  const hardware = (): Promise<Parts> => parts ??= (o.hardware ?? (o.memoryGb === undefined ? () => readHardware(o.platform) : async () => ({})))().catch(() => ({}));
  const space = () => { try { const d = statfsSync(userHome); return d.bavail * d.bsize } catch { return undefined } };
  const html = readFileSync(PAGE, 'utf8');
  let code: { value: string; until: number } | undefined, token: string | undefined, seen = 0, opened = 0;
  let job: { id: string; began: number; seconds?: number } | undefined;
  let found: { at: number; list: Promise<Found[]> } | undefined;

  const open = () => {
    signedIn();
    signedIn = openOr(shell, () => {
      code = { value: secret(), until: now() + CODE_MS };
      opened = now();
      return `http://127.0.0.1:${o.port()}/setup#${code.value}`;
    });
  };
  /** The model apps are asked at most every two seconds, however often the page asks. */
  const apps = (fresh = false) => {
    if (fresh || !found || now() - found.at > 2000) found = { at: now(), list: findModels(o.apps) };
    return found.list;
  };
  const practised = () => { try { return JSON.parse(readFileSync(donePath, 'utf8')).practised === true } catch { return false } };

  async function choose(app: string, name: string): Promise<void> {
    const f = (await apps(true)).find(x => x.app === app), exact = f && has(f, name);
    if (!f || !exact) throw new LwError('model_offline', `${app} doesn't have that model right now. Open the app and try again.`);
    const model = { ...loadConfig(home).model, base_url: f.base_url, name: exact };
    // Refuses a model that would run on someone else's computer.
    await createModelClient({ ...loadConfig(home), model }).probe();
    chooseModel(home, f.base_url, exact);
    await core.floorStatus(); // Reads the settings again.
  }

  let here: Computer | undefined;
  async function team(kinds: readonly WorkKind[], name?: string): Promise<void> {
    const config = loadConfig(home);
    if (name !== undefined) {
      if (modelPlace(home, config) !== 'here') throw new LwError('bad_input', 'Several models only work on this computer, and another one is doing the reading now.');
      const f = (await apps(true)).find(x => x.base_url === config.model.base_url), exact = f && has(f, name);
      if (!exact) throw new LwError('model_offline', 'That model is not in the app your main model is in. Open the app and try again.');
      await createModelClient({ ...config, model: { ...config.model, name: exact } }).probe();
      name = exact;
    }
    chooseTeam(home, kinds, name);
    await core.floorStatus(); // Reads the settings again.
  }

  async function practice(): Promise<GuideState['practice']> {
    const added = loadConfig(home).sources.some(s => s.id === PRACTICE_ID);
    const base: GuideState['practice'] = { path: practiceDir, added, done: practised() };
    const jobs = (await core.floorStatus()).jobs, j = job && jobs.find(x => x.job_id === job!.id);
    const finished = () => { if (!base.done) { writeFileSync(donePath, JSON.stringify({ practised: true }) + '\n', { mode: 0o600 }); base.done = true } };
    // A practice that Claude started from the chat counts too.
    if (jobs.some(x => x.source === PRACTICE_ID && x.status === 'done')) finished();
    const live = jobs.find(x => x.source === PRACTICE_ID && !['done', 'failed', 'cancelled'].includes(x.status));
    if (live) base.now = live.progress.waiting_approval ? 'waiting' : 'running';
    if (!job || !j) return base;
    const p = j.progress, running = p.queued + p.running > 0 && !['done', 'failed', 'cancelled'].includes(j.status);
    const ended = ['done', 'failed', 'cancelled'].includes(j.status);
    if (!running) job.seconds ??= Math.max(1, Math.round((now() - job.began) / 1000));
    return { ...base, job: {
      files: p.units, running, ended, waiting: p.waiting_approval, held: p.withheld, failed: p.failed,
      sent: p.done - p.waiting_approval - p.withheld, ...(job.seconds !== undefined && { seconds: job.seconds }),
    } };
  }

  const roots = () => loadConfig(home).sources.filter(s => !s.mail && s.mode === 'private' && s.id !== PRACTICE_ID).map(s => s.path);

  async function state(): Promise<GuideState> {
    const list = await apps(), { model } = loadConfig(home), platform = o.platform ?? process.platform;
    // Whether another computer answers is for the job to say. Setup must not offer to swap the model for that.
    const app = modelPlace(home, { model }) === 'agreed' ? { app: 'your other computer' } : list.find(f => f.base_url === model.base_url && has(f, model.name));
    const bytes = space(), free = bytes === undefined ? undefined : bytes / GB, download = pull.now(), system = platform === 'darwin' ? 'mac' : platform === 'win32' ? 'windows' : 'other', made: Parts = await hardware();
    const computer: Computer = { system, memory_gb: memory, ...made, ...(free !== undefined && { free_gb: free }) };
    here = computer;
    return {
      platform: system, stopped: core.desk.stopped,
      memory_gb: Math.round(memory), ...(free !== undefined && { free_gb: Math.floor(free) }), apps: list,
      offers: offersFor(computer, name => list.some(f => f.app === 'Ollama' && has(f, name))), ...(made.card_gb && { card_gb: made.card_gb }),
      ...(download && { download }),
      ...(model.name !== UNCHOSEN && { model: { name: model.name, ...(app && { app: app.app }), ready: !!app } }),
      practice: await practice(),
      folders: core.levels.folders().filter(f => f.source !== PRACTICE_ID && !f.path.startsWith('mail:')).map(f => ({
        source: f.source, path: f.path, private: f.mode === 'private', warnings: f.mode === 'private' ? otherRoutes(f.path, o) : [],
      })),
      block: planBlock(roots(), o),
    };
  }

  async function download(wanted: string, kinds?: readonly WorkKind[]): Promise<void> {
    const ollama = (await apps(true)).find(f => f.app === 'Ollama');
    if (!ollama) throw new LwError('model_offline', 'Ollama is not open. Open it, then try again.');
    if (kinds && ollama.base_url !== loadConfig(home).model.base_url) throw new LwError('bad_input', 'Your main model is in another app. Download this one there, then choose it here.');
    pull.start(new URL(ollama.base_url).origin, wanted, () => (kinds ? team(kinds, wanted) : choose('Ollama', wanted)).catch(() => { /* it is still offered */ }), space());
  }
  let getting: { abort: AbortController; done: Promise<void> } | undefined, checkFailed = false;
  const privacyCheck: PrivacyCheck = o.privacyCheck ?? {
    state: () => specialistFiles(home) ? 'ready' : getting ? 'downloading' : checkFailed ? 'failed' : 'missing',
    start() {
      if (getting || specialistFiles(home)) return;
      const abort = new AbortController();
      checkFailed = false;
      getting = { abort, done: downloadSpecialist(home, { signal: abort.signal }).catch(() => { checkFailed = true }).finally(() => { getting = undefined }) };
    },
    finished: () => getting?.done ?? Promise.resolve(),
    close: () => getting?.abort.abort(),
  };
  const preparePractice = () => { writeLetters(practiceDir); addPractice(home, PRACTICE_ID, practiceDir) };

  const chat = createChat({
    system: o.system ?? thisComputer(o.platform, userHome), state, apps, choose, download, cancelDownload: pull.cancel, preparePractice, privacyCheck,
    async tidyPractice() {
      const busy = (await core.floorStatus()).jobs.some(j => j.source === PRACTICE_ID && !['done', 'failed', 'cancelled'].includes(j.status));
      if (busy || !loadConfig(home).sources.some(s => s.id === PRACTICE_ID)) return;
      job = undefined;
      removeFolder(home, PRACTICE_ID);
      removeLetters(practiceDir);
    },
    addFolders: paths => core.folders.add(paths), openModels: () => o.openApproval('tab:model'), openSite: o.openSite ?? openInBrowser, now, ...(o.halfdoorApp && { halfdoorApp: o.halfdoorApp }), ...(o.pollMs && { pollMs: o.pollMs }),
  });

  async function act(name: string, read: <T>(s: z.ZodType<T>) => T): Promise<boolean> {
    switch (name) {
      case 'model': { const b = read(Body.model); await choose(b.app, b.name); break }
      case 'download': {
        await download(read(Body.download).name);
        break;
      }
      case 'cancel-download': pull.cancel(); break;
      case 'practice': {
        if (job && (await practice()).job?.ended === false) throw new LwError('bad_input', 'The practice is already running.');
        preparePractice();
        const began = now(), started = await core.startJob({ app: 'setup page', person: true }, PRACTICE_JOB);
        job = { id: started.job_id, began };
        break;
      }
      case 'remove-practice': {
        if (job && (await practice()).job?.ended === false) core.cancelForPerson(job.id);
        job = undefined;
        removeFolder(home, PRACTICE_ID);
        removeLetters(practiceDir);
        break;
      }
      case 'folder-add': { const b = read(Body['folder-add']); core.folders.add(b.paths, { confirm: b.confirm }); break }
      case 'block': applyBlock(roots(), read(Body.block).sandbox, o); break;
      case 'open': { const { page } = read(Body.open); if (page === 'dashboard') o.openFloor(); else o.openApproval(`tab:${page}`); break }
      default: return false;
    }
    return true;
  }

  const send = (res: ServerResponse, status: number, body: object) => { res.writeHead(status, { 'content-type': 'application/json; charset=utf-8' }); res.end(JSON.stringify(body)) };
  const refuse = (res: ServerResponse, status: number, message: string) => send(res, status, { error: { code: 'bad_input', message } });

  async function body(req: IncomingMessage): Promise<unknown> {
    const parts: Buffer[] = [];
    let size = 0;
    for await (const c of req as AsyncIterable<Buffer>) { size += c.length; if (size > MAX_BODY) throw new LwError('too_large', 'That is too much text.'); parts.push(c) }
    try { return JSON.parse(Buffer.concat(parts).toString('utf8')) } catch { throw new LwError('bad_input', 'The request could not be read.') }
  }

  async function answer(req: IncomingMessage, res: ServerResponse, path: string): Promise<void> {
    const self = `127.0.0.1:${o.port()}`, post = req.method === 'POST', nonce = randomBytes(16).toString('base64');
    for (const [k, v] of Object.entries({
      'content-security-policy': `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'; connect-src 'self'; img-src data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`,
      'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'x-frame-options': 'DENY',
      'cross-origin-resource-policy': 'same-origin', 'cross-origin-opener-policy': 'same-origin',
    })) res.setHeader(k, v);
    // The same checks as the approval page: this exact address, and no other website.
    if (req.headers.host !== self) return refuse(res, 403, 'This address is not allowed.');
    if (req.headers.origin !== undefined ? req.headers.origin !== `http://${self}` : post) return refuse(res, 403, 'Another website cannot use this page.');
    if (!post && req.method !== 'GET') return refuse(res, 404, 'There is nothing here.');
    if (path === '/setup') {
      if (post) return refuse(res, 404, 'There is nothing here.');
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      return void res.end(html.replaceAll('__NONCE__', nonce));
    }
    if (post && !/^application\/json\b/.test(req.headers['content-type'] ?? '')) return refuse(res, 415, 'The request could not be read.');
    const name = path.slice('/setup/api/'.length);
    if (post && name === 'session') {
      const given = Body.session.safeParse(await body(req)), c = code;
      if (!given.success || !c || now() > c.until || !same(given.data.code, c.value)) return refuse(res, 403, 'This link was already used or is too old.');
      code = undefined; token = secret(); seen = now(); signedIn();
      return send(res, 200, { token });
    }
    if (post && name === 'reopen') {
      if (now() - opened < REOPEN_MS) return refuse(res, 429, 'A page was just opened. Look for the Halfdoor window.');
      open();
      return send(res, 200, { ok: true });
    }
    const given = req.headers['x-lw-token'];
    if (!token || typeof given !== 'string' || !same(given, token)) return refuse(res, 401, 'This page is not signed in.');
    seen = now();
    if (!post) {
      if (name === 'state') return send(res, 200, await state());
      // The same picker as the approval page. Names of folders only, never files.
      if (name === 'places') return send(res, 200, { places: await core.folders.places() });
      if (name === 'browse') return send(res, 200, await core.folders.browse(new URL(req.url!, `http://${self}`).searchParams.get('path') || undefined));
      return refuse(res, 404, 'There is nothing here.');
    }
    const raw = await body(req);
    const known = await act(name, s => { const p = s.safeParse(raw); if (!p.success) throw new LwError('bad_input', 'The request could not be read.'); return p.data });
    return known ? send(res, 200, { ok: true }) : refuse(res, 404, 'There is nothing here.');
  }

  return {
    open, chat,
    models: {
      async state() { const s = await state(); return { memory_gb: s.memory_gb, ...(s.card_gb && { card_gb: s.card_gb }), apps: s.apps.map(({ app, models }) => ({ app, models })), offers: s.offers, hiding_tested: [...HIDING_TESTED], ...(s.model && { chosen: s.model }), ...(s.download && { download: s.download }) } },
      choose, download, team, worth: (main, scores) => { const c = here; return c && modelPlace(home, loadConfig(home)) === 'here' ? worthGetting(main, m => { const j = judge(m, c); return j.fit !== 'too_large' && j.room }, undefined, scores) : [] }, cancel: () => pull.cancel(),
      async remove(name) {
        const ollama = (await apps(true)).find(a => a.app === 'Ollama'), exact = ollama && known(name) && has(ollama, name);
        if (!exact) throw new LwError('model_offline', 'That model could not be found in Ollama.');
        await removeModel(new URL(ollama.base_url).origin, exact);
      },
    },
    guard: { plan: () => planBlock(roots(), o), add: sandbox => applyBlock(roots(), sandbox, o) },
    busy: () => pull.busy() || privacyCheck.state() === 'downloading' || chat.busy() || now() - seen < SEEN_MS * 6,
    close() { pull.cancel(); privacyCheck.close(); chat.close(); signedIn(); token = code = undefined },
    handle(req, res) {
      const path = (req.url ?? '').split('?')[0]!;
      if (path !== '/setup' && !path.startsWith('/setup/api/')) return false;
      answer(req, res, path).catch((e: unknown) => {
        if (res.headersSent) return void res.destroy();
        if (e instanceof LwError) return send(res, 400, { error: { code: e.code, message: e.message } });
        console.error('setup page failed:', (e as Error).name);
        send(res, 500, { error: { code: 'internal', message: 'Something went wrong. Nothing was changed.' } });
      });
      return true;
    },
  };
}
