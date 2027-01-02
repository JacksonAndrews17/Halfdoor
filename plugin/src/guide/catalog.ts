/**
 * The models Halfdoor suggests, as plain data. The desktop app and Halfdoor online use this same list, so nothing here may need Node.
 * To update it: change a line, set CHECKED to today, and check the size on the model's page in Ollama's library and the license
 * on the page in `license.page`. Never write that we tested a model here. That comes from src/scores/tested.ts alone.
 */
import type { WorkKind } from '../contract/index.ts';
import { SHORT, TESTED } from '../scores/tested.ts';

export const CHECKED = '2027-01-02';
/** Where the figures below come from. */
export const SOURCES = {
  sizes: 'https://ollama.com/library', // Each model's own page. Where a page gives two sizes, the larger one is here.
  index: 'https://artificialanalysis.ai/leaderboards/models?weights=open', // Read on 2027-01-01.
} as const;

export interface License { name: string; /** Free for any use, companies included, without conditions most people would meet. */ open: boolean; note?: string; page: string }
export interface Model {
  /** The exact name in Ollama. */
  name: string; maker: string; title: string;
  /** Download size in GB. */
  gb: number;
  /** The most memory it took in our own runs, in GB, mostly with the extra privacy check. LIMITATIONS.md, "Memory". Left out where we haven't measured it. */
  used?: number;
  /** Billions of parameters, all of them and those used for each word, for models that use only a part at a time. */
  part?: readonly [active: number, all: number];
  /**
   * Our order from small to strong, for choosing only. Where Artificial Analysis publishes a score, `index` has it and the order follows it.
   * The small ones have no score there, so they go by size. It is not a test result, and nobody is shown the number.
   */
  level: number; index?: number;
  good: string;
  /** What to watch for, in plain words. */
  weak: string;
  /** What others published, and who measured it. Shown as theirs, never as ours. `thinking` is how they ran it: Halfdoor asks for answers without thinking first, so such a figure can be too kind. */
  says?: { who: string; what: string; thinking?: true; page: string };
  license: License;
  /** Not in Ollama's library as it is. Halfdoor makes it from one file of a model that is, and nothing else is ever used in its place. */
  make?: Recipe;
  /** Only suggested beside another main model: how well it finds private details isn't measured, or isn't clearly as good as the first suggestion. Anyone may still choose it. */
  second?: true;
}
/** `file` is the sha256 of the one file it is made from. `from` is a model in Ollama's library that holds it, or an address on Hugging Face that always gives the same file. */
export interface Recipe { from: string | { url: string; bytes: number }; file: string; template: string; renderer?: string; parser?: string; parameters: Readonly<Record<string, number | readonly string[]>> }
/** Is this what Ollama says it has? `modelfile` comes from its /api/show. A model with other settings answers differently, so our figures aren't about it. */
export function isMade(r: Recipe, modelfile: string): boolean {
  const text = modelfile.replaceAll('\r\n', '\n') + '\n', end = text.indexOf('\nLICENSE '), body = end < 0 ? text : text.slice(0, end + 1); // A license can hold any words.
  const block = ['', '"', '"""'].map(q => `\nTEMPLATE ${q}${r.template}${q}\n`).find(b => body.includes(b));
  if (!block || /^(?:SYSTEM|ADAPTER|MESSAGE) /m.test(text.replace(block, '\n'))) return false;
  const [from = '', ...rest] = body.replace(block, '\n').split('\n').filter(l => l && !l.startsWith('#'));
  const want = [...r.renderer ? [`RENDERER ${r.renderer}`] : [], ...r.parser ? [`PARSER ${r.parser}`] : [], ...Object.entries(r.parameters).flatMap(([k, v]) => (typeof v === 'number' ? [v] : v).map(x => `PARAMETER ${k} ${x}`))];
  return new RegExp(`^FROM .*[\\\\/]sha256[-:]${r.file}"?$`).test(from) && rest.length === want.length && want.every(w => rest.includes(w));
}

const hf = (id: string) => `https://huggingface.co/${id}`;
const apache = (id: string): License => ({ name: 'Apache 2.0', open: true, page: hf(id) });
const openmdw = (id: string): License => ({ name: 'OpenMDW 1.1', open: true, page: hf(id) });
const mistral5 = (page: string): License => ({ name: 'Mistral 5 license', open: false, note: 'Free to use, except for companies with over $1 billion in yearly sales and for selling it as an online service.', page });

export const MODELS: readonly Model[] = [
  { name: 'granite4.2:3b', maker: 'IBM', title: 'Granite 4.2 3B', gb: 2.2, level: 1, good: 'Very small. Made for summaries, sorting and pulling facts out of text.', weak: 'Small, so expect mistakes in writing and in questions that take thought.', license: apache('ibm-granite/granite-4.2-3b') },
  { name: 'lfm3:1.7b', maker: 'Liquid AI', title: 'LFM3 1.7B', gb: 1.7, level: 1, good: 'The smallest here, and very quick.', weak: 'Its maker advises against it for questions that take several steps of thought.', says: { who: 'Liquid AI', what: '96.7% on a test of following instructions', thinking: true, page: hf('LiquidAI/LFM3-1.7B') }, license: { name: 'LFM Open License 1.0', open: false, note: 'Liquid AI\'s own license. Read it before business use.', page: hf('LiquidAI/LFM3-1.7B') } },
  { name: 'openbmb/minicpm5-2b', maker: 'OpenBMB', title: 'MiniCPM5 2B', gb: 1.6, level: 1, good: 'Very small, for computers with 8 GB.', weak: 'Small, so expect mistakes in writing and in questions that take thought.', license: apache('openbmb/MiniCPM5-2B') },
  { name: 'ministral-3:3b', maker: 'Mistral', title: 'Ministral 3 3B', gb: 3.0, level: 1, good: 'Small, and made to run on ordinary computers.', weak: 'Small, and from December 2025, so newer ones of its size may do better.', license: apache('mistralai/Ministral-3-3B-Instruct-2512') },
  { name: 'qwen3.5:2b', maker: 'Alibaba', title: 'Qwen3.5 2B', gb: 3.1, used: 6, level: 1, good: 'Small. In our test it missed a few more private details than the 4B.', weak: 'Got half of our contract questions right, which is no better than guessing.', license: apache('Qwen/Qwen3.5-2B') },
  { name: 'nemotron-3-nano:4b', maker: 'NVIDIA', title: 'Nemotron 3 Nano 4B', gb: 2.9, level: 2, good: 'Small and light on memory.', weak: 'An older one. NVIDIA has newer small models.', license: { name: 'NVIDIA Nemotron Open Model License', open: false, note: 'NVIDIA\'s own license. Read it before business use.', page: hf('nvidia/NVIDIA-Nemotron-3-Nano-4B-BF16') } },
  { name: 'qwen3.5:4b', maker: 'Alibaba', title: 'Qwen3.5 4B', gb: 4.0, used: 8.4, level: 3, good: 'A good all-rounder for its size.', weak: 'Writing, and it doubts many right answers when it checks.', license: apache('Qwen/Qwen3.5-4B') },
  { name: 'gemma4:e4b', maker: 'Google', title: 'Gemma 4 E4B', gb: 9.5, level: 3, good: 'Made for laptops. It also reads pictures and sound, which Halfdoor doesn\u2019t use.', weak: 'NVIDIA built a newer one from it, Nemotron 3.5 Bolt E4B, which scores higher in most of NVIDIA\u2019s own tests.', license: apache('google/gemma-4-E4B-it') },
  {
    name: 'halfdoor-bolt:e4b', maker: 'NVIDIA', title: 'Nemotron 3.5 Bolt E4B, text only', gb: 7.9, used: 8.4, level: 4, second: true, good: 'Good at reading closely, weighing things up and checking answers.', weak: 'Weaker at writing. Like the other small ones, it can be steered by instructions hidden in a file.',
    license: openmdw('nvidia/NVIDIA-Nemotron-3.5-Bolt-E4B-4GB'),
    // Without its reader for pictures, which didn't fit beside other programs on a Mac with 16 GB. `used`: 7.2 to 7.4 on Linux for another build of the same size, and 1 for the extra privacy check.
    make: { from: 'nemotron-3.5-bolt:e4b-q4_K_M', file: 'c8af2b8aea10a690a1d9491db744a9446660173cb38fc489612b556615a69612', template: '{{ .Prompt }}', renderer: 'gemma4-nemotron', parser: 'gemma4', parameters: { temperature: 1, top_k: 64, top_p: 0.95 } },
  },
  { name: 'granite4.2:8b', maker: 'IBM', title: 'Granite 4.2 8B', gb: 5.3, level: 3, good: 'Made for office work: summaries, sorting and pulling facts out of text.', weak: 'IBM\u2019s own notes say it can state wrong facts, so check its answers.', license: apache('ibm-granite/granite-4.2-8b') },
  { name: 'ministral-3:8b', maker: 'Mistral', title: 'Ministral 3 8B', gb: 6.0, level: 4, good: 'A middle size that is made to run on ordinary computers.', weak: 'From December 2025, so newer ones of its size may do better.', license: apache('mistralai/Ministral-3-8B-Instruct-2512') },
  { name: 'qwen3.5:9b', maker: 'Alibaba', title: 'Qwen3.5 9B', gb: 7.6, used: 10, level: 5, good: 'Makes fewer mistakes than the 4B and takes about twice as long.', weak: 'Needs about 10 GB while it works. It did not fit beside other programs on a Mac with 16 GB.', license: apache('Qwen/Qwen3.5-9B') },
  {
    name: 'halfdoor-minicpm5:15b', maker: 'OpenBMB', title: 'MiniCPM5 15B, small version', gb: 7.2, used: 9, part: [2.5, 15], level: 3, second: true, good: 'Good at writing short texts, and quick for its size, because it uses a part of itself at a time.', weak: 'Much weaker at sorting and weighing things up than at writing. It needs a recent Ollama.', license: apache('openbmb/MiniCPM5-15B-A2.5B'),
    // `used`: 8.0 on Linux, and 1 for the extra privacy check. The settings are the ones Hugging Face gives Ollama with this file, and `num_ctx`: how much it reads at once, in tokens. Without it a setting of Ollama's could make it take more memory than fits in 16 GB.
    make: {
      from: { url: 'https://huggingface.co/mradermacher/MiniCPM5-15B-A2.5B-i1-GGUF/resolve/00d8b761f5d7408a6e45c521991d06b5e863d688/MiniCPM5-15B-A2.5B.i1-Q3_K_M.gguf', bytes: 7_231_010_496 }, file: 'd879990b70fcbf2c6f9eeced4c04943d655f941148a0954e612e4e2705a06ea2',
      template: '{{ if .System }}<s><|im_start|>system\n{{ .System }}<|im_end|>\n{{ end }}{{ if .Prompt }}<|im_start|>user\n{{ .Prompt }}<|im_end|>\n{{ end }}<|im_start|>assistant\n<think>\n\n</think>\n\n{{ .Response }}<|im_end|>\n', parameters: { num_ctx: 8192, stop: ['<s>', '<|im_start|>', '<|im_end|>', '<think>', '<|im_start|>user'] },
    },
  },
  { name: 'gemma4:12b', maker: 'Google', title: 'Gemma 4 12B', gb: 8.0, level: 5, good: 'A strong middle size for reading and writing.', weak: 'A tight fit with 16 GB.', license: apache('google/gemma-4-12B-it') },
  { name: 'bonsai-2:27b', maker: 'Prism ML', title: 'Bonsai 2 27B', gb: 8.3, level: 5, good: 'A 27B model, Qwen3.8, packed into the space of one a third of its size.', weak: 'Slow: about 6 to 9 words a second for versions of it that two people timed on Macs with 16 GB. Packing it this small costs some accuracy.', says: { who: 'Prism ML', what: '82.6 on following instructions, against 81.2 for the full model it is made from', thinking: true, page: hf('prism-ml/Ternary-Bonsai-2.5-27B-GGUF') }, license: apache('prism-ml/Ternary-Bonsai-2-27B-gguf') },
  { name: 'ministral-3:14b', maker: 'Mistral', title: 'Ministral 3 14B', gb: 9.1, level: 5, good: 'The largest of Mistral\'s models for ordinary computers.', weak: 'From December 2025, so newer ones of its size may do better.', license: apache('mistralai/Ministral-3-14B-Instruct-2512') },
  { name: 'gpt-oss:20b', maker: 'OpenAI', title: 'gpt-oss 20B', gb: 14, part: [3.6, 21], level: 6, good: 'Quick for its size. It thinks before it answers, which adds time.', weak: 'From August 2025. It can\u2019t skip thinking altogether, so short questions take longer.', license: apache('openai/gpt-oss-20b') },
  { name: 'gemma4:26b', maker: 'Google', title: 'Gemma 4 26B', gb: 19, part: [4, 26], level: 7, good: 'Large, and quick for its size because it uses a part of itself at a time.', weak: 'Newer models of this size score higher in published tests.', license: apache('google/gemma-4-26B-A4B-it') },
  { name: 'granite4.2:30b', maker: 'IBM', title: 'Granite 4.2 30B', gb: 18, level: 7, good: 'Made for office work: summaries, sorting and pulling facts out of text.', weak: 'Slow on a Mac without a Pro, Max or Ultra chip.', license: apache('ibm-granite/granite-4.2-30b') },
  { name: 'nemotron-3.5-lightning:30b', maker: 'NVIDIA', title: 'Nemotron 3.5 Lightning', gb: 25, part: [3, 30], level: 7, good: 'Very quick for its size.', weak: 'Stronger models of this size have come out since August 2026.', license: openmdw('nvidia/NVIDIA-Nemotron-3.5-Lightning-30B-A3B-BF16') },
  { name: 'gemma4:31b', maker: 'Google', title: 'Gemma 4 31B', gb: 20, level: 7, good: 'The largest Gemma, for reading and writing.', weak: 'Slow on a Mac without a Max or Ultra chip, and newer models of this size score higher.', license: apache('google/gemma-4-31B-it') },
  { name: 'flint-1.1', maker: 'Recursive', title: 'Flint 1.1', gb: 24, part: [2.5, 40], level: 7, good: 'Very quick for its size, and made for computer programs.', weak: 'Made for writing code. We know of no test on office work.', license: apache('RecursiveSI/flint-v1.1') },
  { name: 'inkling-2-mini', maker: 'Thinking Machines', title: 'Inkling 2 Mini', gb: 20, part: [5.4, 26], level: 7, index: 19, good: 'Quick for its size, and made for reading documents.', weak: 'Slow on graphics cards that can\u2019t hold all of it.', license: apache('unsloth/Inkling-2-Mini-GGUF') },
  { name: 'qwen3.8:27b', maker: 'Alibaba', title: 'Qwen3.8 27B', gb: 19, level: 8, good: 'Strong at careful work, and slower than others of this size.', weak: 'Slow on a Mac without a Pro, Max or Ultra chip.', license: apache('Qwen/Qwen3.8-27B') },
  { name: 'qwen4:35b-a3b', maker: 'Alibaba', title: 'Qwen4 35B', gb: 37, part: [3, 35], level: 8, index: 24, good: 'New and quick for its size.', weak: 'Much weaker when it answers without thinking first, which is how Halfdoor asks.', says: { who: 'Artificial Analysis', what: '24 on its index when it thinks first, 14 when it doesn\u2019t', page: 'https://artificialanalysis.ai/models/comparisons/muse-glimmer-1-5-vs-qwen4-35b-a3b' }, license: apache('Qwen/Qwen4-35B-A3B') },
  { name: 'muse-glimmer-1.5:30b', maker: 'Meta', title: 'Muse Glimmer 1.5', gb: 19, level: 9, index: 31, good: 'One of the strongest that still fits one graphics card.', weak: 'Slow on a Mac without a Max or Ultra chip, because it uses all of itself for every word.', says: { who: 'Artificial Analysis', what: '31 on its index, the highest of the models that fit 32 GB', thinking: true, page: 'https://artificialanalysis.ai/models/comparisons/muse-glimmer-1-5-vs-qwen4-35b-a3b' }, license: apache('meta-models/Muse-Glimmer-1.5-30B-GGUF') },
  { name: 'gpt-oss:120b', maker: 'OpenAI', title: 'gpt-oss 120B', gb: 65, part: [5.1, 117], level: 9, good: 'Very large and quick for its size. It thinks before it answers, which adds time.', weak: 'From August 2025, and smaller new models now match it in published tests.', license: apache('openai/gpt-oss-120b') },
  { name: 'qwen3.5:122b', maker: 'Alibaba', title: 'Qwen3.5 122B', gb: 81, part: [10, 122], level: 9, good: 'Very large, for careful work on a very strong computer.', weak: 'From February 2026. Newer, smaller models may do as well.', license: apache('Qwen/Qwen3.5-122B-A10B') },
  { name: 'nemotron-3.5-super:120b', maker: 'NVIDIA', title: 'Nemotron 3.5 Super', gb: 90, part: [12, 120], level: 9, good: 'Very large, and made for reading documents.', weak: 'Needs about 100 GB for itself, so a computer with 128 GB or more.', license: openmdw('nvidia/NVIDIA-Nemotron-3.5-Super-VL-120B-A12B-BF16') },
  { name: 'mistral-5-nano', maker: 'Mistral', title: 'Mistral 5 Nano', gb: 54, part: [6.7, 95], level: 10, index: 34, good: 'Among the strongest that one desktop computer can run.', weak: 'Needs a computer with about 80 GB of memory or more.', license: mistral5('https://ollama.com/library/mistral-5-nano') },
  { name: 'mistral-5-flash', maker: 'Mistral', title: 'Mistral 5 Flash', gb: 234, part: [24.1, 422], level: 11, index: 37, good: 'For the few computers with 300 GB of memory or more.', weak: 'Too large for nearly every home computer.', license: mistral5('https://ollama.com/library/mistral-5-flash') },
];

const bare = (name: string) => name.replace(/:latest$/, '');
export const known = (name: string): Model | undefined => MODELS.find(m => bare(m.name) === bare(name));
const SHORT_OF: Record<WorkKind, string> = { copy: 'copying', sort: 'sorting', judge: 'weighing things up', write: 'writing', check: 'checking answers' };
const SHARE = { copy: 'of copied details right', sort: 'of sorting', judge: 'of questions that take thought', write: 'of texts without a fault', check: 'of checks on answers' };
/** What others published about it, as theirs. */
export const reported = (m: Model): string | undefined => m.says && `${m.says.who} reports ${m.says.what}${m.says.thinking ? ', with thinking first, which Halfdoor leaves out' : ''}. We haven\u2019t checked that figure.`;
/** For a model that only did our short check. Never the same as tested. */
export function tried(name: string): string | undefined {
  const s = SHORT.find(x => x.model === bare(name));
  return s && `So far it only did our short test of ${SHORT_OF[s.kind]}: ${s.right} of ${s.of} right, and ${s.main_right} for ${MODELS.find(m => m.name === s.main)!.title}. It hasn\u2019t done our longer test, or the one for finding private details.`;
}
/** What our own test found, or that there was none. The only place that says so. */
export function tested(name: string): string | undefined {
  const t = TESTED.filter(x => x.model === bare(name));
  if (t.length > 1) return `Our tests on invented files: ${t.map(x => `${Math.round((x.share ?? x.right / x.of) * 100)}% ${SHARE[x.kind]}`).join(', ')}. ${t.find(x => x.kind === 'check')?.note ?? ''}`.trim();
  return t.length ? t.map(x => `Our test: ${x.right} of ${x.of} right (${x.on}).`).join(' ') : undefined;
}
