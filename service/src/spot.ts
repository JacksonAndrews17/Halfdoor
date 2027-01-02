/**
 * Rules for what the small model misses most: numbers in tables, the end of a card number, and names written in small
 * letters in chats and short emails. Chosen on bench/sets/first and second. They only ever add hiding.
 */
import { COMMON_WORDS } from '../../src/private/common-words.ts';
import type { Secret } from '../../src/private/redact.ts';
import type { Kind } from '../../src/private/types.ts';

const ordinary = (w: string) => COMMON_WORDS.has(w.toLowerCase().replace(/['’]s?$/, ''));
/** A word that is hardly ever anything but a name, a place or a product. */
export const unusual = (w: string): boolean => /^\p{L}[\p{L}\p{M}'’-]+$/u.test(w) && !ordinary(w) && !w.split(/[-'’]/).every(ordinary);

// What a column holds, from its heading.
const COLUMN: [RegExp, Kind][] = [
  [/e-?mail/i, 'email'], [/phone|mobile|(?:^|\W)(?:tel|cell|fax)(?:$|\W)/i, 'phone'],
  [/card|account|acct|iban|sort.?code|bank|routing/i, 'account'], [/user.?name|login|handle/i, 'name'],
  [/birth|(?:^|\W|_)dob(?:$|\W|_)|passport|licen[cs]e|national|insurance|ssn|nhs|(?:^|\W|_)(?:id|ref|reference|mrn|plate)(?:$|\W|_)|(?:customer|client|patient|member|employee|staff|policy|claim|case|invoice|order).?(?:no|number)/i, 'id'],
  [/address|street|post.?code|zip|town|city|lives|suburb|village/i, 'address'],
  [/(?:^|\W|_)(?:last|first|given|family|maiden)(?:$|\W|_)|(?:^|\W|_)(?:name|who|surname|customer|client|patient|tenant|employee|contact|guest|member|attendee|owner|guardian|parent|pupil|student)(?:$|\W|_)/i, 'name'],
];
const HOME = /^(?:room|rm|flat|unit|apartment|apt|bed|plot|house|door|cabin)(?: ?(?:no|number|#)\.?)?$/i;
/** The cells of one row. Commas inside quotes don't split. */
const cells = (line: string, by: string): string[] => by === ',' ? [...line.matchAll(/(?:^|,)(?:"((?:[^"]|"")*)"|([^,]*))/g)].map(m => (m[1] ?? m[2] ?? '').trim()) : line.replace(/^\||\|$/g, '').split(by).map(c => c.trim());
const EMPTY = /^(?:yes|no|none|nil|n\/?a|tbc|tba|unknown|total|pending|same|as above|all|various)$/i;
/** A cell made only of these says what somebody is, not who, as under "Who pays". None of them is a usual surname. */
const ROLE = new Set(('the a our your my and or of & me us we you them both either neither everyone nobody someone shared split half self internal external '
  + 'landlord landlords landlady tenant tenants lodger leaseholder freeholder leasehold freehold client clients customer customers supplier suppliers contractor contractors subcontractor employer employee employees owner owners buyer seller vendor purchaser agent agents letting lettings managing housing association '
  + 'insurer insurance council company manager management staff office school bank plumber electrician cleaner gardener caretaker parent parents guest guests member members committee team department').split(' '));
const role = (v: string) => { const w = v.toLowerCase().match(/[\p{L}\p{N}&'’-]+/gu) ?? []; return w.length > 0 && w.every(x => ROLE.has(x)) };
/** "Bell, Harmony" is Harmony Bell, and either half can turn up alone. */
const turned = (v: string): Secret[] => { const m = /^(\p{Lu}[\p{L}'’-]+), ?(\p{Lu}[\p{L}'’-]+)/u.exec(v); return m ? [`${m[2]} ${m[1]}`, m[1]!, m[2]!].map(value => ({ kind: 'name', value })) : [] };
function tables(text: string): Secret[] {
  const out: Secret[] = [], lines = text.split('\n');
  for (let i = 0; i < lines.length; i++) for (const by of ['\t', '|', ';', ',']) {
    const head = cells(lines[i]!, by);
    if (head.length < 3 || head.some(h => h.length > 40 || /\d{3}/.test(h))) continue;
    let end = i + 1;
    while (end < lines.length && lines[end]!.trim() && cells(lines[end]!, by).length === head.length) end++;
    if (end - i < 3) continue;
    const kinds = head.map(h => COLUMN.find(([re]) => re.test(h))?.[1]);
    // "1 (front, big)" in a list of tenants says where somebody lives. Without people in the table a room is only a room.
    if (kinds.includes('name')) head.forEach((h, c) => { if (HOME.test(h.replace(/[*_]/g, ''))) kinds[c] = 'address' });
    for (const row of lines.slice(i + 1, end)) cells(row, by).forEach((value, c) => { const kind = kinds[c]; if (kind && !(kind === 'id' && /^(?:\d{1,4}[./-]){1,2}\d{2,4}$|^\d{1,2} \p{L}{3,9} \d{4}$/u.test(value) && !/birth|dob|born/i.test(head[c]!)) && value.length > 1 && /[\p{L}\p{N}]/u.test(value) && !EMPTY.test(value) && !(kind === 'name' && role(value)) && (!ordinary(value) || (/^\p{Lu}/u.test(value) && (kind === 'name' || kind === 'address')))) { out.push({ kind, value }); if (kind === 'name') out.push(...turned(value)) } });
    i = end - 1; break;
  }
  return out;
}

const MONTHS = 'January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sept?|Oct|Nov|Dec';
const NUMBERS: [RegExp, Kind][] = [
  // A birth date, however it is written: "born 2012", "born on the 2nd of February 1938", "born on Friday 13th".
  [new RegExp(`(?<=(?<!\\p{L})(?:born|birth|birthday|dob|d\\.o\\.b\\.?)(?: date)?(?: is| was|:|,)?(?: in \\p{Lu}[\\p{L}'’-]+(?: \\p{Lu}[\\p{L}'’-]+)?,?)?(?: on| in)?(?: the)? )(?:(?:mon|tues|wednes|thurs|fri|satur|sun)day,? )?(?:\\d{1,2}(?:st|nd|rd|th)?(?:(?: of)? (?:${MONTHS})(?:,? \\d{4})?)?|(?:${MONTHS}) \\d{1,2}(?:st|nd|rd|th)?(?:,? \\d{4})?|(?:${MONTHS}) \\d{4}|(?:19|20)\\d\\d)(?![\\p{L}\\p{N}/-])(?! (?:weeks?|days?|months?|minutes?))`, 'giu'), 'id'],
  [/(?<![\d.])(?:\d{1,3}\.){3}\d{1,3}(?![\d.])/g, 'id'],
  [/(?<=\b(?:pass ?word|pass ?phrase|safe word)\b[^\n.?!]{0,20}?(?: is|:) )(?!(?:the|a|an|not|in|on|same|required|needed|wrong)\b)[\p{L}\p{N}!#$%&*_-]{3,20}/giu, 'code'],
  [/(?<![\p{L}\p{N}])[A-Z]{2,5} \d{2,4}\/\d{3,8}(?![\p{L}\p{N}])/gu, 'id'],
  [/(?<=\b(?:card|account|acct|a\/c)\b[^.\d]{0,24}\b(?:ending|ends|last (?:four|4))\b[^.\d]{0,12})\d{3,5}(?!\d)/giu, 'account'],
  [/(?<=\bending (?:in )?)\d{4}(?!\d)|(?<=[*•xX]{2,} ?)\d{3,5}(?!\d)|(?<=\bcard )\d{4}(?= )/giu, 'account'],
  [/(?<![\d-])\d{2}-\d{2}-\d{2}(?![\d-])/g, 'account'],
[/(?<!\p{L})(?:ward|room|rm|(?<!\d[ -]?)bed|cabin|berth|flat|apt|apartment|plot|locker|house no)\.?:?[ \t]{1,2}(?:number |no\.? )?\d{1,4}[a-z]?(?![\p{L}\p{N}])/giu, 'address'],
  [/(?<!\p{L})(?:unit|suite|box|no|number)\.?[ \t](?:number |no\.? )?\d{1,4}[a-z]?(?= *(?:[,;)\n!?]|\.\s|\.?$)| (?:isn|is|has|have|took|said|says|who|which|was)\b)/giu, 'address'],
  [/(?<=(?<!\p{L})(?:key ?safe|door|gate|alarm|entry|access|pass ?code|pin|password|pass ?word)(?: (?:code|number|pin))?(?: is| was|:| -)? {1,2})(?=\S*\d)[^\s,.;]{3,20}/giu, 'code'],
  [/(?<=(?<!\p{L})(?:log-?in|user ?name|user ?id|insta(?:gram)?|github|twitter|tiktok|snapchat|handle|venmo|paypal)(?: is| was|:|,)? {1,2})@?[\p{L}\p{N}][\p{L}\p{N}._-]*[\p{N}._-][\p{L}\p{N}._-]*/giu, 'name'],
  [/(?<![\p{L}\p{N}.@])@[\p{L}\p{N}_](?:[\p{L}\p{N}._-]*[\p{L}\p{N}_])?/gu, 'name'],
];
const INITIAL = /(?<!\p{L})(?:Mr|Mrs|Ms|Miss|Mx|Dr|Prof)\.? \p{Lu}\.?(?![\p{L}'’])/gu;
/** "zee.k — 14:02" above a message. */
const STAMPED = /^([^\n:—–]{1,24}?) [—–-] \d{1,2}[:.]\d{2}(?: ?[ap]m)?[ \t]*$/gimu;
const SPEAKER = /^(?:[[(]?\d{1,4}[\d/.:, -]*(?:[ap]m)?[\])]?\s*(?:-\s*)?)(?:~\s*)?([^:\n\d]{1,30}?)\s*:\s/gimu;
const AFTER = /(?<!\p{L})(?:tell|told|ask|asked|ring|call|text|get|with|about|from|hi|hey|hello|dear|morning|thanks|cheers|oh|and|uncle|aunt|auntie|aunty|cousin|nan|our|for|at|to|is|as in)[ \t]+(\p{Ll}[\p{Ll}\p{M}'’-]{1,14})(?!\p{L})/gimu;
const TITLED = /(?<!\p{L})(mr|mrs|ms|miss|mister|dr|aunty|auntie|aunt|uncle|nurse|sister|pastor|father|rabbi|imam|coach)\.? (\p{Ll}[\p{L}'’-]{2,})(?!\p{L})/gu;
const SHORTENED = /(?<!\p{L}|\p{Lu}[\p{L}'’-]* )(\p{Lu}\p{Ll}{1,14}) \p{Lu}\.(?![\p{L}\p{N}])/gu;
const NOT_FIRST = /^(?:plan|grade|class|type|vitamin|section|appendix|schedule|part|option|block|hepatitis|level|group|annex|exhibit|category|form|ward|zone|size|clause|figure|table|item|lot|stage|gate|set|team|column|party|band|unit|room|flat|building|mr|mrs|ms|miss|mx|dr|prof|and|or|the|see|question|answer|row|seat|platform|terminal|model|version|phase|tier|team|route|line|point)$/i;
/** Names that are also everyday words. With a capital letter inside a sentence they are nearly always the name. */
const WORD_NAME = /(?<![\p{L}\p{N}])(?:Will|Grace|Hope|Faith|Joy|Blessing|Sunny|April|May|June|Hunter|Mark|Rose|Lily|Daisy|Ivy|Bill|Jack|Frank|Art|Dawn|Summer|Autumn|Harmony|Melody|Honou?r|Noel|Carol|Gloria|Precious|Patience|Prudence|Mercy|Charity|Destiny|Angel|Chase|Pat|Sue|Rob|Bob|Nick|Rich|Dean|Drew|Grant|Miles|Victor|Max|Ray|Gene|Guy|Jay|Jean|Penny|Ruby|Pearl|Amber|Crystal|Olive|Holly|Heather|Iris|Violet|Ginger|Jade|Sandy|Christian|Duke|Earl|Skip|Buddy|Bear|Rocky|Lucky|Biscuit|Tank|Sky|River|Robin|Jasmine|Basil|Herb|Stu|Dale|Glen|Cliff|Clay|Reed|Wade|Lance|Marina|Trinity|Felicity|Constance|Verity|Chance|Ace|Junior|Jun|Kit|Gale|Gail|Merry|Star|Ash|Forest|Mason|Carter|Cooper|Tanner|Porter|Taylor|Parker|Baker|Cook)(?![\p{L}\p{N}-])/gu;
/** An everyday word that is also a first name. */
export const wordName = (w: string): boolean => { WORD_NAME.lastIndex = 0; return WORD_NAME.test(w[0]!.toUpperCase() + w.slice(1).toLowerCase()) };
const HELLO = /^(hi|hey|hello|dear|morning|good morning|afternoon)?[ \t]*(\p{L}[\p{L}\p{M}'’-]{1,14})[ \t]*[,!]/gimu;
const BYE = /(?:^|\n)(?:(?:many |with |kind |best |warm )*(?:thanks|thank you|regards|cheers|ta|best|love|sincerely|wishes)[^\n]{0,12}\n+)([^\n]{1,30})(?=\n|$)/giu;

/** Senders in a chat that are not a person's name. */
const NOBODY = /^(?:me|you|admin|system|customer|agent|advis[eo]r|support|operator|engineer|user|visitor|bot|assistant)$/i;
/** A word for a relative, used as that person's name: "Mum: yes" or "ask Dad". With a small letter, as in "my mum", it is left alone. */
const RELATIVE = /(?<![\p{L}\p{N}'’-])(?:M[uoa]m(?:my|m?a)?|Mother|Dad(?:dy|a)?|Father|Papa|Pops|Nan(?:a|na|ny|i|u)?|Gran(?:ny|ma|dma|dad|ddad|dpa|dpop|dmother|dfather)?|Gramps|Aunt(?:ie|y)?|Uncle|Amma|Ammi|Appa|Abba|Abbu|Baba|Dadi|Oma|Opa|Nonna|Nonno|Abuel[ao]|T[ií][ao]|Yiayia|Pappou|Babcia|Dziadek|Babushka|Maman|Mamie|Papi|Papy|Mamá|Papá|Mutti|Vati|Halmoni|Didi|Bhai(?:ya)?|Nain|Taid|Koro|Seanmháthair|Lola|Lolo|Bibi|Babu|Sis)(?![\p{L}\p{N}-])(?!['’]?s? (?:Day|Nature|Christmas|Superior|tongue|bread|flat|annexe?|pig)(?!\p{L})|['’]s the word)/gu;
function smallNames(text: string): Secret[] {
  const out = new Set<string>(), speakers = [...text.matchAll(SPEAKER), ...text.matchAll(STAMPED)].map(m => m[1]!.replace(/[^\p{L}\p{M}'’ .-]/gu, '').trim()).filter(Boolean);
  const chat = speakers.length >= 4 && new Set(speakers).size < speakers.length;
  if (chat) {
    for (const s of speakers) if (!NOBODY.test(s)) { out.add(s); for (const w of s.split(/\s+/)) if (w.length > 2 && unusual(w)) out.add(w.toLowerCase()) }
    for (const m of text.matchAll(AFTER)) { const w = m[1]!.replace(/['’]s$/, ''); if (unusual(w)) out.add(w) }
  }
  for (const m of text.matchAll(HELLO)) { const w = m[2]!; if (unusual(w) || (m[1] && !/^(?:all|there|team|everyone|everybody|both|folks|sir|sirs|madam|again|guys|class|parents?|parent|customer|tenant|resident|colleagues?|friends?|neighbou?rs?|to|from)$/i.test(w))) out.add(w) }
  for (const m of text.matchAll(BYE)) { const w = m[1]!.trim(); if (/^\p{L}[\p{L}\p{M}'’. -]*$/u.test(w) && w.split(/\s+/).length < 4 && w.split(/\s+/).some(unusual)) out.add(w) }
  for (const m of text.matchAll(INITIAL)) out.add(m[0]);
  for (const m of text.matchAll(TITLED)) if (!ordinary(m[2]!) || /^mr|^mister|^dr/i.test(m[1]!)) out.add(m[0]).add(m[2]!);
  for (const m of text.matchAll(SHORTENED)) if (!NOT_FIRST.test(m[1]!)) out.add(m[0]).add(m[1]!);
  for (const m of text.matchAll(WORD_NAME)) {
    const before = text.slice(Math.max(0, m.index - 3), m.index), after = text.slice(m.index + m[0].length, m.index + m[0].length + 24), month = /^(?:April|May|June)$/.test(m[0]);
    const starts = m.index === 0 || /[.!?:;\n"“(•*#|-]\s*$/.test(before), acts = /^(?:['’]s\b| (?:is|was|has|had|said|says|asked|told|wants?|went|came|got|does|did|did ?n['’]t|can['’]t|and \p{Lu}\p{Ll}))/u.test(after);
    if (month ? acts && !/^ (?:is|was|and)/.test(after) : !starts || acts) out.add(m[0]);
  }
  return [...out].map(value => ({ kind: 'name', value }));
}
/** A name found anywhere is hidden in small letters too, if it isn't also an everyday word. */
export const inSmallLetters = (names: readonly Secret[]): Secret[] => [...new Set(names.filter(n => n.kind === 'name').flatMap(n => n.value.split(/[\s-]+/)).filter(w => w.length > 2 && /^\p{Lu}/u.test(w) && unusual(w)).map(w => w.toLowerCase()))].map(value => ({ kind: 'name', value }));

const FIRST = '(?!(?:The|A|An|Our|My|Your|This|That|Open|Full|No|On|In|At|Each|Every|Any|Whole|New|Next|Last|First|Front|Back)\\b)';
const STREET = new RegExp(`(?<!\\p{L})(?:(?:\\p{Lu}[\\p{L}'’-]+ ){1,3}(?:Street|St|Road|Rd|Avenue|Ave|Lane|Ln|Drive|Close|Court|Crescent|Terrace|Place|Square|Gardens|Grove|Mews|Row|Walk|Way|Hill|Green|Park|Boulevard|Blvd|Approach|Parade|Quay|Wharf|Bank)|${FIRST}(?:\\p{Lu}[\\p{L}'’-]+ ){1,3}(?:Field|Farm|Cottages?|House|Barn|Lodge|Villas?|Meadow|Mill|Bridge|Halls?|Heights|Towers?|Mansions?))(?!\\p{L})`, 'gu');
/** "on pinfold street", in a message typed without capitals. */
const SMALL_STREET = /(?<=(?<!\p{L})(?:on|at|in|near|along|off|down|to|from|of|by|past|behind) )(?!(?:the|a|an|my|our|your|his|her|their|this|that|every|each|any|one|some|both|busy|main|same|next|other|wrong|right|left) )\p{Ll}[\p{Ll}'’-]+(?: \p{Ll}[\p{Ll}'’-]+)? (?:street|road|rd|avenue|ave|lane|drive|close|crescent|terrace|gardens|grove|mews|hill|park|cottages)(?!\p{L})/gu;
/** "Grace Chapel": everyday words, and still one place that somebody goes to. */
const PLACE = new RegExp(`(?<!\\p{L})${FIRST}(?:\\p{Lu}[\\p{L}'’.-]+ ){1,4}(?:Chapel|Church|Mosque|Temple|Synagogue|School|Academy|College|Nursery|Surgery|Clinic|Hospital|Hospice|Pharmacy|Dental|Vets?|Practice|Library|Gym|Club|Choir|Trust|Lettings|Properties|Solicitors|Builders|Plumbing|Motors|Garage|Caf[eé]|Bakery|Salon)(?!\\p{L})`, 'gu');
/** "don't let mum see this": with no "my" or "the" before it, the word is somebody's name, also in small letters. */
const SMALL_RELATIVE = /(?<![\p{L}\p{N}'’-])(?<!(?:^|[^\p{L}])(?:my|your|ur|his|her|our|their|the|a|an|this|that|every|each|any|some|no|new|single|one|other|first|step|host|foster|working|another|be|being|of|as|for|or|\p{L}+['’]s|\p{L}+s['’])[ \t](?:\p{L}+[ \t])?)(?:mum|mom|mam|mummy|mommy|mama|dad|daddy|papa|nana|granny|grandma|grandad|granddad|grandpa|baba|amma)(?![\p{L}\p{N}-])(?! (?:of|friends?|bod|jokes?|jeans|group|van)(?!\p{L}))/giu;
const DATE = `(?:\\d{1,2}(?:st|nd|rd|th)?(?: of)? (?:${MONTHS})|(?:${MONTHS})\\.? \\d{1,2}(?:st|nd|rd|th)?)(?![\\p{L}\\p{N}])`;
/** "My birthday is still 2nd February", and who turns how old. */
const PASSING = [new RegExp(`(?<=(?<!\\p{L})(?:birthday|bday|b-day)(?!\\p{L})[^\\n.!?\\d]{0,24}(?<!\\p{L}))${DATE}`, 'giu'), new RegExp(`(?<![\\p{L}\\p{N}])${DATE}(?=[^\\n.!?\\d]{0,16}(?<!\\p{L})(?:birthday|bday|b-day)(?!\\p{L}))`, 'giu'), new RegExp(`(?<=(?<!\\p{L})(?:turn(?:s|ed|ing)?|he['’]?s|she['’]?s|will be|(?:he|she|i|who) (?:is|was|be)|i['’]?m) |\\p{L}, )\\d{1,3}(?= (?:in|on|this|next) (?:the )?(?:${MONTHS}|\\d{1,2}))`, 'giu')];
/** The dates in a list of birthdays. The list ends at an empty line. */
function birthdays(text: string): { start: number; end: number; kind: Kind }[] {
  const out: { start: number; end: number; kind: Kind }[] = [];
  for (const m of text.matchAll(/^[^\n]{0,60}(?<!\p{L})(?:(?:birth|b-?)days|(?:birth|b-?)day (?:list|dates?|calendar))(?!\p{L})[^\n]{0,60}\n+((?:[^\n]*\S[^\n]*(?:\n|$)){1,40})/gimu)) {
    const from = m.index + m[0].length - m[1]!.length;
    for (const d of m[1]!.matchAll(new RegExp(`(?<![\\p{L}\\p{N}])${DATE}`, 'giu'))) out.push({ start: from + d.index, end: from + d.index + d[0].length, kind: 'id' });
  }
  return out;
}

/**
 * Places in the text, for what has no shape of its own: one capital letter that stands for a person, and a bare number of
 * four digits or more that is not a year, an amount or a measure. Nobody can tell what such a number is, so it is hidden.
 */
export function loose(text: string): { start: number; end: number; kind: Kind }[] {
  const out: { start: number; end: number; kind: Kind }[] = [], add = (re: RegExp, kind: Kind) => { for (const m of text.matchAll(re)) out.push({ start: m.index, end: m.index + m[0].length, kind }) };
  add(/(?<![\p{L}\p{N}.'’&/£$€(-])(?<!(?:[Pp]lan|[Gg]rade|[Cc]lass|[Tt]ype|[Vv]itamin|[Ss]ection|[Aa]ppendix|[Ss]chedule|[Pp]art|[Oo]ption|[Bb]lock|[Hh]epatitis|[Ll]evel|[Gg]roup|[Aa]nnex|[Ee]xhibit|[Cc]ategory|[Ff]orm|[Ww]ard|[Zz]one|[Ss]ize|[Cc]lause|[Ff]igure|[Tt]able|[Ii]tem|[Ll]ot|[Ss]tage|[Gg]ate|[Ss]et|[Tt]eam|[Cc]olumn|[Pp]arty|[Bb]and|°) )(?:[B-HJ-MO-QS-XZ]\.?|[NRY]\.)(?![\p{L}\p{N}'’&/=+)-])/gu, 'name');
  add(/(?<![\p{L}\p{N}.])(?:\p{Lu}\. ?){2,3}(?![\p{L}\p{N}])(?<!U\.K\.|U\.S\.|P\.S\.|A\.M\.|P\.M\.|N\.B\.|E\.U\.)/gu, 'name');
  add(/(?<![\p{L}\p{N}£$€.,:/-])(?!(?:19|20)\d\d(?!\d))\d{4,}(?![\p{L}\p{N}%]|[.,:]\d| ?(?:hours?|miles?|metres?|meters?|km|kg|g|mg|ml|kWh|words|people|units|steps|calories|kcal|sq|pounds|dollars|euros|days|copies|pieces|shares|options|per)(?!\p{L}))/giu, 'number');
  add(/(?<![\p{L}\p{N}£$€.,:/-])\d{1,6}\/\d{3,8}(?:\/\d{2,4})?(?![\p{L}\p{N}/])/gu, 'id');
  // Short references such as B17, TPO 114 or #52. Paper sizes, quarters and the like are left alone.
  add(/(?<![\p{L}\p{N}£$€.'’-])(?!(?:A[3-6]|Q[1-4]|H[12]|G[78]|CO2|MP3|MP4|USB|PM|AM|BST|GMT|UTC|EST|PST|GBP|USD|EUR|INR|AUD|CAD|RS|AD|BC|TV|PDF|ISO|COVID|WW[12])(?!\p{L}))[A-Z]{1,4}[ -]?\d{2,4}(?: \d{3,4})*(?![\p{L}\p{N}%]|[.,:]\d)/gu, 'id');
  // Booking codes and serials: capitals and digits mixed, as in QX7M2L.
  add(/(?<![\p{L}\p{N}£$€.'’-])(?=[A-Z\d]*[A-Z])(?=[A-Z\d]*\d)(?!\d+(?:ST|ND|RD|TH|AM|PM|KG|G|MG|ML|KM|M|CM|MM|GB|MB|TB|KWH|W|V|A|HZ|K|BN|X|D|P)(?![A-Z\d]))[A-Z\d]{5,20}(?![\p{L}\p{N}])/gu, 'id');
  add(/(?<![\p{N}.])\d{2,6}(?:\.\d{2,6}){2,4}(?![\p{N}])(?<!\d\d\.\d\d\.(?:\d\d|\d{4}))/gu, 'number');
  add(/#\d{1,6}(?!\p{N})/gu, 'id');
  add(RELATIVE, 'name');
  add(SMALL_RELATIVE, 'name');
  for (const re of PASSING) add(re, 'id');
  out.push(...birthdays(text));
  // One letter on a line of its own is how somebody signs.
  add(/(?<=\n[ \t]*)\p{Lu}(?=\.?(?: ?x+)?[ \t]*(?:\n|$))/gu, 'name');
  add(/(?<=(?<![\p{L}\p{N}])(?:[Uu]ncle|[Aa]unt(?:ie|y)?|[Cc]ousin|[Ss]ister|[Bb]rother|[Nn]ana?|[Gg]ran(?:dad|dma|ny)?|[Tt][ií][ao]) )\p{Lu}\p{Ll}+(?![\p{L}\p{N}])/gu, 'name');
  // A birth date with spaces in it, as in "DOB 5 / 2 / 2010".
  add(/(?<=(?<!\p{L})(?:dob|d\.o\.b\.?|born|birth|birthday)(?!\p{L})[^\n\d]{0,20})\d{1,4} ?[-/.] ?\d{1,2} ?[-/.] ?\d{2,4}(?!\d)/giu, 'id');
  // Whoever writes in a chat is a person, also when the name is an ordinary word.
  const turns = [...text.matchAll(SPEAKER), ...text.matchAll(STAMPED)];
  if (turns.length >= 4 && new Set(turns.map(m => m[1])).size < turns.length) for (const m of turns) {
    const from = m.index + m[0].indexOf(m[1]!), who = m[1]!.trim();
    if (!NOBODY.test(who)) out.push({ start: from, end: from + who.length, kind: 'name' });
  }
  add(/(?<![\p{L}\p{N}])(?:[Nn]o|[Nn]umber)\.? ?\d{1,4}[a-z]?(?![\p{L}\p{N}%]|[.,:]\d| (?:of|more|longer|hours?|days?|weeks?|minutes?)(?!\p{L}))/gu, 'address');
  return out;
}
/** Who wrote each entry of a log, as in "12/10 0900 MR  Pulled strainer" or "DK/MR". Two entries or more must look like that. */
const LOG = /^[ \t]*\d{1,4}[./-]\d{1,2}(?:[./-]\d{2,4})?,?[ \t]+(?:\d{1,2}[:.]?\d{2}(?:[ \t]?[ap]m)?,?[ \t]+)(\p{Lu}{2,3}(?:\/\p{Lu}{2,3})*)[ \t]{1,}(?=\p{L})/gmu;
/** Both sides of a match, as in "Marsh Lane v Copperfield" or "Old Station  3 - 5  Hartswell". A side is often an ordinary word or a place. */
const SIDE = "\\p{Lu}[\\p{L}'’.&-]+(?: \\p{Lu}[\\p{L}'’.&-]+){0,3}", MATCHES = [new RegExp(`(?<![\\p{L}\\p{N}])(${SIDE}) (?:v|vs)\\.? (${SIDE})`, 'gu'), new RegExp(`^[ \\t]*(${SIDE})[ \\t]+\\d{1,3}[ \\t]*[-–][ \\t]*\\d{1,3}[ \\t]+(${SIDE})[ \\t]*$`, 'gmu')];
const turns = (text: string): Secret[] => {
  const log = [...text.matchAll(LOG)].map(m => m[1]!);
  return [...(log.length > 1 ? log.flatMap(w => w.split('/')).map(value => ({ kind: 'name' as const, value })) : []), ...MATCHES.flatMap(re => [...text.matchAll(re)].flatMap(m => [m[1]!, m[2]!])).map(value => ({ kind: 'organisation' as const, value }))];
};
export const spot = (text: string): Secret[] => [...tables(text), ...[STREET, SMALL_STREET].flatMap(re => [...text.matchAll(re)].map(m => ({ kind: 'address' as const, value: m[0] }))), ...[...text.matchAll(PLACE)].map(m => ({ kind: 'organisation' as const, value: m[0] })), ...NUMBERS.flatMap(([re, kind]) => [...text.matchAll(re)].map(m => ({ kind, value: m[0].trim() }))), ...smallNames(text), ...turns(text)];

/** Letters that stand for a person whose name is in the file, as in "signed: NC". */
export const initials = (text: string, names: readonly Secret[]): Secret[] => {
  const all = new Set(names.filter(n => n.kind === 'name').map(n => n.value.split(/[\s-]+/).filter(w => /^\p{L}/u.test(w)).map(w => w[0]!.toUpperCase()).join('')).filter(v => v.length > 1 && v.length < 5));
  return [...new Set(text.match(/(?<![\p{L}\p{N}])\p{Lu}{2,4}(?![\p{L}\p{N}])/gu) ?? [])].filter(v => all.has(v) && !ordinary(v) && !/^(?:UK|US|EU|AM|PM|PS|NB|VAT|GP|HR|IT|TV|ID|CV|PE|RE|OK)$/.test(v)).map(value => ({ kind: 'name', value }));
};
/**
 * The same text with a capital on each uncommon word, if it is typed mostly without them. The small model knows names by
 * their capitals, so it then reads this copy too. Every letter stays in its place.
 */
export function raised(text: string): string | undefined {
  const starts = [...text.matchAll(/(?:^|\n|[.!?] )[^\p{L}\n]*(\p{L})/gu)].map(m => m[1]!), low = starts.filter(c => /\p{Ll}/u.test(c)).length;
  if (low < 3 || low < starts.length * 0.35) return undefined;
  const out = text.replace(/(?<![\p{L}\p{M}@'’._/-])\p{Ll}[\p{L}\p{M}'’-]+/gu, w => unusual(w) || WORD_NAME.test(up(w)) ? (WORD_NAME.lastIndex = 0, up(w)) : w);
  return out.length === text.length && out !== text ? out : undefined;
}
const up = (w: string) => w[0]!.toUpperCase() + w.slice(1);
