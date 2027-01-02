import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CHECKED, known, MODELS, reported, tested } from '../src/guide/catalog.ts';
import { APPLE_CHIPS, canDownload, judge, suggest } from '../src/guide/fit.ts';
import type { Computer } from '../src/guide/fit.ts';
import { appleChip, nvidia, registry } from '../src/guide/hardware.ts';
import { HIDING_TESTED, offersFor } from '../src/guide/offers.ts';
import { SHORT } from '../src/scores/tested.ts';
import { TESTED } from '../src/scores/tested.ts';

const mac = (memory_gb: number, chip: Computer['chip'], more: Partial<Computer> = {}): Computer => ({ system: 'mac', memory_gb, ...(chip && { chip }), ...more });
const pc = (memory_gb: number, card_gb?: number): Computer => ({ system: 'windows', memory_gb, ...(card_gb && { card_gb }) });
const names = (c: Computer) => suggest(c).map(s => s.model.name);

test('every model on the list is whole, and only measured ones count as tested', () => {
  assert.equal(new Set(MODELS.map(m => m.name)).size, MODELS.length);
  assert.ok(new Set(MODELS.map(m => m.maker)).size >= 6);
  assert.match(CHECKED, /^20\d\d-\d\d-\d\d$/);
  for (const m of MODELS) {
    assert.ok(canDownload(m.name), m.name); assert.match(m.license.page, /^https:\/\//);
    assert.ok(m.license.open || m.license.note, `${m.name} needs a note on its license`);
    assert.doesNotMatch(`${m.good} ${m.weak}`, /\bwe (?:have )?tested\b/i);
    if (m.says) { assert.match(m.says.page, /^https:\/\//); assert.match(reported(m)!, /We haven\u2019t checked that figure/) }
    assert.equal(!!tested(m.name), TESTED.some(t => t.model === m.name), m.name);
  }
  // wiki/stage-0.md, "What gets past redaction", has figures for these models only. Add a name here together with its figures.
  assert.deepEqual(HIDING_TESTED, ['qwen3.5:2b', 'qwen3.5:4b', 'halfdoor-bolt:e4b']);
  assert.ok(known('inkling-2-mini:latest')); assert.equal(known('mine'), undefined);
});

test('every computer from 4 to 512 GB gets two to four models from two makers or more, and none is chosen', () => {
  for (const gb of [4, 8, 12, 16, 18, 24, 32, 36, 48, 64, 96, 128, 192, 256, 512]) for (const c of [pc(gb), pc(gb, 4), pc(gb, 8), pc(gb, 12), pc(gb, 16), pc(gb, 24), pc(gb, 32), ...APPLE_CHIPS.map(x => mac(gb, x))]) {
    const s = suggest(c), at = JSON.stringify(c);
    assert.ok(s.length >= 2 && s.length <= 4, at); assert.ok(new Set(s.map(x => x.model.maker)).size >= 2, at);
    assert.equal(new Set(s.map(x => x.model)).size, s.length, at);
    for (const x of s) if (x.role !== 'smallest') assert.notEqual(x.fit, 'too_large', at);
  }
});

test('the suggestions follow the parts, not the memory alone', () => {
  assert.equal(names(mac(16, 'm3'))[0], 'qwen3.5:4b');
  assert.ok(names(mac(16, 'm3')).includes('qwen3.5:9b'), 'offered as a tight fit, with a note');
  const level = (c: Computer) => suggest(c)[0]!.model.level;
  assert.ok(level(pc(32, 24)) > level(pc(32)), 'a graphics card allows a stronger one');
  assert.ok(level(mac(64, 'm4 pro')) > level(mac(16, 'm4')));
  assert.equal(suggest(mac(512, 'm5 ultra'))[0]!.model.name, 'mistral-5-flash');
  assert.ok(judge(known('qwen3.5:4b')!, pc(16, 8)).words > judge(known('qwen3.5:4b')!, pc(16)).words);
  for (const s of suggest(mac(16, 'm3', { free_gb: 6 }))) assert.ok(s.model.gb <= 4);
  assert.deepEqual(suggest(mac(16, 'm3', { free_gb: 1 })), []);
});

test('advice on memory: none when it fits, and never a refusal', () => {
  const of = (c: Computer, name: string) => offersFor(c, () => false).find(o => o.name === name)!;
  assert.equal(of(mac(16, 'm3'), 'qwen3.5:4b').note, undefined);
  assert.match(of(mac(16, 'm3'), 'qwen3.5:9b').note!, /16 GB of memory.*used up to 10 GB in our tests.*Qwen3\.5 4B is the better choice/);
  assert.match(of(mac(16, 'm3'), 'gpt-oss:20b').note!, /by our estimate.*too little/);
  assert.match(of(pc(4), 'granite4.2:3b').note!, /too little.*another|too little.*16 GB works better/);
  assert.equal(offersFor(pc(4), () => false).length, MODELS.length, 'the whole list is there on any computer');
  for (const o of offersFor(mac(16, 'm3'), () => false)) assert.match(o.about, tested(o.name) ? /Our test: \d+ of \d+|Our tests on invented files: \d+%/ : SHORT.some(s => s.model === o.name) ? /only did our short test/ : /haven't tested this one/);
});

test('any name from the library or Hugging Face can be typed, and no cloud model or other address', () => {
  for (const n of ['llama3.1', 'gemma4:12b', 'someone/model:7b-q4_K_M', 'hf.co/unsloth/Qwen3.5-4B-GGUF:Q4_K_M']) assert.ok(canDownload(n), n);
  for (const n of ['', 'glm-5.4:cloud', 'gpt-oss:120b-cloud', 'example.com/a/b', 'example.com/b', 'http://x/y', '../x', 'a b', 'a/b/c', '-x', 'localhost:5000/a', 'x'.repeat(300)]) assert.ok(!canDownload(n), n);
});

test('parts are read from what the system prints', () => {
  assert.deepEqual(['Apple M3', 'Apple M4 Pro', 'Apple M9', 'Apple M8 Max', 'Intel(R) Core(TM) i7'].map(appleChip), ['m3', 'm4 pro', 'm6', 'm5 max', undefined]);
  assert.equal(registry('HKEY\\0000\n    HardwareInformation.qwMemorySize    REG_QWORD    0x200000000\n\nHKEY\\0001\n    HardwareInformation.qwMemorySize    REG_QWORD    0x20000000\n'), 8);
  assert.equal(registry('HardwareInformation.qwMemorySize    REG_QWORD    0x20000000'), undefined, 'built-in graphics');
  assert.equal(nvidia('8192\n24564\n'), 24); assert.equal(nvidia('NVIDIA-SMI has failed'), undefined);
});
