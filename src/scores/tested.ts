/**
 * What we measured before release, on invented files. Add a line only for a run that is written up in the wiki, with its wrong
 * answers counted. Exact names in Ollama only: the same model in another app can be packed differently.
 *
 * One line for each model and kind, so a newer run takes the place of the older one. Count in the unit of our pass marks, such as
 * fields for copying and texts without a fault for writing.
 */
import type { WorkKind } from '../contract/index.ts';

export interface Tested { model: string; kind: WorkKind; right: number; of: number; when: string; /** The version of Halfdoor that was tested, or its commit, because its wording is part of the result. Left out for runs from before there were steps. */ halfdoor?: string; /** The start of the model's fingerprint in Ollama (`ollama list`). Then the line is only about those files, and a model changed under the same name doesn't get it. Give it for every new run. */ digest?: string; /** One that Halfdoor makes: only while its file and settings are the ones in src/guide/catalog.ts. */ made?: true; /** What it was tried on, for the person. */ on: string; /** Only where the pass mark is not the plain share: the figure that counts, and how many averages it is made of. */ share?: number; groups?: number; /** What the share alone doesn't show, for the person and for Claude. */ note?: string; /** Only for `check`, as counts: right answers it doubted, and wrong ones it caught. */ doubted_right?: { doubted: number; of: number }; caught_wrong?: { caught: number; of: number } }
const CONTRACTS = '40 short invented contracts: which clauses allow ending early';
/** The final run on the second set, through steps, once, on a Mac: wiki/status.md, "Scores for local models". */
const FINAL = { model: 'qwen3.5:4b', when: '2027-01-02', halfdoor: '45f9874', digest: '7f3251fa6878' };
/** The same set, version and Mac: wiki/stage-0.md, "NVIDIA's Nemotron 3.5 Bolt E4B on the same set". */
const BOLT = { model: 'halfdoor-bolt:e4b', when: '2027-01-02', halfdoor: '45f9874', made: true } as const;
const ONCE = 'One run, which was stopped once and carried on.';
/**
 * Suggested after our own short check only, because the owner decided so before the long test was done. These never count as tested:
 * they are not in TESTED, and every place that shows them says what they rest on. Take a line out once its model has done the long test.
 * wiki/stage-0.md, "MiniCPM5 15B on the short check". One run each.
 */
export const SHORT = [{ kind: 'write', model: 'halfdoor-minicpm5:15b', right: 17, main: 'qwen3.5:4b', main_right: 12, of: 20, note: 'We ran this short test ourselves, once for each model. It has not done our longer writing test yet, so its real work may turn out worse.', note_here: 'Its figure is from one run of ours, and your main model\u2019s is from the check on this computer. It has not done our longer writing test yet, so its real work may turn out worse.' }] as const satisfies readonly { kind: WorkKind; model: string; right: number; main: string; main_right: number; of: number; note: string; /** Where the main model was checked on this computer. */ note_here: string }[];
/** wiki/stage-0.md, "Speed". The 2B was run twice, and this is the lower of the two. */
export const TESTED: readonly Tested[] = [
  { model: 'qwen3.5:2b', kind: 'judge', right: 20, of: 40, when: '2027-01-01', on: CONTRACTS },
  { ...FINAL, kind: 'copy', right: 493, of: 546, on: '546 details to copy from invented files', note: 'In 104 of 138 files every detail was right.' },
  { ...FINAL, kind: 'sort', right: 115, of: 118, on: '118 sorting questions about invented files' },
  { ...FINAL, kind: 'judge', right: 399, of: 468, share: 0.786, groups: 22, on: '22 questions, asked about many invented files', note: 'It tends to say yes when the right answer is no. The figure counts each possible answer equally, so the usual one can\u2019t lift it.' },
  { ...FINAL, kind: 'write', right: 28, of: 68, on: '68 texts from invented files', note: 'A text counts as right when code finds no fault in its facts. That doesn\u2019t say how well it reads.' },
  { ...FINAL, kind: 'check', right: 46, of: 72, on: '72 claims about invented files', doubted_right: { doubted: 25, of: 36 }, caught_wrong: { caught: 35, of: 36 }, note: 'It caught 35 of 36 wrong answers, but also doubted 25 of 36 right ones. So a doubt is a reason to look, and not proof of a mistake.' },
  { ...BOLT, kind: 'copy', right: 511, of: 546, on: '546 details to copy from invented files', note: `In 116 of 138 files every detail was right. ${ONCE}` },
  { ...BOLT, kind: 'sort', right: 114, of: 118, on: '118 sorting questions about invented files', note: ONCE },
  { ...BOLT, kind: 'judge', right: 416, of: 468, share: 0.896, groups: 22, on: '22 questions, asked about many invented files', note: `The figure counts each possible answer equally. ${ONCE}` },
  { ...BOLT, kind: 'write', right: 21, of: 68, on: '68 texts from invented files', note: `A text counts as right when code finds no fault in its facts. That doesn\u2019t say how well it reads. ${ONCE}` },
  { ...BOLT, kind: 'check', right: 61, of: 72, on: '72 claims about invented files', doubted_right: { doubted: 8, of: 36 }, caught_wrong: { caught: 33, of: 36 }, note: `It caught 33 of 36 wrong answers and doubted 8 of 36 right ones. ${ONCE}` },
  { model: 'qwen3.5:9b', kind: 'judge', right: 38, of: 40, when: '2026-12-31', on: CONTRACTS },
];
