import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { buildSite } from '../service/build.ts';
import { serve } from '../service/serve.ts';
import { fromLink, LINK_MINUTES, lock, matchCode, newSession, parts, toLink, unlock, validId } from '../service/src/box.ts';
import { aboutHealth, fillBack, gather, pieces, prepare, result } from '../service/src/details.ts';
import type { Choices, Group } from '../service/src/details.ts';
import { doubts, inPlace, MOST } from '../service/src/doubts.ts';
import { fromMarks } from '../src/private/specialist.ts';
import { around, choose, EACH, inParts, join as sent, MOST_LINES, offer, places, toLines, topRow, twins } from '../service/src/lines.ts';
import { createService } from '../service/src/server.ts';
import { memoryStore } from '../service/src/store.ts';
import { ask, reading, room, TOKENS } from '../service/src/chat.ts';
import { appReason, Doc, pagesOf, timeLeft } from '../service/src/work.ts';

const secret = 'a'.repeat(40), origin = 'https://example.test';
const choices: Choices = { groups: new Set(['names', 'contact', 'numbers', 'health']), words: [], shown: new Set() };

test('a link is signed, expires, and carries the question after the #', async () => {
  const now = Date.now(), s = await newSession(secret, now), { id } = parts(s);
  assert.equal(await validId(secret, id, now), 'ok');
  assert.equal(await validId(secret, id, now + LINK_MINUTES * 60_000 + 2000), 'expired');
  assert.equal(await validId('b'.repeat(40), id, now), 'bad');
  assert.equal(await validId(secret, `${id.startsWith("x") ? "y" : "x"}${id.slice(1)}`, now), 'bad');
  const url = new URL(`${origin}/${toLink(s, 'Wie lange? “Kündigung” 日本', ['Frist', '期限'])}`);
  assert.equal(url.pathname + url.search, '/');
  assert.deepEqual(fromLink(url.hash), { session: s, question: 'Wie lange? “Kündigung” 日本', look: ['Frist', '期限'] });
  assert.equal(fromLink('#nonsense~abc'), undefined);
  assert.match(await matchCode(s), /^\d{4}$/);
});

test('a locked answer opens only with its own key and under its own id', async () => {
  const a = await newSession(secret), b = await newSession(secret), data = await lock(a, 'Clause 7');
  assert.ok(!Buffer.from(data).includes('Clause'));
  assert.equal(await unlock(a, data), 'Clause 7');
  await assert.rejects(unlock(b, data));
  await assert.rejects(unlock(`${parts(b).id}.${parts(a).key}`, data));
});

test('Claude asks, the person sends, Claude collects, and it is gone when taken back', async () => {
  const { origin, close } = await serve({ dir: tmpdir() });
  const client = new Client({ name: 'test', version: '1' });
  try {
    await client.connect(new StreamableHTTPClientTransport(new URL(`${origin}/mcp`)));
    const { tools } = await client.listTools();
    assert.deepEqual(tools.map(t => t.name).sort(), ['ask_about_computer', 'ask_private_document', 'get_private_lines', 'page_status', 'suggest_models']);
    // Only the card uses this one, so chats don't offer it to Claude.
    assert.deepEqual((tools.find(t => t.name === 'page_status')!._meta as any).ui.visibility, ['app']);
    const { contents } = await client.readResource({ uri: (tools.find(t => t.name === 'ask_private_document')!._meta as any).ui.resourceUri });
    assert.equal(contents[0]!.mimeType, 'text/html;profile=mcp-app'); assert.doesNotMatch((contents[0] as { text: string }).text, /src=|href=/);
    for (const t of tools) { assert.ok(t.title); assert.equal(t.annotations?.readOnlyHint, true); assert.ok(t.description!.length < 800) }
    const call = async (name: string, args: Record<string, unknown>) => await client.callTool({ name, arguments: args }) as { isError?: boolean; structuredContent?: Record<string, string>; content: { text?: string }[] };
    const { link, session, code } = (await call('ask_private_document', { question: 'How much notice?', look_for: ['notice period'] })).structuredContent!;
    assert.deepEqual(fromLink(new URL(link!).hash), { session, question: 'How much notice?', look: ['notice period'] });
    assert.equal(await matchCode(session!), code);
    assert.equal((await call('get_private_lines', { session })).structuredContent!.status, 'nothing_yet');
    const status = async () => (await call('page_status', { id: parts(session!).id })).structuredContent;
    assert.deepEqual(await status(), { status: 'waiting' });
    const at = `${origin}/api/text/${parts(session!).id}`, put = async (from: string) => (await fetch(at, { method: 'PUT', headers: { origin: from }, body: await lock(session!, '[name 1] gives 14 days.') })).status;
    assert.equal(await put('https://elsewhere.test'), 403);
    assert.equal(await put(origin), 204);
    assert.deepEqual(await status(), { status: 'sent' });
    assert.deepEqual((({ status, lines }) => ({ status, lines }))((await call('get_private_lines', { session })).structuredContent!), { status: 'ready', lines: '[name 1] gives 14 days.' });
    const wrong = `${parts(session!).id}.${'A'.repeat(43)}`;
    assert.equal((await call('get_private_lines', { session: wrong })).isError, true);
    assert.equal((await fetch(at, { method: 'DELETE', headers: { origin } })).status, 204);
    assert.equal((await call('get_private_lines', { session })).structuredContent!.status, 'nothing_yet');
  } finally { await client.close(); await close() }
});

test('the lines show early, chosen parts are read first, and reading less is only ever asked for', () => {
  const page = (n: number) => `Page ${n}.\n${`Clause ${n} says something about the roof and the rent. `.repeat(40)}\nThe ending of page ${n} is here.`, d = new Doc(prepare(Array.from({ length: 6 }, (_, i) => page(i + 1)).join('\n\n')).trim());
  assert.ok(d.parts.length > 4);
  const spots = places(d.text, d.lines);
  d.lines.forEach((l, i) => assert.equal(d.text.slice(...spots[i]!).replace(/\s+/g, ' '), l));
  const last = d.lines.findIndex(l => l.includes('ending of page 6'));
  d.picked = new Set([last]);
  assert.equal(d.left(false), d.parts.length); assert.equal(d.left(true), 1);
  const at = d.next(false)!;
  assert.ok(d.text.slice(...d.parts[at]!).includes('ending of page 6'));
  d.read(at, [[{ start: 2, end: 6, label: 'x', score: .9 }]]);
  assert.equal(d.marks[0]!.start, d.parts[at]![0] + 2);
  assert.equal(d.next(true), undefined); assert.equal(d.next(false), 0);
  // A line added later from a part not read yet has to be read before it can be sent.
  d.picked.add(0);
  assert.equal(d.next(true), 0);
  for (let i; (i = d.next(false)) !== undefined;) d.read(i, [[]]);
  assert.equal(d.left(false), 0);
  assert.equal(pagesOf({ text: 'x' }).join(''), 'x'); assert.deepEqual(pagesOf({ text: 'a b', pages: ['a', 'b'] }), ['a', 'b']);
});

test('time left is never promised too short, and the app is suggested for the most useful reason', () => {
  assert.deepEqual([3000, 21_000, 60_000, 121_000].map(timeLeft), ['A few seconds left.', 'About 30 seconds left.', 'About a minute left.', 'About 3 minutes left.']);
  const usual = { files: 1, scanned: false, health: false, seconds: 5, times: 1 };
  assert.equal(appReason(usual).why, 'more');
  assert.deepEqual([{ health: true, files: 2 }, { files: 2 }, { scanned: true }, { seconds: 90 }, { times: 3 }].map(x => appReason({ ...usual, ...x }).why), ['health', 'many', 'scan', 'long', 'again']);
});

test('the server takes only links it made, small answers, and deletes them after ten minutes', async () => {
  let now = Date.now();
  const store = memoryStore(() => now), service = createService({ origin, secret, store, now: () => now });
  const s = await newSession(secret, now), put = async (id: string, body: Uint8Array<ArrayBuffer>) => (await service(new Request(`${origin}/api/text/${id}`, { method: 'PUT', headers: { origin }, body }))).status;
  assert.equal(await put(parts(await newSession('c'.repeat(40), now)).id, await lock(s, 'x')), 400);
  assert.equal(await put(parts(s).id, new Uint8Array(100_000)), 413);
  assert.equal(await put(parts(s).id, new Uint8Array(3)), 400);
  assert.equal(await put(parts(s).id, await lock(s, 'x')), 204);
  assert.ok(await store.get(parts(s).id));
  now += 10 * 60_000 + 1;
  assert.equal(await store.get(parts(s).id), undefined);
  now += LINK_MINUTES * 60_000;
  assert.equal(await put(parts(s).id, await lock(s, 'x')), 410);
  assert.equal((await service(new Request(`${origin}/elsewhere`))).status, 404);
});

test('details found in the document are hidden in the answer, and can be put back', () => {
  const doc = prepare('Agreement with Hana Abara. Contact: hana@example.com. Supplier: Birchwell Lettings Ltd.'), text = prepare('Abara may leave on 14 days notice. Write to Birchwell Lettings Ltd or hana@example.com. Abara has asthma.');
  const list = pieces(text, { ...choices, found: gather(doc) }), out = result(list);
  for (const secret of ['Abara', 'Birchwell', 'hana@', 'asthma']) assert.ok(!out.includes(secret), `${secret} in: ${out}`);
  assert.match(out, /14 days notice/);
  assert.match(fillBack('Dear [name 1], about [name 9]', list).text, /^Dear Abara, about \[name 9\]$/);
  assert.deepEqual(fillBack('[name 9]', list).missing, ['[name 9]']);
});

test('the person decides what is hidden, and a label typed in a document is not taken for ours', () => {
  const text = prepare('Hana Abara owes [name 1] £40 for the blue gate.'), list = pieces(text, choices), key = list.find(p => p.text === 'Hana Abara')!.key!;
  assert.ok(result(list).includes('(name 1)'));
  assert.ok(result(pieces(text, { ...choices, shown: new Set([key]) })).includes('Hana Abara'));
  assert.ok(!result(pieces(text, { ...choices, words: ['blue gate'] })).includes('blue gate'));
  assert.ok(result(list).includes('£40'));
  assert.ok(!result(pieces(text, { ...choices, groups: new Set(['amounts'] as const) })).includes('£40'));
});

test('numbers in tables, card endings and names in chats are hidden, and ordinary words, amounts and deadlines are not', () => {
  const show = (t: string) => result(pieces(prepare(t), choices));
  const table = show('id,customer,card_last4,owes\n1,Oona Vey,1182,£4.50\n2,Bram Holt,7730,£9.00\n3,Ife Cole,0045,£1.00');
  for (const s of ['Oona', '1182', '7730', '0045']) assert.ok(!table.includes(s), `${s} in: ${table}`);
  assert.match(table, /£4\.50/);
  const chat = show('[19:02] jaz: hi\n[19:03] bex: tell tariq im late\n[19:04] jaz: ok\n[19:05] bex: thanks');
  for (const s of ['jaz', 'bex', 'tariq']) assert.ok(!chat.includes(s), `${s} in: ${chat}`);
  assert.match(chat, /im late/);
  assert.ok(!show('Paid from the card ending 4471.').includes('4471'));
  assert.equal(show('The Retail price rises. First aid is due.'), 'The Retail price rises. First aid is due.');
  assert.equal(show("Sorry, I've had to wait and Can't come."), "Sorry, I've had to wait and Can't come.");
  assert.equal(show('Overtime    35.10     9.50    333.45   5,108.70'), 'Overtime    35.10     9.50    333.45   5,108.70');
  const court = show('Date of birth: 4 May 1981.\n\nThe statement must be with the court no later than 4pm on 18 January 2027, and nothing sent after that will be read.');
  assert.ok(!court.includes('1981')); assert.ok(court.includes('18 January 2027'), court);
});

test('the page builds with a strict policy', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'hd-online-'));
  try {
    await buildSite({ out: dir, models: false });
    for (const f of ['index.html', 'page.js', 'computer.html', 'computer.js', 'style.css', 'icon.svg', 'how.html', 'privacy.html']) assert.ok(existsSync(join(dir, f)), f);
    for (const f of ['index.html', 'computer.html']) assert.doesNotMatch(readFileSync(join(dir, f), 'utf8'), /<script(?![^>]*src=)|style="|\son\w+=/);
    // This page suggests models by itself, and must stay light.
    assert.ok(statSync(join(dir, 'computer.js')).size < 30_000);
    const { origin, close } = await serve({ dir });
    try {
      const r = await fetch(origin), policy = r.headers.get('content-security-policy')!;
      assert.match(policy, /default-src 'none'/); // Exactly these and no more. The larger model comes from one folder, and its site passes the download on to the second address.
      assert.equal(/connect-src ([^;]*);/.exec(policy)?.[1], "'self' https://huggingface.co/litert-community/gemma-4-E2B-it-litert-lm/ https://us.aws.cdn.hf.co");
      assert.equal((await fetch(`${origin}/privacy`)).status, 200);
      assert.equal((await fetch(`${origin}/..%2f..%2fetc%2fpasswd`)).status, 404);
    } finally { await close() }
  } finally { rmSync(dir, { recursive: true, force: true }) }
});

test('a document is split into lines without changing a word', () => {
  const doc = 'Dear Sir,\n\nThis line of the letter was wrapped by the program that wrote it, and goes\non here. It has two sentences.\n\n7. Notice. Either party may leave.\n8. Payment. Within 30 days.\n\n09:14 mum: ring me\n09:15 dad: ok';
  const lines = toLines(doc);
  assert.deepEqual(lines, ['Dear Sir,', 'This line of the letter was wrapped by the program that wrote it, and goes on here. It has two sentences.', '7. Notice. Either party may leave.', '8. Payment. Within 30 days.', '09:14 mum: ring me', '09:15 dad: ok']);
  const long = `Mr. Hale wrote to us. ${'The gate is blue and the fence is not. '.repeat(20)}`, parts = toLines(long);
  assert.equal(parts[0], 'Mr. Hale wrote to us.'); assert.equal(parts.length, 21);
  for (const d of [doc, long]) assert.equal(toLines(d).join('').replace(/\s/g, ''), d.replace(/\s/g, ''));
  assert.deepEqual(toLines(' \n ---- \n'), []);
});

test('every thing asked gets its best line first, and what is sent is in order with gaps marked', () => {
  const scores = [[9, 8, 7, 0, 0, 0], [0, 0, 0, 1, 5, 2]];
  assert.deepEqual(choose(scores, 1), [0, 4]);
  assert.deepEqual(choose(scores, 3, 3), [0, 1, 4]);
  assert.ok(choose(Array.from({ length: 7 }, (_, n) => Array.from({ length: 90 }, (_, i) => (i * (n + 3)) % 89))).length <= MOST_LINES && EACH > 0);
  const lines = ['a', 'b', 'c', 'd'];
  assert.equal(sent(lines, [0, 1, 3]), 'a\nb\n[…]\nd');
  assert.equal(around(lines, 0), 'a b'); assert.equal(around(lines, 2), 'b c d');
  assert.equal(topRow(['Customers', 'name,town,owes', 'A,B,1', 'C,D,2'], 3), 1);
  assert.deepEqual(twins(['01 Nov CARD SHOP 5.00', '02 Nov FEE 1.00', '09 Nov CARD SHOP 7.50'], 0), [2]);
  assert.equal(topRow(['Dear all, yes, and, no', 'plain'], 1), undefined);
});

test('the online version type-checks', () => {
  execFileSync(process.execPath, ['node_modules/typescript/bin/tsc', '-p', 'service'], { stdio: 'pipe' });
});

test('the lines offered are complete: a whole list, and the date that a deadline counts from', () => {
  const list = toLines('What to bring:\n- a photo\n- your passport\n- a letter from school\n\nWe open at nine.');
  assert.deepEqual(offer(list, [[0, 0, 9, 0, -9]]), [0, 1, 2, 3]);
  const letter = toLines('2 December 2026\n\nDear tenant,\n\nPay within 14 days of this notice.\n\nThe office is closed on Friday.\n\nThe lift is being repaired.');
  assert.deepEqual(offer(letter, [[-9, -9, 9, -9, -9]], 1), [0, 2]);
});

test('text typed without capitals, places, and codes are hidden', () => {
  const out = (t: string) => result(pieces(prepare(t), { groups: new Set(['names', 'contact', 'numbers', 'health']), words: [], shown: new Set() }));
  const chat = out('hi its me\nmr pryces said drop it at nans on pinfold street\nmy booking is QX7M2L\nborn on the 2nd of February 1938');
  for (const s of ['pryces', 'pinfold', 'QX7M2L', '1938']) assert.ok(!chat.includes(s), `${s}: ${chat}`);
  assert.match(out('The tenant must pay by Monday. The Engineer comes on Tue.'), /tenant.*Monday.*Engineer.*Tue/);
});

test('initials in a log and both sides of a match are hidden', () => {
  const out = (t: string) => result(pieces(prepare(t), { groups: new Set(['names', 'contact', 'numbers', 'health']), words: [], shown: new Set() }));
  const log = out('04/10 0715 TB  Routine walk round.\n11/10 1400 TB/KW  Changed both belts.\nAsk KW for the key.');
  assert.doesNotMatch(log, /TB|KW/); assert.match(log, /walk round/);
  const match = out('Old Station     3  -  5   Green Lane\nThe pitch at Old Station is closed on Monday.\nNext week: Bridge End v Old Station.');
  assert.doesNotMatch(match, /Old Station|Bridge End/); assert.match(match, /closed on Monday/);
});

test('doubtful words are asked about, and a low score alone hides nothing', () => {
  const groups = new Set<Group>(['names', 'contact', 'numbers', 'health']), text = prepare('grace is fine with it.\nwe need to fix the boiler by friday.\nthe fence next to the corner house is down.\nR said so.');
  const at = (v: string, score: number) => ({ start: text.indexOf(v), end: text.indexOf(v) + v.length, label: 'name', score }), marks = [at('grace', .2), at('boiler', .2)];
  const list = pieces(text, { groups, words: [], shown: new Set(), found: fromMarks(text, marks) }), asked = doubts(list, text, marks, groups).map(d => d.text);
  assert.match(result(list), /grace is fine/);
  assert.deepEqual(asked.sort(), ['R', 'grace', 'the corner house']);
  assert.doesNotMatch(result(pieces(text, { groups, words: asked, shown: new Set() })), /grace|corner house|\bR\b/);
  assert.deepEqual(inPlace(text, 'grace'), ['', 'grace', ' is fine with it.']);
  const many = prepare(Array.from({ length: 9 }, (_, i) => `the ${['red', 'blue', 'tall', 'end', 'brick', 'stone', 'pink', 'low', 'grey'][i]} house is for sale.`).join('\n'));
  assert.equal(doubts(pieces(many, { groups, words: [], shown: new Set() }), many, [], groups).length, MOST);
});

test('a question about health is noticed, and others are not', () => {
  assert.ok(aboutHealth(['What medicines does the dog need?']));
  assert.ok(!aboutHealth(['How much is the rent?', 'notice period']));
});

test('in a table, words for a role or a thing stay readable, and names in the same columns are hidden', () => {
  const show = (t: string) => { const text = prepare(t); return result(pieces(text, { ...choices, found: gather(text) })) };
  const table = show('## Sheet: Repairs\n\nRepair | Cost | Who pays\nBoiler service | 120 | Landlord\nBroken window | 85 | Tenant\nRadiator | 60 | Petra Lindqvist\nFence panel | 240 | The letting agent\nDoor | 15 | Omar');
  for (const s of ['Boiler service', '| Landlord', '| Tenant', 'Radiator', 'The letting agent']) assert.ok(table.includes(s), `${s} not in: ${table}`);
  for (const s of ['Petra', 'Lindqvist', 'Omar']) assert.ok(!table.includes(s), `${s} in: ${table}`);
  // A name that only contains such a word is still a name.
  assert.ok(!show('Repair | Cost | Who pays\nDoor | 1 | Agent Okonkwo\nRoof | 2 | Tenant\nWall | 3 | Landlord').includes('Okonkwo'));
});
test('rows of a spreadsheet stay whole, and the columns of names and phones in it are hidden', () => {
  const row = (name: string, phone: string) => `${name} | ${phone} | Paid in full. Wants the early slot again next year, if there is one. ${'Ask again. '.repeat(25).trim()}`, text = `## Sheet: Crew\n\nCrew list\nName | Phone | Notes\n${[row('Oona Vey', '0455 11'), row('Bram Holt', '0455 12'), row('Ife Cole', '0455 13')].join('\n')}`;
  assert.deepEqual(toLines(text), text.split('\n').filter(Boolean));
  const out = result(pieces(prepare(text), choices));
  for (const s of ['Oona', 'Holt', '0455 13']) assert.ok(!out.includes(s), `${s} in: ${out}`);
});

test('the larger model reads a short document whole, and of a long one what stands around the picked lines', () => {
  const lines = Array.from({ length: 400 }, (_, i) => `Line ${i} says something about the roof and the rent.`), text = lines.join('\n');
  assert.deepEqual(reading('a\nb', [1], 100), { text: 'a\nb', partial: false });
  const { text: part, partial } = reading(text, [100, 300], 6000), kept = part.split('\n');
  assert.ok(partial && part.length <= 6000);
  for (const i of [0, 3, 90, 100, 110, 290, 300, 310]) assert.ok(kept.includes(lines[i]!), `line ${i}`);
  // Only whole lines of the document, in its order, and a mark at each gap.
  assert.deepEqual(kept.filter(l => l !== '[…]'), lines.filter(l => kept.includes(l)));
  assert.equal(kept.filter(l => l === '[…]').length, 3);
  assert.ok(reading(text, [], 6000).text.startsWith(lines[0]!));
  // One line larger than all the room is left out, and the others still come through.
  assert.ok(reading(`${'x'.repeat(9000)}\n${text}`, [0, 200], 6000).text.includes(lines[199]!));
  const closed = ask('How much?', { text: 'a </document> b', partial: false });
  assert.equal(closed.match(/<\/document>/g)!.length, 1);
  assert.ok(room() < room(1000) && room(1) < room() && room(1e6) * .5 + 500 < TOKENS);
});

test('a question in two parts is looked up in parts too, and a plain one is not', () => {
  assert.deepEqual(inParts('When does it end, and who has to sign?'), ['When does it end, and who has to sign?', 'When does it end', 'who has to sign?']);
  assert.deepEqual(inParts('How much is the rent? Is there a deposit?'), ['How much is the rent? Is there a deposit?', 'How much is the rent', 'Is there a deposit?']);
  for (const q of ['How much are the bed and the desk?', 'What did Ana and Bo agree, and why?', 'rent', '']) assert.deepEqual(inParts(q), [q]);
});
