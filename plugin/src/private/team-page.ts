/** What the app's Settings screen shows about using more than one model. For the person: marks from private folders count here. */
import { loadConfig } from '../core/config.ts';
import { known } from '../guide/catalog.ts';
import type { GuideModels } from '../guide/guide.ts';
import { better } from '../scores/team.ts';
import type { LocalScores } from '../scores/scores.ts';
import { modelPlace } from './other-computer.ts';
import type { PageTeam } from './types.ts';

/** More than this many are not asked about, because each takes a moment. */
const MOST = 20;

export async function teamFor(home: string, scores: LocalScores, models: Pick<GuideModels, 'state' | 'worth'>): Promise<PageTeam | undefined> {
  const config = loadConfig(home), { chosen, apps } = await models.state(), app = apps.find(a => a.app === chosen?.app);
  if (!chosen || !app || modelPlace(home, config) !== 'here') return undefined;
  const on = config.model.team ?? {}, used = Object.values(on), bare = (n: string) => n.replace(/:latest$/, ''), main = config.model.name;
  const names = app.models.filter(m => bare(m) !== bare(main)).sort((a, b) => Number(used.includes(b)) - Number(used.includes(a))).slice(0, MOST);
  await scores.refresh(names);
  const others = names.map(model => { const p = scores.page(model), title = app.app === 'Ollama' ? known(model)?.title : undefined; return { model, ...(title && { title }), scores: p?.scores ?? [], ...(p?.made && { made: p.made }), checked: !!p?.checked, ...(p?.minutes && { minutes: p.minutes }), ...(p?.check?.state === 'failed' && { failed: p.check.why ?? '' }) } });
  const c = scores.checking, run = c && c !== main ? scores.page(c)?.check : undefined, mine = scores.forPerson(main);
  return {
    main, on, missing: [...new Set(used.filter(n => !app.models.some(m => bare(m) === bare(n))))], others, scores: mine, better: better({ model: main, scores: mine }, others),
    worth: app.app !== 'Ollama' ? [] : models.worth(main, mine).filter(w => !names.some(n => bare(n) === w.model)).flatMap(w => { const m = known(w.model); return m ? [{ ...w, title: m.title, gb: m.gb }] : [] }),
    ...(c && run && { check: { model: c, done: run.done, of: run.of, waiting: run.waiting } }),
  };
}
