/**
 * Finds private details in the person's text. Runs only in their browser, never on the server.
 * It uses the same patterns as the desktop version and a guess at names, and takes what the model in the browser found as `found`.
 */
import { finder } from '../../src/private/extras.ts';
import { healthWords } from '../../src/private/health.ts';
import { clean, locate, patternSecrets, shownKind } from '../../src/private/redact.ts';
import type { Secret } from '../../src/private/redact.ts';
import type { Mark } from '../../src/private/specialist.ts';
import { initials, inSmallLetters, loose, spot, unusual } from './spot.ts';
import { labelWord } from '../../src/private/types.ts';
import type { Kind } from '../../src/private/types.ts';

export const GROUPS = { names: 'Names', contact: 'Contact details', numbers: 'Numbers and references', health: 'Health', dates: 'Dates', amounts: 'Amounts' } as const;
export type Group = keyof typeof GROUPS;
const GROUP: Partial<Record<Kind, Group>> = {
  name: 'names', organisation: 'names', address: 'contact', email: 'contact', phone: 'contact', link: 'contact',
  account: 'numbers', id: 'numbers', number: 'numbers', code: 'numbers', health: 'health', date: 'dates', amount: 'amounts',
};

/** A piece of the text. With `key` it is one private detail. The same detail has the same key and label everywhere. `maybe` is a word to point out, left as it is. */
export interface Piece { text: string; key?: string; label?: string; hidden?: boolean; maybe?: boolean }
export interface Choices { groups: ReadonlySet<Group>; /** Words the person asked to hide. */ words: readonly string[]; /** Keys the person chose to show. */ shown: ReadonlySet<string>; /** What the model in the browser found. */ found?: readonly Secret[]; /** Guessed names that the model looked at in the whole document and is sure are ordinary words, from calm(). */ calm?: ReadonlySet<string> }

const CAP = "\\p{Lu}[\\p{L}\\p{M}]*(?:['’-][\\p{L}\\p{M}]+)*";
const RUN = new RegExp(`(?<![\\p{L}\\p{N}])${CAP}(?:[ \\t]+(?:(?:de|del|de la|van|van der|von|bin|al|of|and|&)[ \\t]+)?${CAP}){0,4}(?![\\p{L}\\p{N}])`, 'gu');
// Capitalized words that are not names. Guessing too much is safer than too little, so the list is short.
const NOT_NAMES = new Set((
  'a an the this that these those it its i we you he she they my our your his her their if in on at by for from to of and or but not no yes as is are was were be been '
  + 'will would shall should may might must can could do does did has have had there here when where while who what which why how all any each every both either neither such other '
  + 'please thank thanks dear hello hi regards sincerely faithfully yours best kind subject re note notes also however therefore after before during until since under over between within without '
  + 'monday tuesday wednesday thursday friday saturday sunday january february march april june july august september october november december jan feb mar apr jun jul aug sep sept oct nov dec '
  + 'agreement contract tenancy lease section clause schedule appendix article part page table invoice receipt statement letter report summary date time name address phone email telephone mobile total amount '
  + 'tenant landlord client customer supplier patient employee employer buyer seller party parties company bank account number reference ref court notice term terms payment rent deposit signed signature '
  + 'defendant claimant respondent applicant appellant plaintiff witness judge district insured insurer policyholder holder borrower lender guarantor contractor landlady lessee lessor licensor licensee trustee executor beneficiary director secretary treasurer chair member committee board manager zero none nil overtime monthly weekly daily annual '
  + 'mr mrs ms miss mx dr prof professor sir madam uk us usa eu gbp usd eur vat pdf id ok faq ceo cfo hr it new first second third next last one two three four five six seven eight nine ten '
  + 'english british american french german spanish european internet god ai claude halfdoor').split(' '));
// What the rules or the small model sometimes take for a name or an organization, in forms, tables and contracts.
const NOT_A_DETAIL = new Set((
  'mon tue tues wed weds thu thur thurs fri sat sun 1st 2nd 3rd rs r ksh tel ph fax reg regn acc iban bic swift ppsn bsb ach atm dep emp id dob pin ps tbc tba tbd age type subtotal balance amount qty dont doesnt didnt isnt wasnt cant wont im ive ill shes hes theyre youre were ex '
  + 'christmas easter ramadan diwali eid summer autumn winter spring english hindi marathi vietnamese spanish french german whatsapp visa mastercard medicare '
  + 'agent engineer plumber cleaner electrician caterer designer developer consultant freelancer trustee trustees celebrant guardian guardians guarantors landlady landlords tenants licensee grantor grantee taker owner occupier repairer preparer clinician therapist dentist physio nurse doctor coordinator apprentice bookkeeper barista dishwasher '
  + 'caseworker officer founder member members committee board staff management managing head chef senior junior assistant asst hon hony captain coach referee hr customer customers '
  + 'invoice invoices payslip payslips receipt earnings deductions overtime rents cheques dividend mortgage pension provident labour odometer tailgate wireless cancellation rooming occupants booking bookings billing reminders vaccination booster handout '
  + 'enclosures background certifications references testament deceased coffin burial paperwork beneficiaries covenants revisions annexure drainage flights cabin property tenancy sponsorship organiser organizer organised rehearsal depart departs arrives homework dental gluten halal '
  + 'boiler radiator thermostat immersion stopcock cistern toilet tap taps faucet sink basin shower bathtub drain drains gutter gutters guttering downpipe roof chimney patio decking driveway fence fences gate greenhouse letterbox doorbell handle hinge hinges blinds curtains carpet carpets lino tiles tiling grout skirting plaster plastering ceiling stairs staircase banister bannister handrail '
  + 'oven hob cooker microwave dishwasher freezer fridges kettle toaster dryer tumble washer vacuum heater heating ventilation aircon alarm alarms smoke detector extinguisher socket sockets wiring fuse fusebox lightbulb lightbulbs bulb bulbs lamp lamps lighting plug insulation damp mould mold leak leaks '
  + 'mattress wardrobe bookcase bookshelf desk desks chair chairs table tables cupboard cabinet cabinets drawer drawers shelf shelves shelving whiteboard noticeboard '
  + 'printer printers scanner photocopier copier shredder stapler staplers laminator projector monitor monitors keyboard keyboards mouse laptop laptops desktop tablet tablets router headset webcam charger chargers cable cables adapter adaptor toner cartridge cartridges stationery envelopes folders binders notepads '
  + 'lawnmower mower strimmer ladder ladders toolbox screwdriver chainsaw wheelbarrow hosepipe tarpaulin '
  + 'windscreen windshield wipers bumper clutch gearbox exhaust brakes tyre tyres tire tires alternator radiators battery batteries headlight headlights '
  + 'kitchen fridge grill sofa extractor intercom gas electricity electric water broadband plumbing fencing mowing hedge parcels spaniel cat dog vet '
  + 'bronze silver gold soprano sop alto tenor bass physics maths chemistry biology science history geography race rota handover log draft exported handwritten daily weekly quarterly annual meeting form enrolment application notice update summary notes actions chat export '
  + 'discharge discharged admission medications conditions exclusions accommodation payroll online residential referral pharmacist documents labor hauled child children grandpa grandma respectfully relationship expenses itinerary admin acct superannuation refill households volunteer allergens deliveries concerns review strengths undertaker interment organisation organization org web pay holiday consult fee hamper spare greet kickoff love from cheers garda gardai vegan veg road traffic collision x-ray x-rays xray xrays ray rays '
  + 'dad mum mam mom nan gran grandad the a an of and for in on by to form department dept service services centre center gym').split(' '));
const noDetail = (v: string) => { const w = v.replace(/['’]/g, '').toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []; return w.length > 0 && w.every(x => NOT_A_DETAIL.has(x) || (w.length > 1 && NOT_NAMES.has(x))) };
const plain = (w: string) => /n['’]t$|^(?:i|you|we|they|he|she|it|that|there|who|what|here|let)['’](?:s|ve|ll|d|m|re)$/i.test(w) || NOT_NAMES.has(w.toLowerCase()) || /^(?:mon|tues|wednes|thurs|fri|satur|sun)days$/i.test(w);

/** Capitalized words that look like names. It can't know, so it also catches some places and products. `maybe` holds words that could be a name or just start a sentence. */
export function guessNames(text: string): { names: Secret[]; maybe: string[] } {
  const small = new Set(text.replace(/\S*@\S+|https?:\S+|www\.\S+/g, ' ').match(/(?<![\p{L}\p{N}])\p{Ll}[\p{L}\p{M}]+/gu) ?? []), names = new Set<string>(), maybe = new Set<string>();
  for (const m of text.matchAll(RUN)) {
    let parts = m[0].split(/[ \t]+/);
    const before = text.slice(Math.max(0, m.index - 3), m.index), after = text.slice(m.index + m[0].length), starts = m.index === 0 || /[.!?:;\n"“(•*#|-]\s*$/.test(before);
    const line = text.slice(text.lastIndexOf('\n', m.index - 1) + 1).split('\n', 1)[0]!, heading = !/\p{Ll}/u.test(line) || /^#/.test(line);
    while (parts.length && (plain(parts[0]!) || (starts && parts.length > 1 && small.has(parts[0]!.toLowerCase())))) parts = parts.slice(1);
    while (parts.length && (plain(parts.at(-1)!.replace(/['’]s$/, '')) || /^\p{Ll}|^&$/u.test(parts.at(-1)!))) parts.pop();
    const value = parts.join(' ').replace(/['’]s$/, ''), one = parts.length === 1;
    if (value.replace(/[^\p{L}]/gu, '').length < 2 || (one && small.has(value.toLowerCase()))) continue;
    // Alone on its line, as in a signature or "Hana,".
    const alone = one && line.replace(/,\s*$/, '').trim() === value && !heading;
    // Short capitals are nearly always ordinary, as in PIN or ACAS, so they are only pointed out.
    if (one && !alone && /^\p{Lu}{2,5}$/u.test(value)) maybe.add(value);
    // Every word is an everyday one, as in Retail or First aid. The small model decides whether it is a name.
    else if (!parts.some(unusual) && !alone) maybe.add(value);
    else if ((heading || (one && starts && parts[0] === m[0] && !alone) || (starts && /^[ \t]*:/.test(after))) && !(parts.some(unusual) && !/^[ \t]*:/.test(after))) maybe.add(value); else names.add(value);
  }
  return { names: [...names].map(value => ({ kind: 'name', value })), maybe: [...maybe].filter(v => !names.has(v)) };
}

/** Whether a question is about health. The details it asks about are hidden at first, so the page then asks the person whether to show them. */
export const aboutHealth = (asks: readonly string[]): boolean => asks.some(a => healthWords(a).length > 0 || /(?<!\p{L})(?:health|medic\p{L}*|drugs?|dos(?:e|es|age)|symptoms?|allerg\p{L}*|diet\p{L}*|injur\p{L}*|ill(?:ness)?|treatments?|conditions? (?:does|do|is|are|has)|diagnos\p{L}*|referred|referral|first aid|doctor|nurse|hospital|clinic|vet|exercises?|side effects?|test results?|surgery|(?:an|the|her|his|my|their) operation|tablets|therap(?:y|ist)|scans?|wounds?|infections?|drinking|swell\p{L}*|pregnan\p{L}*|disab\p{L}*|counsell?(?:ing|or))(?!\p{L})/iu.test(a));
const MORE_PHONES = /\(\d{3,5}\)[ .-]?\d{3,8}(?:[ .-]?\d{2,4})?(?!\d)/g;

const words = (s: string) => s.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
/** Text that already looks like one of our labels is changed, so it can't be taken for one. */
const LOOKALIKE = /\[(\p{L}+ \d+)\]/gu;

export function prepare(raw: string): string { return clean(raw).replace(LOOKALIKE, '($1)') }

/** An amount or a row of figures is not a phone number, although its digits can look like one. */
/** The date that an exported chat puts before every message. */
const stamp = (text: string, v: string) => new RegExp(`^\\[?${v.replace(/[\\^$.*+?()[\]{}|/]/g, '\\$&')},? \\d{1,2}:\\d\\d`, 'mu').test(text);
const figures = (v: string) => /^\d{4}-\d\d-\d\d/.test(v) || / {2}|,/.test(v) || (/\.\d{2}(?!\d)/.test(v) && (v.match(/\./g)?.length ?? 0) < 3);
const BIRTH = /(?<!\p{L})(?:birth|birthday|born|dob|d\.o\.b)(?!\p{L})/iu, DAY = /^(?:\d{1,2}[./-]\d{1,2}[./-](?:\d{4}|\d{2})|\d{4}-\d{2}-\d{2}|\d{1,2}(?:st|nd|rd|th)? \p{Lu}\p{L}{2,9},? \d{4}|\p{Lu}\p{L}{2,9} \d{1,2},? \d{4})$/u;
/** A file that mentions a birth date has every full date taken for one. A hearing or a deadline is needed for the answer, so a recent date is kept unless it stands near the word. */
function ordinaryDate(text: string, value: string): boolean {
  if (!DAY.test(value)) return false;
  const year = (v: string) => Number(/\d{4}/.exec(v)?.[0] ?? 0), newest = Math.max(0, ...(text.match(/(?<!\d)20\d\d(?!\d)/g) ?? []).map(Number));
  if (!year(value) || year(value) < newest - 2) return false;
  for (let at = text.indexOf(value); at >= 0; at = text.indexOf(value, at + 1)) if (BIRTH.test(text.slice(Math.max(0, at - 40), at + value.length + 12))) return false;
  return true;
}
/**
 * Whether calm() is used. It shows words that are hidden today, so it stays off until the person who owns Halfdoor has decided.
 */
export const CALM_ON = false;
/** A guess at a name is dropped when the model trained for Halfdoor read every place it stands in and gave it less than this. */
const CALM = 0.1;
/** The guessed names of a whole document that are ordinary words, by the marks of that model. `read` is which parts it read, if not all: a name that also stands elsewhere stays hidden. */
export function calm(text: string, marks: readonly Mark[], read?: readonly (readonly [number, number])[]): Set<string> {
  const own = marks.filter(m => m.own && m.score >= CALM), out = new Set<string>();
  for (const { value } of guessNames(text).names) {
    let clear = true;
    for (let at = text.indexOf(value); clear && at >= 0; at = text.indexOf(value, at + 1)) clear = (!read || read.some(([s, e]) => at >= s && at + value.length <= e)) && !own.some(m => m.start < at + value.length && at < m.end);
    if (clear) out.add(value);
  }
  return out;
}
/** What the rules find in a whole file. The file says more about a name than a few lines do, so this is then looked for in the lines. */
export function gather(text: string, calm?: ReadonlySet<string>): Secret[] {
  const names = guessNames(text).names.filter(n => !calm?.has(n.value));
  const ours = spot(text);
  // A date in a birth date column stays hidden, so what our own rules found isn't weighed again.
  return [...ours, ...initials(text, [...names, ...ours]), ...[...patternSecrets(text), ...[...text.matchAll(MORE_PHONES)].map(m => ({ kind: 'phone' as const, value: m[0] })), ...names, ...inSmallLetters(names)]
    .filter(s => !(s.kind === 'phone' && figures(s.value)) && !(s.kind === 'id' && (ordinaryDate(text, s.value) || stamp(text, s.value))))];
}

/** The small model sometimes runs from the end of one line into the name that starts the next, as in "by the 12th / mark h". Each line then counts alone. */
const oneLine = (d: Secret): Secret[] => d.kind !== 'name' || !d.value.includes('\n') ? [d] : d.value.split('\n').map(v => v.trim()).filter(v => /\p{L}{2}/u.test(v) && !/^(?:the |on |by )?\d{1,2}(?:st|nd|rd|th)$/iu.test(v)).map(value => ({ kind: d.kind, value }));

/** One capital letter that stands for a person, where it is a word of its own. */
const letter = (text: string, value: string) => /^\p{Lu}$/u.test(value) ? [...text.matchAll(new RegExp(`(?<![\\p{L}\\p{N}'’&/+-])${value}(?![\\p{L}\\p{N}&/+-])`, 'gu'))].map(m => ({ start: m.index, end: m.index + 1 })) : [];

/** The places of an ordinary word that the model marked, known by what stands around them. */
function marked(text: string, { value, near: [before, after] = ['', ''] }: Secret): { start: number; end: number }[] {
  const out = [], whole = before + value + after;
  for (let at = text.indexOf(whole); at >= 0; at = text.indexOf(whole, at + 1)) {
    const start = at + before.length, end = start + value.length, edge = (n: number) => n < 0 || n >= text.length || text[n] === '\n';
    // Less than 16 characters means that the line starts or ends there.
    if ((before.length === 16 || edge(at - 1)) && (after.length === 16 || edge(at + whole.length))) out.push({ start, end });
  }
  return out;
}

/** "Oct" in "finished chemo in Oct" says nothing by itself, and hiding it takes the month out of every date. */
const CALENDAR = /^(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?|(?:mon|tues?|wed(?:nes)?|thu(?:rs)?|fri|sat(?:ur)?|sun)(?:day)?)$/iu;

/** Splits text into plain pieces and private details. `text` must come from prepare(). */
export function pieces(text: string, { groups, words: own, shown, found = [], calm }: Choices): Piece[] {
  const secrets = new Map<string, Secret>(), worth = (d: Secret) => !((d.kind === 'name' || d.kind === 'organisation' || d.kind === 'address') && !d.sure && noDetail(d.value)) && !(d.kind === 'health' && CALENDAR.test(d.value)), here = found.filter(s => s.near && worth(s));
  const guess = guessNames(text);
  if (calm) guess.maybe.push(...guess.names.filter(n => calm.has(n.value)).map(n => n.value));
  for (const s of [...found.filter(s => !s.near), ...gather(text, calm)].flatMap(oneLine).filter(worth).map(d => d.kind === 'name' ? { ...d, value: d.value.replace(/['’]s$/, '') } : d).sort((a, b) => b.value.length - a.value.length)) {
    const key = words(s.value).join(' ');
    // "Anand" and "anand" are one name. Looking for the small letters finds both.
    if (key && (!secrets.has(key) || (/^\p{Lu}/u.test(secrets.get(key)!.value) && /^\p{Ll}/u.test(s.value)))) secrets.set(key, s);
  }
  // "Ms Abara" and "Hana Abara" are one person, unless two longer names could both be meant.
  const home = new Map<string, string>(), holding = new Map<string, { key: string; words: Set<string>; length: number }[]>();
  // Every name under each of its words, because comparing all names with each other took minutes in a long document.
  for (const [key, s] of secrets) if (s.kind === 'name') {
    const all = key.split(' '), name = { key, words: new Set(all), length: all.length };
    for (const w of name.words) { const list = holding.get(w); if (list) list.push(name); else holding.set(w, [name]) }
  }
  for (const [key, s] of secrets) {
    if (s.kind !== 'name') continue;
    const mine = key.split(' ').filter(w => !NOT_NAMES.has(w));
    if (!mine.length) continue;
    const fits = holding.get(mine[0]!)!.filter(o => o.key !== key && !home.has(o.key) && o.length > mine.length && mine.every(w => o.words.has(w)));
    if (fits.length === 1) home.set(key, fits[0]!.key);
  }
  const spans: { start: number; end: number; kind: Kind; key: string }[] = [];
  for (const [key, s] of secrets) {
    const group = GROUP[s.kind];
    if (group && !groups.has(group)) continue;
    for (const p of s.value.length === 1 ? letter(text, s.value) : locate(text, s)) spans.push({ ...p, kind: shownKind(s), key: home.get(key) ?? key });
  }
  for (const s of here) if (!GROUP[s.kind] || groups.has(GROUP[s.kind]!)) for (const p of marked(text, s)) spans.push({ ...p, kind: s.kind, key: home.get(words(s.value).join(' ')) ?? words(s.value).join(' ') });
  for (const e of finder({ dates: groups.has('dates'), amounts: groups.has('amounts'), words: [...own], source: text })(text)) spans.push({ start: e.start, end: e.end, kind: e.kind, key: `${e.kind}:${e.key}` });
  for (const p of loose(text)) if (groups.has(GROUP[p.kind]!)) spans.push({ ...p, key: `${p.kind}:${words(text.slice(p.start, p.end)).join(' ')}` });
  // The person's own words win over a guess. After that the longest wins, as in the desktop version.
  spans.sort((a, b) => a.start - b.start || b.end - a.end);
  const merged: typeof spans = [];
  for (const p of spans) {
    const last = merged.at(-1);
    if (last && p.start < last.end) { if (p.kind === 'hidden' || shown.has(last.key)) { last.key = p.key; last.kind = p.kind } last.end = Math.max(last.end, p.end) } else merged.push({ ...p });
  }
  const maybe: { start: number; end: number }[] = [];
  if (groups.has('names')) for (const value of guess.maybe) for (const p of locate(text, { kind: 'other', value })) if (/^\p{Lu}/u.test(text.slice(p.start, p.end))) maybe.push(p);
  maybe.sort((a, b) => a.start - b.start || b.end - a.end);
  const out: Piece[] = [], labels = new Map<string, string>(), count = new Map<string, number>();
  let at = 0;
  const rest = (to: number) => {
    for (const m of maybe) if (m.start >= at && m.end <= to) {
      if (m.start > at) out.push({ text: text.slice(at, m.start) });
      out.push({ text: text.slice(m.start, m.end), maybe: true }); at = m.end;
    }
    if (to > at) out.push({ text: text.slice(at, to) });
  };
  for (const p of merged) {
    rest(p.start);
    let label = labels.get(p.key);
    if (!label) { const n = (count.get(p.kind) ?? 0) + 1; count.set(p.kind, n); labels.set(p.key, label = `[${labelWord(p.kind)} ${n}]`) }
    out.push({ text: text.slice(p.start, p.end), key: p.key, label, hidden: !shown.has(p.key) });
    at = p.end;
  }
  rest(text.length);
  return out;
}

export const result = (list: readonly Piece[]): string => list.map(p => p.hidden ? p.label! : p.text).join('');

/** Puts the real details back into Claude's answer. The fullest way a detail was written is used each time. */
export function fillBack(answer: string, list: readonly Piece[]): { text: string; missing: string[] } {
  const real = new Map<string, string>(), missing = new Set<string>();
  for (const p of list) if (p.hidden && p.text.length > (real.get(p.label!) ?? '').length) real.set(p.label!, p.text);
  const text = answer.replace(/\[(?:name|organi[sz]ation|address|email|phone|account|id|number|link|health|code|other|date|amount|hidden) \d+\]/g, l => { const r = real.get(l); if (r === undefined) missing.add(l); return r ?? l });
  return { text, missing: [...missing] };
}
