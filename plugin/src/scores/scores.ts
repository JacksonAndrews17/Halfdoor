/**
 * How likely the local model is to do each kind of work well. Four bases, weakest first: a guess from its size, a short check
 * here, our own tests, and answers the person marked. They measure different things, so they are never added together.
 *
 * Kept in <home>/scores.json as counts for each model. No text, no file name, no folder. Marks from private folders are counted
 * apart, and nothing Claude can call reads them.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import { LwError, WORK_KINDS, WorkKind } from '../contract/index.ts';
import type { KindScore, Mode, Scores } from '../contract/index.ts';
import type { ModelClient } from '../core/api.ts';
import { ensureHome, replaceFile } from '../core/home.ts';
import { listShape } from '../core/schema.ts';
import { askCheck, askStep, COULD_NOT_RUN } from '../work/ask.ts';
import type { ReadyStep } from '../work/ask.ts';
import { Facts, noticesChange, readFacts } from './facts.ts';
import { guess, MARKS_NEEDED, measured, minutesFor } from './rules.ts';
import type { Tally } from './rules.ts';
import { fields, markRows, markText, TASKS } from './tasks.ts';
import type { Task } from './tasks.ts';
import { TESTED } from './tested.ts';
import type { Tested } from './tested.ts';

/** Raise this when the tasks change, or what the model is told for a step (KIND in work/ask.ts). Older checks then count as not done. */
const SET = 9;

const Count = z.strictObject({ right: z.number().int().min(0), of: z.number().int().min(1), when: z.iso.date().optional() }).refine(t => t.right <= t.of);
const PerKind = z.partialRecord(WorkKind, Count);
type PerKind = z.infer<typeof PerKind>;
const Saved = z.strictObject({
  v: z.literal(1),
  /** By name. `was_checked`: the model that had this name before was checked. `leave`: the person stopped a check of this one, so none starts by itself. */
  models: z.record(z.string(), z.strictObject({ facts: Facts, was_checked: z.boolean().optional(), leave: z.boolean().optional() })),
  /** By fingerprint. */
  checks: z.record(z.string(), z.strictObject({ set: z.number(), seconds: z.number().optional(), kinds: PerKind })),
  marks: z.record(z.string(), z.strictObject({ open: PerKind, private: PerKind })),
});
type Saved = z.infer<typeof Saved>;
const EMPTY = (): Saved => ({ v: 1, models: {}, checks: {}, marks: {} });

/** For the person's own page. */
export interface PageScores {
  model: string; scores: KindScore[];
  /** Beside a score: what our test was, and how many answers the person marked while those don't count yet. */
  notes: Partial<Record<WorkKind, { on?: string; marked?: number }>>;
  billions?: number; context?: number;
  /** Replaced under the same name since it was checked. */ changed: boolean;
  /** Could we tell? Missing until the model app has answered. */ notices?: 'yes' | 'partly' | 'no';
  /** Minutes a check is likely to take. Missing when the size is not known. */ minutes?: { from: number; to: number };
  /** Halfdoor made it, and it is still just as it was made. */ made?: true;
  /** Every kind was checked. */ checked: boolean; /** The person marked answers. */ marks: boolean;
  check?: { state: 'running' | 'stopped' | 'failed'; done: number; of: number; kind: WorkKind; /** A job or the chat is using the model. */ waiting: boolean; minutes_left?: number; /** Why it failed. */ why?: string };
}
export interface LocalScores extends Scores {
  mark(m: { model: string; kind: WorkKind; mode: Mode; right: boolean; /** Takes the same mark back. */ undo?: true }): void;
  /** Asks the model app about the model in use. Never throws, and takes three seconds at most. */
  refresh(/** Also these, in the same model app. */ also?: readonly string[]): Promise<void>;
  page(/** Another model than the main one. */ name?: string): PageScores | undefined;
  /** The model that is being checked now. */ readonly checking: string | undefined;
  /** Starts the short check. Only the person does, or Halfdoor by itself for a changed model they had checked before. */
  start(/** Another model than the main one. */ name?: string): void;
  stop(): void;
  /** Drops every mark the person made. */ forget(): void;
  readonly running: boolean;
  close(): void;
}

export interface ScoresOptions {
  home: string; now?: () => Date;
  /** The model in the settings, or nothing when none is chosen. */
  use(/** Another model in the same app. */ name?: string): { model: ModelClient; name: string; origin: string } | undefined;
  /** A job or the chat needs the model now. They go first. */
  needed(): boolean;
  stopped(): boolean;
  /** For tests. */ tasks?: readonly Task[]; tested?: readonly Tested[]; pauseMs?: number;
}

interface Run { name: string; /** Not the main model. */ other: boolean; print: string; abort: AbortController; done: number; of: number; kind: WorkKind; waiting: boolean; /** Spent on tasks, without waiting. */ ms: number; kinds: PerKind; state: 'running' | 'stopped' | 'failed'; why?: string }
const FRESH_MS = 10_000;
/** So many failures in a row mean the model app has a problem, and say nothing about the model. */
const TOO_MANY = 3;
/** Measured with one model only: wiki/status.md. */
const CHECK_TOO_KIND = 'This score can be too high. The one model we compared got 19 of 20 here, but 46 of 72 in our larger test, where it doubted many right answers.';
/** These end the check. The rest count as a wrong answer, as they would spoil a real one. */
const ENDS: ReadonlySet<string> = new Set(['model_offline', 'model_timeout', 'cloud_model_refused', 'needs_confirmation', 'private_mode_unavailable', 'cancelled']);

export function createScores(o: ScoresOptions): LocalScores {
  const { home, now = () => new Date(), tasks = TASKS, tested = TESTED, pauseMs = 500 } = o, path = join(home, 'scores.json');
  const today = () => now().toISOString().slice(0, 10);
  let run: Run | undefined, closed = false, asked: { key: string; at: number; done: Promise<void> } | undefined;

  const saved: Saved = (() => { try { return Saved.parse(JSON.parse(readFileSync(path, 'utf8'))) } catch { return EMPTY() } })();
  function save(): void {
    ensureHome(home);
    const temp = `${path}.${process.pid}.tmp`;
    writeFileSync(temp, JSON.stringify(saved) + '\n', { mode: 0o600 });
    replaceFile(temp, path);
  }
  const own = <T>(r: Record<string, T>, k: string | undefined): T | undefined => k !== undefined && Object.hasOwn(r, k) ? r[k] : undefined;

  /** What is known of a model. What was read at another address may be about a different one. */
  function about(name: string) {
    const m = own(saved.models, name), u = o.use();
    return m && (u?.name !== name || u.origin === m.facts.origin) ? m : undefined;
  }
  /** Marks made before the model app could be asked are kept under the name. */
  const printOf = (name: string) => about(name)?.facts.print ?? `name:${name}`;
  const checkOf = (print: string) => { const c = own(saved.checks, print); return c?.set === SET ? c : undefined };
  const add = (a: Tally | undefined, b: Tally | undefined): Tally | undefined => !a ? b : !b ? a : { right: a.right + b.right, of: a.of + b.of, when: [a.when ?? '', b.when ?? ''].sort()[1]! };

  /** What a doubt is worth comes from our own full test alone. The short check has too few right answers in it to say. */
  const score = (name: string, kind: WorkKind, person: boolean): KindScore => {
    const d = kind === 'check' ? testOf(name, kind)?.doubted_right : undefined;
    return { ...scoreOf(name, kind, person), ...(d && { doubted_right: d }) };
  };
  function scoreOf(name: string, kind: WorkKind, person: boolean): KindScore {
    const m = about(name), print = printOf(name), marks = own(saved.marks, print);
    const mine = person ? add(marks?.open[kind], marks?.private[kind]) : marks?.open[kind];
    if (mine && mine.of >= MARKS_NEEDED) return measured(kind, 'own_files', mine);
    const t = testOf(name, kind);
    if (t) return measured(kind, 'tested_by_us', t);
    // Claude gets a check once it has ended. Its pace would show when the model is busy with something else.
    const c = (person && run?.print === print ? run.kinds[kind] : undefined) ?? checkOf(print)?.kinds[kind];
    return c ? measured(kind, 'short_check', { ...c, ...(kind === 'check' && { note: CHECK_TOO_KIND }) }) : guess(kind, m?.facts.billions);
  }
  const testOf = (name: string, kind: WorkKind) => {
    const f = about(name)?.facts;
    return f?.app === 'ollama' ? tested.find(t => t.model === name.replace(/:latest$/, '') && t.kind === kind && f.print.startsWith(`ollama:${t.digest ?? ''}`) && (!t.made || f.made === true)) : undefined;
  };

  async function look(u: { name: string; origin: string }, main = true): Promise<void> {
    const f = await readFacts(u.origin, u.name);
    if (!f || closed) return;
    const before = own(saved.models, u.name);
    if (JSON.stringify(before?.facts) !== JSON.stringify(f)) {
      const replaced = before && before.facts.print !== f.print && before.facts.origin === f.origin;
      const was_checked = !checkOf(f.print) && (replaced ? !!before.was_checked || !!checkOf(before.facts.print) : before?.facts.print === f.print && !!before.was_checked);
      Object.defineProperty(saved.models, u.name, { value: { facts: f, ...(was_checked && { was_checked }), ...(!replaced && before?.leave && { leave: true }) }, enumerable: true, configurable: true, writable: true });
      const early = own(saved.marks, `name:${u.name}`);
      if (early && !own(saved.marks, f.print)) { saved.marks[f.print] = early; delete saved.marks[`name:${u.name}`] }
      save();
    }
    const m = own(saved.models, u.name)!;
    // The person agreed to this when they ran the first one.
    if (main && m.was_checked && !m.leave && run?.state !== 'running' && !o.stopped()) { try { start() } catch { /* they can still press the button */ } }
  }

  /** Waits while real work needs the model. */
  async function turn(r: Run): Promise<void> {
    while (o.needed() && !r.abort.signal.aborted) { r.waiting = true; await new Promise(ok => { setTimeout(ok, pauseMs) }) }
    r.waiting = false;
    if (r.abort.signal.aborted || o.stopped()) throw new LwError('cancelled', 'The check was stopped.');
    if (r.other ? !o.use(r.name) : o.use()?.name !== r.name) throw new LwError('cancelled', 'Another model was chosen.');
  }

  async function one(t: Task, model: ModelClient, context: number, signal: AbortSignal): Promise<boolean> {
    // A real step, with the same wording and limits, and without the person's own wishes.
    const step = { kind: t.kind, asked: t.ask, uses: ['file'] } as unknown as ReadyStep, a = { model, context, signal, wishes: '' };
    try {
      if (t.kind === 'check') {
        const found = await askCheck(step, a, { text: t.text, earlier: [t.claim] }, false);
        if (found.some(f => f.why === COULD_NOT_RUN)) throw new LwError('model_error', COULD_NOT_RUN);
        return found.every(f => f.code === 'check_failed') && !found.length === t.right;
      }
      if (t.kind === 'write') { const { out } = await askStep(step, a, { text: t.text, earlier: [] }); return 'texts' in out && markText(t, out.texts.join('\n')) }
      const { out } = await askStep({ ...step, shape: listShape(fields(t)) }, a, { text: t.text, earlier: [] });
      return 'rows' in out && markRows(t, out.rows);
    } catch (e) {
      // An answer nobody could use is a wrong one. It says nothing about the model app.
      if (e instanceof LwError && (e.code === 'bad_format' || e.code === 'too_large')) return false;
      throw e;
    }
  }

  async function go(r: Run, model: ModelClient): Promise<void> {
    try {
      await turn(r);
      const { context_tokens } = await model.probe();
      let failed = 0;
      for (const kind of WORK_KINDS) {
        const mine = tasks.filter(t => t.kind === kind);
        let right = 0;
        r.kind = kind;
        for (const t of mine) {
          await turn(r);
          const began = performance.now();
          try { if (await one(t, model, context_tokens, r.abort.signal)) right++; failed = 0 } catch (e) {
            if (r.abort.signal.aborted || !(e instanceof LwError) || ENDS.has(e.code) || ++failed >= TOO_MANY) throw e;
          }
          r.ms += performance.now() - began; r.done++;
        }
        // Only a kind that was finished counts.
        if (mine.length) r.kinds[kind] = { right, of: mine.length, when: today() };
      }
      keep(r);
      run = undefined;
    } catch (e) {
      if (!(e instanceof LwError)) console.error('the short check failed:', (e as Error).name);
      end(r, r.abort.signal.aborted || (e instanceof LwError && e.code === 'cancelled') ? 'stopped' : 'failed', r.other && e instanceof LwError && e.code === 'needs_confirmation' ? 'Ollama would save a readable copy of what this model reads, and Halfdoor could not prevent that, so it was not asked. If you give it a kind of work, Halfdoor asks you first what to do.' : e instanceof LwError ? e.message : 'Something went wrong inside Halfdoor.');
    }
  }
  function keep(r: Run): void {
    if (!Object.keys(r.kinds).length) return;
    const all = r.done === r.of, old = checkOf(r.print), m = own(saved.models, r.name);
    saved.checks[r.print] = { set: SET, ...(all ? { seconds: Math.round(r.ms / 1000) } : old?.seconds !== undefined && { seconds: old.seconds }), kinds: { ...old?.kinds, ...r.kinds } };
    if (all && m?.facts.print === r.print) { delete m.was_checked; delete m.leave }
    save();
  }
  function end(r: Run, state: 'stopped' | 'failed', why?: string): void {
    if (r.state !== 'running') return;
    r.state = state; r.waiting = false;
    if (state === 'failed' && why) r.why = why;
    r.abort.abort();
    const m = own(saved.models, r.name);
    if (m && !closed) m.leave = true;
    keep(r);
    if (!Object.keys(r.kinds).length && m) save();
  }

  function start(name?: string): void {
    const main = o.use(), u = name === undefined ? main : o.use(name);
    if (!u) throw new LwError('model_offline', 'No model is chosen yet. Choose one first.');
    if (o.stopped()) throw new LwError('floor_stopped', 'Everything is stopped. Press Start again first.');
    if (run?.state === 'running') throw new LwError('bad_input', 'The check is already running.');
    const m = about(u.name);
    if (!m) throw new LwError('model_offline', 'The model app is not answering, or it doesn\u2019t have this model. Open it, then try again.');
    const r: Run = run = { name: u.name, other: u.name !== main?.name, print: m.facts.print, abort: new AbortController(), done: 0, of: tasks.length, kind: 'copy', waiting: false, ms: 0, kinds: {}, state: 'running' };
    void go(r, u.model);
  }

  return {
    get running() { return run?.state === 'running' },
    get checking() { return run?.state === 'running' ? run.name : undefined },
    forPerson: name => WORK_KINDS.map(k => score(name, k, true)),
    forClaude: name => WORK_KINDS.map(k => score(name, k, false)),
    mark({ model, kind, mode, right, undo }) {
      const print = printOf(model), m = saved.marks[print] ??= { open: {}, private: {} }, t = m[mode][kind];
      if (undo) {
        if (!t || (right ? t.right : t.of - t.right) < 1) return;
        if (t.of === 1) delete m[mode][kind]; else m[mode][kind] = { ...t, right: t.right - Number(right), of: t.of - 1 };
      } else m[mode][kind] = { right: (t?.right ?? 0) + Number(right), of: (t?.of ?? 0) + 1, when: today() };
      save();
    },
    async refresh(also = []) {
      const u = o.use();
      if (!u || closed) return;
      for (const name of also) { const x = name !== u.name && !closed && o.use(name); if (x) await look(x, false).catch(() => { console.error('the model\u2019s facts could not be kept') }) }
      const key = `${u.origin} ${u.name}`;
      if (asked?.key !== key || Date.now() - asked.at > FRESH_MS) asked = { key, at: Date.now(), done: look(u).catch(() => { console.error('the model\u2019s facts could not be kept') }) };
      await asked.done;
    },
    page(wanted) {
      const u = o.use(wanted);
      if (!u) return undefined;
      const { name } = u, m = about(name), print = printOf(name), c = checkOf(print), marks = own(saved.marks, print), r = run?.name === name ? run : undefined;
      const notes: PageScores['notes'] = {}, scores = this.forPerson(name);
      for (const s of scores) {
        const n = add(marks?.open[s.kind], marks?.private[s.kind])?.of, on = s.basis === 'tested_by_us' ? testOf(name, s.kind)!.on : undefined;
        if (on || (n && s.basis !== 'own_files')) notes[s.kind] = { ...(on && { on }), ...(n && s.basis !== 'own_files' && { marked: n }) };
      }
      const last = c?.seconds !== undefined && Math.max(1, Math.round(c.seconds / 60));
      const minutes = last ? { from: last, to: last } : m?.facts.bytes ? minutesFor(m.facts.bytes, tasks.length) : undefined;
      return {
        model: name, scores, notes, ...(m?.facts.made && { made: true as const }), ...(m?.facts.billions && { billions: m.facts.billions }), ...(m?.facts.context && { context: m.facts.context }),
        changed: !!m?.was_checked, ...(m && { notices: noticesChange(m.facts) }), ...(minutes && { minutes }),
        checked: !!c && WORK_KINDS.every(k => c.kinds[k]), marks: !!marks && [marks.open, marks.private].some(x => Object.keys(x).length > 0),
        ...(r && { check: { state: r.state, done: r.done, of: r.of, kind: r.kind, waiting: r.waiting, ...(r.state === 'running' && r.done >= 5 && { minutes_left: Math.max(1, Math.ceil(r.ms / r.done * (r.of - r.done) / 60_000)) }), ...(r.why && { why: r.why }) } }),
      };
    },
    start,
    stop() { if (run) end(run, 'stopped') },
    forget() { saved.marks = {}; save() },
    close() { closed = true; if (run) end(run, 'stopped') },
  };
}
