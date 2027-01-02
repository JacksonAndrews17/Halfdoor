/** The list as people see it: for the setup page, the app, the chat and Halfdoor online. Nothing here may need Node. */
import { MODELS, reported, tested, tried } from './catalog.ts';
import { judge, memoryNote, speedText, suggest } from './fit.ts';
import type { Computer, Judged } from './fit.ts';

/** Models whose misses in finding private details we measured: wiki/stage-0.md, "What gets past redaction". The same model in another app can be packed differently, so only these exact names count. */
export const HIDING_TESTED: readonly string[] = ['qwen3.5:2b', 'qwen3.5:4b', 'halfdoor-bolt:e4b'];

/** A model on Halfdoor's list, as the setup page, the app and the chat show it. */
export interface Offer {
  name: string; title: string; maker: string; gb: number;
  /** Why it is here, what it is good and weak at, what others report, and whether we tested it. */ about: string;
  speed: string; license: string; license_page: string;
  /** One of the two to four that suit this computer best. */ suggested: boolean;
  fits: boolean; installed: boolean; /** Room on the disk, as far as we know. */ room: boolean;
  /** About this computer's memory, to read before a download. */ note?: string;
}
const ELSEWHERE = ' A computer with 16 GB works better. If you have one at home, it can do the reading for this one: in Halfdoor, open Settings, then the model.';

/** The whole list for this computer: the suggestions first, in order, then the rest from small to large. */
export function offersFor(c: Computer, installed: (name: string) => boolean): Offer[] {
  const { free_gb: _, ...roomy } = c, fitting = suggest(c);
  // With no room on the disk for any, the same suggestions come with `room: false`, so the person knows what to free up space for.
  const picks = fitting.length ? fitting : suggest(roomy).map(p => ({ ...p, room: false })), best = picks[0]?.role === 'smallest' ? undefined : picks[0]?.model.name;
  const rest = MODELS.filter(m => !picks.some(p => p.model === m)).map(m => judge(m, c)).sort((a, b) => a.model.gb - b.model.gb);
  const offer = (j: Judged, why?: string): Offer => {
    const { name, title, maker, gb, good, weak, license } = j.model, note = memoryNote(j, c, best), own = tested(name);
    return {
      name, title, maker, gb, suggested: why !== undefined, fits: j.fit !== 'too_large', installed: installed(name), room: j.room,
      about: [why, good, `Watch for: ${weak}`, reported(j.model), own ?? tried(name) ?? 'We haven\'t tested this one ourselves.', own && !HIDING_TESTED.includes(name) && 'We haven\'t tested how well it finds private details.'].filter(Boolean).join(' '),
      speed: j.fit === 'too_large' ? 'Likely to be very slow here, or to stop.' : speedText(j), license: license.note ? `${license.name}. ${license.note}` : `${license.name}, free for any use.`, license_page: license.page,
      ...(note && { note: note + (best || j.fit !== 'too_large' ? '' : ELSEWHERE) }),
    };
  };
  return [...picks.map(p => offer(p, p.why)), ...rest.map(j => offer(j))];
}
