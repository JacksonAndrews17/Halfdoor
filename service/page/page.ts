import { fromLink, lock, matchCode, MAX_CHARS, parts } from '../src/box.ts';
import { aboutHealth, fillBack, gather, GROUPS, pieces, prepare, result } from '../src/details.ts';
import { doubts, healthy as healthText, inPlace } from '../src/doubts.ts';
import type { Doubt } from '../src/doubts.ts';
import { inParts, join, NOTHING, offer } from '../src/lines.ts';
import { appReason, Doc, pagesOf, SLOW, timeLeft } from '../src/work.ts';
import type { Opened } from '../src/work.ts';
import type { Group, Piece } from '../src/details.ts';
import type { Secret } from '../../src/private/redact.ts';
import { choose, machine } from '../src/choose.ts';
import { LEVELS, lighter, totalOf } from '../src/files.ts';
import type { Level } from '../src/files.ts';
import * as chat from './answer.ts';
import { read, Say } from './files.ts';
import { Helper, Stopped } from './helper.ts';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const button = (id: string) => $<HTMLButtonElement>(id), box = (id: string) => $<HTMLTextAreaElement>(id);
function make<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]>, ...kids: (Node | string)[]): HTMLElementTagNameMap[K] { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e }
const SEND = fromLink(location.hash) ? 'Send to Claude' : 'Copy these lines';
const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const SCREENS = ['start', 'cannot', 'work', 'pages', 'review', 'here', 'done'] as const;

/** From the link Claude gave. Without it the page still works, and the person copies the answer instead. */
const link = fromLink(location.hash), session = link?.session;
/** About 60 pages. More would keep a small laptop busy for minutes. */
const MOST = 180_000;
const helper = new Helper(), mb = (bytes: number) => Math.round(bytes / 1e6);
/** Each document as its lines, and which of them go to Claude. */
let docs: Doc[] = [], text = '', list: Piece[] = [], found: Secret[] = [], sent: Piece[] = [], run = 0;
let healthy = false;
/** What the person opened, before they chose pages, and the pages they chose. */
let opened: Opened[] = [], range: { from: number; to: number; of: number } | undefined;
/**
 * The lines show as soon as they are found, and the look for private details goes on after that. `quick` is the person's
 * own choice to look only around the chosen lines. It lasts for one document, and nothing else ever sets it.
 */
let checking = false, quick = false, pace = 0, spent = 0;
const left = () => docs.reduce((n, d) => n + d.left(quick), 0), checked = () => docs.length > 0 && left() === 0;
/** What the person is asked about. Nothing counts as answered until they tap. */
let asking: Doubt[] = [];
const answers = new Map<string, 'hide' | 'keep'>();
/**
 * The person can skip these questions for one document, or turn them off in this browser. Both take one yes on this page.
 * Nothing in Claude's link can do either.
 */
let skipped = false, ask = true;
try { ask = localStorage.getItem('halfdoor-ask') !== 'off' } catch { /* This browser keeps nothing, so the page asks. */ }
const unanswered = () => asking.filter(d => !answers.has(d.text)), open = () => skipped ? 0 : unanswered().length;
let groups = new Set<Group>(['names', 'contact', 'numbers', 'health']), words: string[] = [], shown = new Set<string>();

function notice(message = '') { $('notice').textContent = message; $('notice').hidden = !message; if (message) $('notice').scrollIntoView({ block: 'nearest' }) }
function screen(name: typeof SCREENS[number]) {
  for (const s of SCREENS) $(s).hidden = s !== name;
  notice(); scrollTo(0, 0);
  if (name !== 'start') $(`${name}-title`).focus();
}

// ---------- Getting ready ----------
let got = 0, ready: Promise<void> | undefined, details = false;
const loading = () => { const all = totalOf(helper.level); return `${mb(got * all)} of ${mb(all)} MB` };
/** Starts the download as soon as it is clear that the person will use the page, so they wait less later. */
function prepareModels(): Promise<void> {
  if (ready) return ready;
  const mine: Promise<void> = helper.start().then(() => { void helper.details().then(() => { if (ready === mine) { details = true; first() } }, () => {}) });
  mine.catch(() => { if (ready === mine) ready = undefined });
  return ready = mine;
}
function first() { if (!$('first').hidden) $('first').textContent = !ready ? `The first time, your browser downloads what it needs (${mb(totalOf(helper.level))} MB) and keeps it. After that it starts in seconds.` : details ? 'Your browser is ready.' : `Your browser is getting what it needs: ${loading()}. It keeps it, so this happens once. You can open your document now.` }
helper.onload = done => { got = done; first(); onload() };
let onload = () => {};
const early = () => { if (!(navigator as { connection?: { saveData?: boolean } }).connection?.saveData) prepareModels().catch(() => {}) };

// ---------- How carefully to look ----------
/** Halfdoor picks for the computer and the document until the person chooses. The page always says which one it uses, and why. */
const ORDER = Object.keys(LEVELS) as Level[];
/** The level the person chose in this browser. Undefined while Halfdoor picks. */
let chose: Level | undefined, why = '';
const recall = (key: string) => { try { return localStorage.getItem(key) ?? undefined } catch { return undefined } };
const auto = (chars = 0) => choose(machine(navigator, Number(recall('halfdoor-pace')) || undefined), chars);
chose = ORDER.find(l => l === recall('halfdoor-level'));
{ const first = auto(); why = first.why; helper.use(chose ?? first.level) }
function levels() {
  const pick = (on: boolean, take: () => void, name: string, about: string) => make('label', { className: 'level' },
    make('input', { type: 'radio', name: 'level', checked: on, onchange: () => { const going = !!ready; take(); if (going) early() } }), make('span', {}, make('b', {}, name), ` ${about}`));
  $('level-name').textContent = LEVELS[helper.level].name;
  $('level-list').replaceChildren(pick(!chose, () => letPick(), 'Let Halfdoor choose.', 'It takes the quicker one on a light computer or for a long document, and always says which one it uses.'),
    ...ORDER.map(l => pick(l === chose, () => setLevel(l), LEVELS[l].name, `${LEVELS[l].about} ${mb(totalOf(l))} MB.`)));
  const other = ORDER.find(l => l !== helper.level)!;
  for (const id of ['using', 'using-start']) $(id).querySelector('span')!.textContent = `Using ${LEVELS[helper.level].name}, ${chose ? 'as you chose' : why}.`;
  const b = $('using').querySelector('button')!; b.textContent = `Use ${LEVELS[other].name}`; b.onclick = () => setLevel(other);
}
function letPick(chars = 0) {
  chose = undefined; try { localStorage.removeItem('halfdoor-level') } catch { /* Nothing was kept. */ }
  const now = auto(chars); why = now.why; change(now.level); levels();
}
/** What was read stays read. The browser keeps the choice for next time. */
function setLevel(level: Level) {
  chose = level; try { localStorage.setItem('halfdoor-level', level) } catch { /* Then it lasts until this page is closed. */ }
  change(level); levels();
}
function change(level: Level) {
  if (level === helper.level) return;
  helper.use(level); ready = undefined; details = false; got = 0; pace = 0;
  void helper.kept().then(yes => { $('first').hidden = yes; first() });
  if (!$('review').hidden) { refresh(); choice(); draw(); void check() }
}
/** A button for the next lighter level, with what it misses. */
function offerLess(at: string, to: Level | 'app' | undefined, why: string) {
  $(at).hidden = !to || to === 'app';
  if (!to || to === 'app') return;
  const text = `${why} ${LEVELS[to].name}: ${LEVELS[to].about} Your browser may have to download up to ${mb(totalOf(to))} MB first.`, b = $(at).querySelector('button')!;
  if ($(at).querySelector('p')!.textContent !== text) $(at).querySelector('p')!.textContent = text;
  b.textContent = `Use ${LEVELS[to].name}`; b.dataset.level = to;
}

// ---------- Opening and reading ----------
const state = (title: string, words: string, value: number) => { if ($('work-title').textContent !== title) $('work-title').textContent = title; $('work-text').textContent = words; $<HTMLProgressElement>('bar').value = value };
function asked(): string | undefined {
  const question = box('question').value.trim();
  if (question.length >= 3) return question;
  notice('Write what you want to know first.'); box('question').focus(); return undefined;
}
async function openFiles(files: readonly File[]) {
  if (!files.length || !asked()) return void ($<HTMLInputElement>('files').value = '');
  const mine = ++run, all: Opened[] = [];
  $('slow').hidden = true; screen('work'); state('Opening your document', 'It stays in this browser.', 0); early();
  try {
    for (const f of files) all.push(await read(f, (page, of) => state('Reading the picture', of > 1 ? `Page ${page} of ${of}. This takes a few seconds a page.` : 'This takes a few seconds.', 100 * (page - 1) / of), () => mine === run));
    if (mine === run) await open_(all);
  } catch (e) { if (mine === run) { screen('start'); notice(e instanceof Say ? e.message : "That file couldn't be read.") } } finally { $<HTMLInputElement>('files').value = '' }
}
async function open_(raw: Opened[]) {
  opened = raw.map(d => ({ ...d, text: prepare(d.text), ...(d.pages && { pages: d.pages.map(prepare) }) })).filter(d => d.text.trim()); range = undefined;
  const size = opened.reduce((n, d) => n + d.text.length, 0);
  if (!size) { screen('start'); return notice('There is no text in that.') }
  if (size <= MOST) return answer();
  if (opened.length === 1) return choosePages();
  screen('start'); notice('That is too much for a browser at once. Open fewer files, or use Halfdoor for your computer, which reads whole folders.');
}
/** The text to read: everything, or the pages the person chose. */
const wanted = (): string[] => range ? [pagesOf(opened[0]!).slice(range.from - 1, range.to).join(opened[0]!.pages ? '\n\n' : '').trim()] : opened.map(d => d.text.trim());
async function answer() {
  const question = asked();
  if (!question) return screen('start');
  const texts = wanted(), size = texts.reduce((n, d) => n + d.length, 0), mine = ++run, going = () => mine === run;
  // What Claude wants to find counts only while its question is unchanged.
  const look = link && question === link.question ? link.look : [], asks = look.length ? [question, ...look] : inParts(question);
  leaveHere(); $('slow').hidden = true; screen('work'); state('Getting ready', 'Starting in your browser.', 0);
  if (!chose) letPick(size);
  onload = () => { if (going()) state(helper.first ? 'Setting up your browser' : 'Getting ready', helper.first ? `${loading()}. Your browser keeps it, so this happens once. Your lines show before it is finished.` : 'Starting in your browser.', got * 100) };
  try {
    onload(); await prepareModels(); onload = () => {};
    if (!going()) return;
    const start = performance.now(), next: Doc[] = [];
    let before = 0;
    const at = (part: number) => {
      if (!going()) return;
      const took = performance.now() - start, rest = part > 0 ? took / part - took : 0, sure = took > 2500 && part > 0;
      state('Finding the lines that matter', `Your document stays in this browser.${sure ? ` ${timeLeft(rest)}` : ''}`, 100 * part);
      if (sure && took + rest > SLOW * 1000 && opened.length === 1 && pagesOf(opened[0]!).length > 1) $('slow').hidden = false;
    };
    at(0);
    for (const t of texts) {
      const d = new Doc(t), scores = await helper.rank(asks, d.lines, done => at((before + t.length * done) / size), going);
      if (!going()) return;
      if (d.lines.length) d.picked = new Set(offer(d.lines, scores));
      next.push(d); before += t.length;
    }
    docs = next; quick = false; pace = 0; spent = performance.now() - start; answers.clear(); skipped = false; healthy = aboutHealth(asks); shown = new Set(); counted = false;
    $('asked').textContent = question + (range ? ` (pages ${range.from} to ${range.to} of ${range.of})` : '');
    $('scanned').hidden = !opened.some(d => d.scanned); $('about-health').hidden = !(healthy || docs.some(d => healthText(d.text)));
    screen('review'); refresh(); choice(); draw(); void check(); void offerHere(); tellApp('app-more');
  } catch (e) {
    if (!going() || e instanceof Stopped) return;
    console.warn(e); cannot(e instanceof Error ? e.message : '', () => void answer());
  }
}
/** What is known so far about private details, from every document. */
function refresh() { found = docs.flatMap(d => d.found()) }
/** Looks for private details part by part, first where the chosen lines are. Goes on when the person adds a line from a part not read yet. */
async function check() {
  if (checking) return;
  const mine = run; let failed = false; checking = true;
  try {
    if (left() && !details) { onload = progress; await prepareModels(); await helper.details(); details = true; onload = () => {} }
    let drawn = performance.now();
    for (;;) {
      const d = docs.find(x => x.next(true) !== undefined) ?? (quick ? undefined : docs.find(x => x.next(false) !== undefined)), part = d?.next(quick);
      if (mine !== run || !d || part === undefined) break;
      const start = performance.now(), marks = await helper.find(d.piece(part)), took = performance.now() - start;
      if (mine !== run) break;
      if (helper.level === 'standard' && helper.pace) try { localStorage.setItem('halfdoor-pace', helper.pace.toFixed(1)) } catch { /* Then the page guesses again next time. */ }
      d.read(part, marks); pace = pace ? .7 * pace + .3 * took : took; spent += took;
      if (left() && performance.now() - drawn > 700) { refresh(); draw(); drawn = performance.now() } else progress();
    }
  } catch (e) { if (mine === run && !(e instanceof Stopped)) { failed = true; console.warn(e); cannot(e instanceof Error ? e.message : '', () => { screen('review'); refresh(); draw(); void check() }) } }
  checking = false;
  // Changing the level stops the look, and it goes on here with the new one.
  if (mine === run) { refresh(); draw(); if (!failed && left()) void check() } else if (docs.length && !$('review').hidden) void check();
}
/** The card above the lines while private details are still being looked for. */
function progress() {
  const n = left(), all = docs.reduce((t, d) => t + d.parts.length, 0), near = docs.reduce((t, d) => t + d.left(true), 0);
  $('checking').hidden = !n;
  if (!n) return;
  $('checking-text').textContent = !details ? `Your browser is still getting the part that does this: ${loading()}. This happens once.` : pace ? timeLeft(pace * n) : 'This has just started.';
  $<HTMLProgressElement>('checking-bar').value = details ? 100 * (1 - n / Math.max(1, all)) : 100 * got;
  // Worth offering only if it saves the person a real wait.
  $('quicker').hidden = quick || !details || !pace || pace * (n - near) < 8000;
  const less = details && pace * n > 20_000 ? lighter(helper.level, helper.pace) : undefined;
  offerLess('slower', less, 'This computer takes its time with this.'); $('slow-app').hidden = less !== 'app';
}

// ---------- Choosing pages ----------
function choosePages() {
  const d = opened[0]!, of = pagesOf(d).length, big = d.text.length > MOST;
  run++; range ??= { from: 1, to: Math.min(of, 10), of };
  for (const [id, v] of [['from', range.from], ['to', range.to]] as const) Object.assign($<HTMLInputElement>(id), { value: String(v), max: String(of) });
  $('pages-text').textContent = `${d.pages ? `Your document has ${of} pages.` : `Your document has no pages of its own, so Halfdoor cut it into ${of} parts of about a page each.`}${big ? ' That is too much for a browser at once.' : ''}`;
  button('pages-back').textContent = big ? 'Go back' : 'Read all of it';
  screen('pages'); startsWith();
}
/** The first words of the chosen pages, so the person can tell that they have the right ones. */
function startsWith() {
  const all = pagesOf(opened[0]!), f = Number($<HTMLInputElement>('from').value), t = Number($<HTMLInputElement>('to').value), words = (n: number) => (all[n - 1] ?? '').trim().replace(/\s+/g, ' ').slice(0, 70);
  $('pages-start').textContent = all[f - 1] === undefined || all[t - 1] === undefined ? '' : `Page ${f} starts “${words(f)}”${t > f ? `, page ${t} starts “${words(t)}”` : ''}.`;
}
function takePages() {
  const of = pagesOf(opened[0]!).length, [a, b] = ['from', 'to'].map(id => Math.min(of, Math.max(1, Math.round(Number($<HTMLInputElement>(id).value)) || 1))).sort((x, y) => x - y) as [number, number];
  range = { from: a, to: b, of };
  if (wanted()[0]!.length > MOST) return notice('That is still too much for a browser. Choose fewer pages.');
  if (!wanted()[0]) return notice('There is no text on those pages.');
  void answer();
}
let resume = () => {};
/** `again` carries on with what was open, once the person has chosen a lighter level. */
function cannot(why: string, again: () => void) {
  resume = again; offerLess('cannot-less', why === 'download' || why === 'wrong-file' ? undefined : lighter(helper.level, Infinity), 'Or go on with the smaller one, which needs less memory.');
  $('cannot-text').textContent = why === 'download' ? 'Part of Halfdoor could not be downloaded. Check your connection and try again. Your document was not sent anywhere.' : why === 'wrong-file' ? 'A downloaded part was not the one we tested, so this page refused it. Try again later. Your document was not sent anywhere.' : 'It stopped, most likely because there was not enough free memory. Closing other tabs can help. Your document was not sent anywhere.';
  screen('cannot');
}

// ---------- Choosing lines ----------
/** The whole document, one line to a row. A tap adds a line or takes it out. */
function choice() {
  $('source').replaceChildren(...docs.flatMap((d, i) => [
    ...(docs.length > 1 ? [make('h3', {}, `Document ${i + 1}`)] : []),
    ...d.lines.map((line, n) => { const b: HTMLButtonElement = make('button', { type: 'button', className: 'line', ariaPressed: String(d.picked.has(n)), onclick: () => { if (!d.picked.delete(n)) d.picked.add(n); b.ariaPressed = String(d.picked.has(n)); draw(); void check() } }, line); return b }),
  ]));
}
/** All lines are in, so the button takes them out again. */
const full = () => docs.every(d => d.picked.size === d.lines.length);
function everyLine() {
  const all = full();
  for (const d of docs) d.picked = new Set(all ? [] : d.lines.keys());
  choice(); draw(); void check();
}
const chosen = () => docs.map((d, i) => { const t = join(d.lines, [...d.picked].sort((a, b) => a - b)); return docs.length > 1 ? `Document ${i + 1}:\n${t || NOTHING}` : t }).join('\n\n');
/** Claude should know that it didn't get to hear about every page. */
const about = () => range && (range.from > 1 || range.to < range.of) ? `(From ${opened[0]!.pages ? 'pages' : 'parts'} ${range.from} to ${range.to} of ${range.of} only.)\n` : '';

// ---------- Checking ----------
function draw() {
  text = docs.some(d => d.picked.size) ? about() + chosen() : '';
  progress();
  // Asked about without the answers, so that an answer can still be changed.
  asking = text && ask && checked() ? inquire() : [];
  list = pieces(text, { groups, words: [...words, ...[...answers].filter(([, a]) => a === 'hide').map(([w]) => w)], shown, found });
  $('text').replaceChildren(...list.map(p => {
    if (p.key) return make('button', { type: 'button', className: p.hidden ? 'label' : 'seen', title: p.hidden ? `Hidden: ${p.text}. Tap to show it to Claude.` : 'Claude will see this. Tap to hide it.', onclick: () => { if (shown.has(p.key!)) shown.delete(p.key!); else shown.add(p.key!); draw() } }, p.hidden ? p.label! : p.text);
    if (p.maybe) return make('button', { type: 'button', className: 'maybe', title: 'Might be private. Tap to hide it.', onclick: () => hide(p.text) }, p.text);
    return document.createTextNode(p.text);
  }));
  const hidden = new Set(list.filter(p => p.hidden).map(p => p.label)).size, maybe = new Set(list.filter(p => p.maybe).map(p => p.text)).size;
  $('health').hidden = !(healthy && groups.has('health') && list.some(p => p.hidden && p.key && /^\[health /.test(p.label!)));
  questions();
  button('every').textContent = full() ? 'Take out every line' : 'Add every line';
  $('none').hidden = !!text;
  $('tally').textContent = !text ? '' : `${hidden ? `${count(hidden, 'detail')} hidden. Tap a label to show it.` : 'Nothing is hidden.'}${maybe ? ` Tap an underlined word to hide it.` : ''} Select any words to hide them.`;
  $('groups').replaceChildren(...(Object.keys(GROUPS) as Group[]).map(g => make('label', { className: 'switch' }, make('input', { type: 'checkbox', checked: groups.has(g), onchange: () => { if (groups.has(g)) groups.delete(g); else groups.add(g); draw() } }), GROUPS[g])));
  $('words').replaceChildren(...words.map(w => make('li', {}, make('button', { type: 'button', title: 'Stop hiding this', ariaLabel: `Stop hiding ${w}`, onclick: () => { words = words.filter(x => x !== w); draw() } }, `${w} ×`))));
}
/** The documents as one text, with what the small model thought possible in it. */
function inquire(): Doubt[] {
  let whole = ''; const marks: Doc['marks'] = [];
  for (const d of docs) { marks.push(...d.marks.map(m => ({ ...m, start: m.start + whole.length, end: m.end + whole.length }))); whole += `${d.text}\n\n` }
  return doubts(pieces(text, { groups, words, shown, found }), whole, marks, groups);
}
/** One row for each doubtful word, with the words around it. Neither button is chosen in advance. */
function questions() {
  const sentence = asking.length ? result(pieces(text, { groups, words, shown, found })) : '', left = open(), rest = unanswered().length, at = (document.activeElement as HTMLElement | null)?.dataset.ask;
  $('doubts').hidden = !asking.length;
  $('doubt-list').replaceChildren(...asking.map(d => {
    const [before, it, after] = inPlace(sentence, d.text), pick = (what: 'hide' | 'keep', words: string) => make('button', { type: 'button', ariaPressed: String(answers.get(d.text) === what), ariaLabel: `${words}: ${d.text}`, onclick: () => { answers.set(d.text, what); draw() } }, words);
    const row = make('li', {}, make('p', {}, before, make('b', {}, it), after), make('div', { className: 'row' }, pick('hide', 'Hide it'), pick('keep', 'Claude can see it')));
    row.querySelectorAll('button').forEach((b, i) => { b.dataset.ask = `${i}:${d.text}` });
    return row;
  }));
  if (at) document.querySelector<HTMLElement>(`[data-ask="${CSS.escape(at)}"]`)?.focus();
  $('doubt-left').textContent = left ? `${left} left to answer.` : rest ? `Skipped. Claude will be able to read what you didn't answer. You can still choose.` : 'All answered. You can still change them.';
  button('skip').hidden = !left;
  $<HTMLInputElement>('ask').checked = ask;
  const done = checked();
  $('sheet-title').textContent = done ? 'Claude will receive exactly this' : 'The lines so far, not finished yet';
  $('quickly').hidden = !quick || !done || !docs.some(d => d.left(false));
  button('send').disabled = !text || left > 0 || !done;
  button('send').textContent = !done ? 'Looking for private details first' : left ? `Answer ${count(left, 'question')} first` : SEND;
}
/** One plain warning, naming the words. After a yes the page doesn't warn again about the same choice. */
function warn(off: boolean) {
  const words = off ? [] : unanswered().map(d => d.text);
  $('skip-title').textContent = off ? 'Stop asking about these words?' : 'Skip these questions?';
  $('skip-words').textContent = words.length ? `Claude will be able to read: ${words.join(', ')}.` : ''; $('skip-words').hidden = !words.length;
  button('skip-once').hidden = off;
  $<HTMLDialogElement>('skipping').showModal();
}
function asks(on: boolean) {
  ask = on; if (on) skipped = false;
  try { if (on) localStorage.removeItem('halfdoor-ask'); else localStorage.setItem('halfdoor-ask', 'off') } catch { /* Then it lasts until this page is closed. */ }
  draw();
}
function hide(what: string) { const w = what.trim().replace(/\s+/g, ' '); if (w && !words.includes(w)) words.push(w); draw() }

// ---------- Sending ----------
const api = () => `/api/text/${parts(session!).id}`;
const problem = async (r: Response) => ((await r.json().catch(() => ({}))) as { error?: string }).error ?? "It couldn't be sent. Try again.";
async function send() {
  const out = result(list);
  if (!checked()) return;
  if (open()) return notice('Choose for each word first, or skip the questions.');
  if (!out.trim()) return notice('There is nothing to send.');
  if (session && out.length > MAX_CHARS) return notice('That is too long to send. Take out some lines.');
  button('send').disabled = true;
  try {
    if (session) {
      const r = await fetch(api(), { method: 'PUT', body: await lock(session, out) });
      if (!r.ok) return notice(await problem(r));
      $('done-title').textContent = "Done. Go back to Claude.";
      $('done-text').textContent = "Press Continue there, or say it's sent. Claude can collect it for 10 minutes. After that our copy is deleted.";
    } else {
      await navigator.clipboard.writeText(out);
      $('done-title').textContent = 'Copied. Paste it into your chat with Claude.';
      $('done-text').textContent = 'Nothing was sent from this page.';
    }
    sent = list; $('undo').hidden = !session; screen('done'); fill(); tellApp('app');
  } catch { notice(session ? "It couldn't be sent. Check your connection and try again." : "It couldn't be copied. Select the text and copy it yourself.") } finally { button('send').disabled = !text || open() > 0 || !checked() }
}
/** What the app would do better with this document. One line in a quiet place on each screen, and never in the way. */
let counted = false;
function tellApp(at: 'app' | 'app-more' | 'app-here') {
  let times = Number(recall('halfdoor-times') ?? 0);
  if (!counted) { counted = true; times++; try { if (times < 4) localStorage.setItem('halfdoor-times', String(times)) } catch { /* Then every visit counts as the first. */ } }
  const reason = appReason({ files: opened.length, scanned: opened.some(d => d.scanned), health: !$('about-health').hidden, seconds: spent / 1000, times });
  $(at).querySelector('span')!.textContent = reason.text;
}

// ---------- Answering on this computer ----------
/** Nothing from this part goes anywhere. It starts only when the person asks, and a download only after they saw its size. */
let able: ReturnType<typeof chat.canAnswer> | undefined, answering: AbortController | undefined;
const big = (bytes: number) => (bytes / 1e9).toFixed(1), gb = big(chat.CHAT.bytes);
/** Nothing for the first few parts, which would read as 0.0 GB. */
const already = (bytes: number) => bytes >= 5e7 ? `${big(bytes)} of ${gb} GB is already here` : '';
/** The button that deletes the model shows for half a download too. */
async function someKept() { $('kept-chat').hidden = !await chat.hasSome().catch(() => false) }
async function offerHere() {
  const mine = run, ok = (await (able ??= chat.canAnswer().catch(() => ({ ok: false as const, why: 'browser' as const })))).ok, here = ok ? await chat.here().catch(() => 0) : 0, has = here === chat.CHAT.bytes, some = has ? '' : already(here);
  void someKept();
  if (mine !== run) return;
  $('offer-here').hidden = !ok;
  $('offer-size').textContent = has ? 'The model is already in your browser.' : some ? `${some}, and the download goes on from there.` : `The first time, your browser downloads ${gb} GB and keeps it. That is ${chat.CHAT.name} by ${chat.CHAT.maker}, a free model.`;
  button('answer-here').textContent = has ? 'Answer here' : some ? 'Go on with the download and answer here' : `Download ${gb} GB and answer here`;
}
function leaveHere() { answering?.abort(); answering = undefined; $('offer-here').hidden = true }
async function answerHere() {
  answering?.abort();
  const stop = answering = new AbortController(), going = () => answering === stop, question = $('asked').textContent!;
  // One text for all documents, and the chosen lines counted through it.
  let before = 0; const picks = docs.flatMap(d => { const p = [...d.picked].sort((a, b) => a - b).map(n => n + before); before += d.lines.length; return p });
  const lines = docs.flatMap(d => d.lines), chosenLines = picks.map(n => lines[n]!);
  $('here-question').textContent = question; $('here-text').textContent = ''; $('here-part').hidden = true; $('here-after').hidden = true; $('here-busy').hidden = false; $('here-title').textContent = 'Answering on this computer';
  $('here-lines').replaceChildren(...chosenLines.map(l => make('li', {}, l))); $('here-from').hidden = !chosenLines.length;
  const say = (words: string, value?: number) => { $('here-state').textContent = words; const bar = $<HTMLProgressElement>('here-bar'); if (value === undefined) bar.removeAttribute('value'); else bar.value = value };
  screen('here'); say('Getting the model ready.');
  try {
    await chat.load((done, total, waiting) => { if (going()) say(waiting ? `The connection broke off. Trying again by itself. ${already(done) && `${already(done)}.`}` : done < total ? `Downloading: ${big(done)} of ${gb} GB. Your browser keeps what is here, also if you close this page.` : 'Starting the model.', done < total ? 100 * done / total : undefined) }, stop.signal);
    if (!going()) return;
    say('Reading your document.');
    const out = await chat.answer({ question, text: lines.join('\n'), picks }, t => { if (going()) { $('here-text').textContent = t; say('Writing the answer.') } }, stop.signal);
    if (!going()) return;
    $('here-text').textContent = out.text; $('here-part').hidden = !out.partial; $('here-busy').hidden = true; $('here-after').hidden = false; $('here-title').textContent = 'The answer, from this computer'; $('here-title').focus();
    $('kept-chat').hidden = false; tellApp('app-here');
  } catch (e) {
    void someKept();
    if (!going()) return;
    const here = await chat.here().catch(() => 0);
    if (!going()) return;
    console.warn(e); answering = undefined; screen('review'); void offerHere();
    notice((e as Error)?.message === 'download' ? `The download stopped, because the connection kept breaking off. ${already(here) && `${already(here)}, and the next try goes on from there. `}You can also send the lines to Claude instead.` : (e as Error)?.message === 'wrong-file' ? "The downloaded model was not the one we tested, so this page refused it. You can still send the lines to Claude. Nothing was sent." : "This computer couldn't answer by itself. You can still send the lines to Claude. Nothing was sent.");
  }
}

async function undo() {
  try { const r = await fetch(api(), { method: 'DELETE' }); if (!r.ok) return notice(await problem(r)) } catch { return notice("It couldn't be taken back. Check your connection and try again.") }
  screen('review'); notice('Our copy is deleted. If Claude had already collected it, Claude still has it.');
}
function fill() {
  const reply = box('answer').value, { text: out, missing } = fillBack(reply, sent);
  $('filled').hidden = !reply.trim(); $('filled-text').textContent = out;
  $('filled-note').textContent = missing.length ? `Not in your answer, so left as they are: ${missing.join(', ')}` : '';
}
function reset() { leaveHere(); chat.unload(); run++; docs = []; opened = []; range = undefined; helper.forget(); text = ''; list = []; found = []; words = []; asking = []; answers.clear(); skipped = false; shown = new Set(); box('paste').value = ''; button('use-paste').disabled = true; $('source').replaceChildren(); screen('start') }

// ---------- Wiring ----------
button('choose').onclick = () => $('files').click();
$<HTMLInputElement>('files').onchange = e => void openFiles([...(e.target as HTMLInputElement).files ?? []]);
const drop = $('drop');
addEventListener('dragover', e => { e.preventDefault(); drop.classList.add('over') });
addEventListener('dragleave', e => { if (!e.relatedTarget) drop.classList.remove('over') });
addEventListener('drop', e => { e.preventDefault(); drop.classList.remove('over'); if (!$('start').hidden) void openFiles([...e.dataTransfer?.files ?? []]) });
box('paste').oninput = () => { button('use-paste').disabled = !box('paste').value.trim() };
button('use-paste').onclick = () => { if (asked()) void open_([{ text: box('paste').value }]) };
// While something is still downloading, that stops too.
button('stop').onclick = () => { if (!details) { helper.stop(); ready = undefined } reset() };
button('fewer').onclick = choosePages;
$('range').onsubmit = e => { e.preventDefault(); takePages() };
$('from').oninput = $('to').oninput = startsWith;
button('pages-back').onclick = () => { if (opened[0]!.text.length > MOST) reset(); else { range = undefined; void answer() } };
button('quick').onclick = () => { quick = true; draw(); void check() };
$('slower').querySelector('button')!.onclick = e => setLevel((e.currentTarget as HTMLElement).dataset.level as Level);
$('cannot-less').querySelector('button')!.onclick = e => { setLevel((e.currentTarget as HTMLElement).dataset.level as Level); resume() };
button('thorough').onclick = () => { quick = false; draw(); void check() };
button('answer-here').onclick = () => void answerHere();
button('here-stop').onclick = button('here-claude').onclick = () => { answering?.abort(); answering = undefined; screen('review'); void offerHere() };
button('here-again').onclick = reset;
button('here-copy').onclick = async () => { await navigator.clipboard.writeText($('here-text').textContent ?? ''); button('here-copy').textContent = 'Copied'; setTimeout(() => { button('here-copy').textContent = 'Copy' }, 1500) };
button('drop-chat').onclick = async () => { chat.unload(); await chat.forget(); $('kept-chat').hidden = true };
button('retry').onclick = () => reset();
$('add').onsubmit = e => { e.preventDefault(); hide($<HTMLInputElement>('word').value); $<HTMLInputElement>('word').value = '' };
button('show-health').onclick = () => { groups.delete('health'); draw(); $('text').focus?.() };
button('every').onclick = everyLine;
const warning = $<HTMLDialogElement>('skipping');
button('skip').onclick = () => warn(false);
button('skip-back').onclick = () => warning.close();
button('skip-once').onclick = () => { skipped = true; warning.close(); draw() };
button('skip-off').onclick = () => { warning.close(); asks(false) };
$<HTMLInputElement>('ask').onchange = e => { const on = (e.target as HTMLInputElement).checked; if (on) asks(true); else { (e.target as HTMLInputElement).checked = true; warn(true) } };
button('back').onclick = reset;
button('send').onclick = () => void send();
button('undo').onclick = () => void undo();
button('again').onclick = reset;
box('answer').oninput = fill;
button('copy').onclick = async () => { await navigator.clipboard.writeText($('filled-text').textContent ?? ''); button('copy').textContent = 'Copied'; setTimeout(() => { button('copy').textContent = 'Copy' }, 1500) };

// Selecting any words in the answer offers to hide them.
const pick = make('button', { type: 'button', id: 'pick', className: 'main', hidden: true }, 'Hide this');
document.body.append(pick);
let picked = '';
pick.onpointerdown = e => e.preventDefault();
pick.onclick = () => { getSelection()?.removeAllRanges(); pick.hidden = true; hide(picked) };
document.addEventListener('selectionchange', () => {
  const s = getSelection(), ok = s && !s.isCollapsed && s.rangeCount && $('text').contains(s.getRangeAt(0).commonAncestorContainer);
  picked = ok ? s.toString().trim() : '';
  pick.hidden = !picked || picked.length > 200 || /\[\p{L}+ \d+\]/u.test(picked);
  if (!pick.hidden) { const r = s!.getRangeAt(0).getBoundingClientRect(); pick.style.left = `${Math.max(8, Math.min(innerWidth - 130, r.left))}px`; pick.style.top = `${Math.min(innerHeight - 56, r.bottom + 8)}px` }
});

if (link) { box('question').value = link.question; void matchCode(link.session).then(c => { for (const id of ['code', 'belongs']) { $(id).hidden = false; $(id).querySelector('b')!.textContent = c } }) }
else {
$('review-title').textContent = 'Copy these lines for Claude?'; document.querySelector('label[for=question]')!.textContent = 'What do you want to know?';
  if (location.hash.length > 1) notice('This link is not complete. Ask Claude for a new one, or carry on here and copy the lines yourself.');
}
levels(); void someKept();
void helper.kept().then(yes => { $('first').hidden = yes; first(); if (link || yes) early(); else box('question').addEventListener('input', early, { once: true }) });
addEventListener('hashchange', () => location.reload());
