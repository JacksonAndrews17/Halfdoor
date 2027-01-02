/**
 * When a second model is worth it for one kind of step. Only figures decide, never a guess from a model's size: both models
 * must have been measured in the same way, and the second has to be clearly ahead. The person may pick any model all the same.
 */
import { MODELS } from '../guide/catalog.ts';
import type { Model } from '../guide/catalog.ts';
import { WORK_KINDS } from '../contract/index.ts';
import type { KindScore, WorkKind } from '../contract/index.ts';
import { SHORT, TESTED } from './tested.ts';
import type { Tested } from './tested.ts';

/** `right` and `main_right` are shares. `files`: what both were tried on, where we tested them. */
export interface Better { kind: WorkKind; model: string; right: number; main_right: number; tasks: number; basis: KindScore['basis']; files?: string; note?: string }
/** So much better, as a share, or it isn't worth a second model. In our own test both did the same files. */
const LEAD = { tested_by_us: 0.1, short_check: 0.15, own_files: 0.15 } as const;
/** And so many standard errors apart, where each rests on a few answers only. */
const APART = 2;
const error = (s: KindScore) => (s.high - s.low) / (2 * 1.96);

export function isBetter(main: KindScore, other: KindScore): boolean {
  if (main.basis === 'guess' || main.basis !== other.basis) return false;
  // The short check is too kind about checking claims: wiki/status.md.
  if (main.kind === 'check' && main.basis === 'short_check') return false;
  const lead = other.right - main.right;
  return lead >= LEAD[main.basis] && (main.basis === 'tested_by_us' || lead >= APART * Math.hypot(error(main), error(other)));
}

/** One of the few pairs we suggest from our short check alone. `mine` and `theirs`: what is known here, which goes before our own figures. */
function early(kind: WorkKind, main: string, mine: KindScore | undefined, can: (model: string) => boolean, theirs?: (model: string) => KindScore | undefined): Better[] {
  const own = mine?.basis === 'short_check';
  return mine?.basis === 'own_files' ? [] : SHORT.filter(s => s.kind === kind && s.main === bare(main) && can(s.model)).flatMap(s => {
    const right = s.right / s.of, main_right = own ? mine.right : s.main_right / s.of, here = theirs?.(s.model);
    // Both were checked here: then the usual rule has decided.
    if (here?.basis === 'own_files' || (here?.basis === 'short_check' && (own || here.right - main_right < LEAD.short_check)) || right - main_right < LEAD.short_check) return [];
    return [{ kind, model: s.model, right, main_right, tasks: s.of, basis: 'short_check' as const, note: own ? s.note_here : s.note }];
  });
}
const bare = (name: string) => name.replace(/:latest$/, '');

/** The best one for each kind of step, among the models that are here. `made`: as Halfdoor made it, so what we measured is about it. */
export function better(main: { model: string; scores: KindScore[] }, others: { model: string; scores: KindScore[]; made?: true }[], tested: readonly Tested[] = TESTED): Better[] {
  const on = (model: string, kind: WorkKind) => tested.find(t => t.model === model.replace(/:latest$/, '') && t.kind === kind)?.on;
  return WORK_KINDS.flatMap(kind => {
    const mine = main.scores.find(s => s.kind === kind);
    const best = mine && others.flatMap(o => { const s = o.scores.find(x => x.kind === kind); return s && isBetter(mine, s) && (s.basis !== 'tested_by_us' || on(o.model, kind) === on(main.model, kind)) ? [{ model: o.model, s }] : [] }).sort((a, b) => b.s.right - a.s.right)[0];
    return best ? [{ kind, model: best.model, right: best.s.right, main_right: mine!.right, tasks: best.s.tasks, basis: best.s.basis, ...(best.s.note && { note: best.s.note }) }] : early(kind, main.model, mine, m => others.some(o => bare(o.model) === m && o.made), m => others.find(o => bare(o.model) === m)?.scores.find(s => s.kind === kind));
  });
}

/** The same from our own tests, for models on our list that are not here yet. The same test only: figures from two different ones can't be compared. `scores`: what is known about the main model here. */
export function worthGetting(main: string, can: (m: Model) => boolean, tested: readonly Tested[] = TESTED, scores: readonly KindScore[] = []): Better[] {
  const name = main.replace(/:latest$/, ''), share = (t: Tested) => t.share ?? t.right / t.of;
  return WORK_KINDS.flatMap(kind => {
    const mine = tested.find(t => t.model === name && t.kind === kind);
    const best = mine && tested.filter(t => t.kind === kind && t.on === mine.on && t.model !== name && share(t) - share(mine) >= LEAD.tested_by_us && MODELS.some(m => m.name === t.model && can(m))).sort((a, b) => share(b) - share(a))[0];
    return best ? [{ kind, model: best.model, right: share(best), main_right: share(mine), tasks: best.of, basis: 'tested_by_us' as const, files: mine!.on, ...(best.note && { note: best.note }) }] : early(kind, main, scores.find(s => s.kind === kind), n => MODELS.some(m => m.name === n && can(m)));
  });
}
