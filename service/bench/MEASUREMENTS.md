# Measurements for the online version

All files are invented, and each set was written by a helper that had not seen Halfdoor's rules. The newest results are at the end. In short:

| What | Mark | Newest result on files nobody had tuned on |
|---|---|---|
| Claude's answers to 90 ordinary questions, from the lines alone | 68 right, at most 9 wrong | **77 right, 11 incomplete, 2 wrong.** Passed four times, after 72, 78 and 77 |
| Names, addresses and numbers still readable in the lines, with no help from the person | 2% | **64 of 1,873 (3.4%) with Standard, after 83 of 1,593 (5.2%), 9 of 405 (2.2%), 19 of 443 (4.3%) and 11 of 287 (3.8%). Missed five times.** The three sets before those passed: 0 of 335, 2 of 511 and 4 of 241. Three earlier sets missed, with 3.7%, 4.8% and 2.9% |
| The same, after the person answers well when the page asks about doubtful words | 2% | **61 of 1,873 (3.3%). Missed**, after 60 of 1,593 (3.8%) and 8 of 405 (1.98%). It depends on the person's answers |
| Health details still readable in the same lines | None set | **111 of 321 (35%)** on the newest set. Before that 24%, then 30%. On harder files with more health in them, 48%, then **60%**. 19% (8 of 42), 27% (8 of 30) and 23% (50 of 219) on the sets after that, which have less health in them |
| Claude's answers on 40 contracts, from the lines alone | 30 right | 35 right, none wrong. Measured before the last change to how lines are picked |
| Share of the document offered | | 34% |
| Time for a one-page letter | | 1.1 to 1.8 seconds on an Apple M3 with 16 GB. 4 to 5 seconds on 4 server cores, with starting |
| First download | | 59 MB (Light: 47 MB), and about 15 MB of page |

Claude's answers were written by Claude Haiku and judged by another Claude against an answer key.

- `sets/first`: 12 files, 270 planted details. Used once, then one small change was made to the name rules after reading its misses. Don't tune on it further.
- `sets/second`: 20 files, 943 planted details. Used for choosing since the private-detail model was tested on it. Some values are very short or ordinary words ("Will", "May", "w"), so match whole words. Score health, descriptions and amounts apart from the rest. Some ID numbers are deliberately not valid.

## Hiding, on `sets/first`

openai/privacy-filter (Apache 2.0, q4, 917 MB) in Node on 4 processor cores, with Halfdoor's fixed rules and the name rules in `src/details.ts`. "Silent" means it was neither hidden nor pointed out.

| Kind | Planted | Silent misses |
|---|---|---|
| Names | 83 | 6 (5 after the later rule change) |
| Organizations | 40 | 2 |
| Addresses | 20 | 4 |
| Account numbers | 12 | 3 |
| Emails, phones, IDs, dates of birth | 53 | 0 |
| Health | 33 | 21 |
| Descriptions that give someone away | 10 | 5 |
| Amounts | 18 | 18 (hiding amounts was off) |

The fixed rules for organizations added to the desktop version on 2027-01-01 were not in these runs. About 200 to 300 ms a file and 1.4 GB of memory, outside a browser.

The desktop version's model (Qwen3.5 4B, ONNX q4, not Ollama) was started on the same files for comparison and stopped after one file: 1 of 19 missed, 206 seconds on this processor. Not enough to quote.

## Answering

Qwen3.5 0.8B (ONNX q4): 1 of the first 4 contracts right, 5 wrong additions, about 10 to 18 seconds each on a processor. Stopped early, so this rules nothing out. The desktop version got 33 of 40 with Qwen3.5 4B in Ollama.

In a real browser (Chromium, WebAssembly) privacy-filter q4 does not start: onnxruntime-web has no GatherBlockQuantized there. It may still run on WebGPU.

## Qwen3.5 2B: how it is asked matters more than its size

Tried in Node on a processor with the q4 files, on practice contracts 41 to 52, which are not part of the test.

| How it was asked | Right |
|---|---|
| One question, answer as JSON with an empty list if nothing fits (the first 12 test contracts) | 7 of 12, all misses were "nothing" |
| One question, plain lines | 4 of 8 |
| Whole document, notes, then an answer from the notes | 5 of 7 |
| The same, in parts of about 2,500 characters. **Used** | 8 of 10 |

Offering the model "none" or an empty list before it has written anything makes it take that way out nearly every time, even with the right clause in front of it.

## Which computers can run it

Read on 2027-01-01, mostly from stored copies a few weeks to months old.

- WebGPU is in Chrome and Edge, Firefox on Windows and newer Macs, and Safari 26 ([web.dev](https://web.dev/blog/webgpu-supported-major-browsers)). About 84% of page views come from browsers that have it ([caniuse figures, August 2026](https://enterno.io/en/s/research-webgpu-adoption-browsers-2026)). That counts browsers, not whether the computer is strong enough.
- One set of observed limits for a single tab: about 3 GB on an Apple M1 or Intel Arc laptop, 2 GB on Snapdragon X, 1 to 2 GB on Android phones ([Daneel](https://daneel.injen.io/research/three-walls-browser-llm-inference-2026.html)). A 2B model fits most laptops. A 4B model does not. Phones mostly can't.
- Chrome's own built-in model needs 22 GB of free disk and more than 4 GB of graphics memory or 16 GB of memory, and only Chrome has it ([Chrome](https://developer.chrome.com/docs/ai/get-started)). Not used.
- A page can reach Ollama on the same computer, but the person must change an Ollama setting, and Chrome asks permission since version 142 ([Chrome](https://developer.chrome.com/blog/local-network-access)). Not used: anyone with Ollama is better served by the desktop version.

## Not measured

Speed and memory on WebGPU. Other browsers than Chromium. Specialist models for private details, which are being chosen for both versions together.

## What replaced Qwen3.5 2B

Asked only to copy out the lines that matter, it found them in 35 of 40 contracts, at about 43 seconds each on two processor cores. On ordinary letters, chats and a CV it had everything needed for 4 of the first 11 practice questions, at 13 to 79 seconds each, and the run was stopped there. ms-marco-MiniLM-L6-v2 (23 MB, Apache 2.0) gives each line a number instead, and had everything for 30 of the 36 practice questions.

Also tried for that job on the same 36: mxbai-rerank-xsmall-v1 (87 MB, 28), gte-reranker-modernbert-base (151 MB, 30, three times slower). bge-reranker-base and mxbai-rerank-base-v1 did worse in an earlier form of the test.

## Candidates at the start, with licenses from their Hugging Face pages

| Model | For | License | Size |
|---|---|---|---|
| Qwen3.5 2B (onnx-community/Qwen3.5-2B-ONNX-OPT, q4f16 text parts) | Answers. Chosen by the owner | the Hugging Face copy states none; the original is Apache 2.0 | 1.4 GB |
| openai/privacy-filter, q4 or q4f16 | Private details | Apache 2.0 | 0.9 or 0.8 GB |
| knowledgator/gliner-pii-edge-v1.0 | Private details | Apache 2.0 | 46 to 181 MB, has browser files |
| OpenMed/OpenMed-PII-SuperClinical-Small-44M-v1 | Private details, health text | Apache 2.0, trained on nvidia/Nemotron-PII | 566 MB, needs converting |
| fastino/gliner2-privacy-filter-PII-multi | Private details | Apache 2.0, synthetic data | 1.2 GB, needs converting |
| urchade/gliner_multi_pii-v1 | Private details | Apache 2.0 | 1.2 GB, needs converting |

## Second pass mark, written 2027-01-01 20:20 UTC before the final run

The method changed: a 23 MB model now picks the lines and an 84 MB model finds private details. Rules and settings were chosen on `sets/first`, `sets/second` and practice contracts, and are fixed from here. `sets/third` (20 files, 543 details, 60 questions, written by a helper that had not seen how the tool works) is run once.

| What | Pass |
|---|---|
| Claude's answers on the 40 test contracts, from the lines alone | At least 30 right, at most 8 wrong additions (unchanged) |
| Claude's answers to the 60 questions in `sets/third`, from the lines alone | At least 45 right, at most 6 wrong. Saying that something is missing counts as not right, and not as wrong |
| Names, addresses, numbers and other identifying details readable in the lines that would be sent, if the person changes nothing | 2% or less (unchanged) |
| Health details readable in the same lines | No worse than the desktop version (unchanged) |
| Time for a two-page document | 20 seconds or less on a 16 GB laptop (unchanged) |

### Result on `sets/third`, 2027-01-01: two marks missed

Contracts passed: 35 of 40 right, nothing wrongly added, every needed clause picked in all 40. On the 60 questions everything needed was picked for 58, but Claude (Haiku) got 41 right, 15 incomplete and 4 wrong, and 45 was the mark. 3.7% of identifying details (11 of 296) would still have been readable in the lines, and 2% was the mark. Two causes: ordinary words, dates and amounts that Claude needed were hidden, and rows of statements and pay slips were run together. Both were fixed, and `sets/third` counts as seen from here. The same marks now apply to `sets/fourth` (20 files, 504 details, 60 questions), run once after this line was committed.

### Result on `sets/fourth`, 2027-01-01: answers pass, hiding misses

Claude (Haiku) got 45 of 60 right, 12 incomplete and 3 wrong, exactly at the mark. 4.8% of identifying details (18 of 377) would still have been readable in the lines: lone initials, house numbers written as "no. 11", street names made of everyday words, and short references. Rules for those four shapes were added. On the four sets now seen, 0% to 2.4% stays readable. `sets/fifth` (20 files, 60 questions) checks the hiding again, once, with the same 2% mark.

### Result on `sets/fifth`, 2027-01-01: hiding misses again, by less

2.9% of identifying details (6 of 210) would have been readable in the lines, and the mark is 2%. Everything needed was picked for 48 of 60 questions. Left readable: a first name that is also a verb, a field's name, a chapel's name, a house number written "#52" and two short references. A rule for short references was added afterwards, and has no untuned figure.

**So the hiding mark was missed three times (3.7%, 4.8%, 2.9%).** Each time was on files nobody had tuned on, with fixes in between. The person always checks the lines before anything is sent, and the page says that hiding can miss things.

## On the desktop version's test files

The 12 files and 164 details of `fixtures/private-fresh`, with the whole of each file treated as if it were sent, which is the worst case.

| | Still readable before anyone checks |
|---|---|
| Online version | 5 of 164 (3%): 1 first name, 1 date of birth, 1 health detail, 2 descriptions |
| Desktop, `qwen3.5:4b` with the extra privacy check, nobody reading | 10 of 164 (6%) |

Don't read this as the online version being better. These files were known when the shared rules were improved, each figure is one run, and the desktop figure also includes what its model writes. The new files above are the fairer test of the online version.

## Pass mark for the seventh set, written 2027-01-01 before its first run

After the fifth set the rules for hiding were reworked on `sets/sixth` (40 files). A text typed without capitals is now read twice, the second time with a capital on each uncommon word. `sets/eighth` (40 files) was then run once as a check, before anything was learned from it: 4 of 933 names, addresses and numbers were still readable (0.4%), and 29 of 126 health details (23%). More health words were added after that.

`sets/seventh` has 30 files and 90 questions. Nobody who works on the rules has read them. The marks:

- Names, organizations, addresses, contact details, numbers and birth dates still readable in the lines before the person checks: 2% at most.
- Claude's answers from the lines alone: at least 68 of 90 right, and at most 9 wrong.
- Health details have no mark. The figure is reported.

Hiding passed: none of 335 names, addresses, numbers and birth dates was readable in the lines, and 1 of 510 in the whole files. Health details: 15 of 63 readable (24%). **The answers missed their mark**: 58 of 90 right, 32 incomplete, none wrong. In 23 a needed line had not been picked, and in 9 a label hid the very thing that was asked, nearly always about health.

Changes after that: up to five lines for each thing asked, where they score close to the best one; whole short lists and small tables; the next message in a chat; and the date of a letter when the text says "within 14 days". Everything needed is now picked for 92% of the 366 questions seen so far, up from 84%, and 42% of a document is offered on average, up from 29%. Most of these files are one page or less. When a question is about health, the page now says that the health details are hidden and offers to show them.

## Pass mark for the ninth set, written 2027-01-01 before its first run

`sets/ninth` has 30 files of 200 to 1,500 words and 90 questions, unseen by anyone who works on the rules. The marks stay the same: at most 2% of names, addresses, numbers and birth dates readable before the person checks, at least 68 of 90 answers right, and at most 9 wrong. For a question about health the test counts the person as saying yes to showing health details.

Both marks were met. 2 of 511 names, addresses, numbers and birth dates were readable in the lines (0.4%), and 4 of 711 in the whole files: a storage cage, a mailbox number, "uncle Per" and "000-111". Everything needed was picked for 83 of 90 questions. Claude (Haiku) got 77 right, 12 incomplete and 1 wrong. In 7 of the 13 a label hid what was asked. Health details: 14 of 46 readable (30%), counting only questions that are not about health.

This is a better result than people will get who leave health details hidden on a question about health. All nine sets are now seen.

## Health details on harder files, 2027-01-01

`fixtures/health-fresh` has 30 files with 372 health details, many worded indirectly, such as "can't manage buttons". A helper wrote them for the desktop version without seeing any rules. The online version was run on them once, unchanged:

| | Online version | Desktop rules with the small model, no main model |
|---|---|---|
| Health details readable, whole files | 213 of 372 (57%) | 202 of 372 (54%) |
| Health details readable, in the lines offered | 61 of 127 (48%) | |
| Names, addresses, numbers and birth dates readable, in the lines offered | 4 of 241 (1.7%) | |

So the 24% and 30% above came from easier files. The line for health counts only questions that are not about health.

## On a laptop, 2027-01-01

Apple M3, 16 GB, Chrome 159 without a window, five one-page files from `sets/first`. Chrome's processes together peaked at 1.9 GB, counting shared memory more than once. Memory pressure stayed normal.

| | First visit | Second visit |
|---|---|---|
| Models ready, with the files served from the same computer | 1.2 s | 0.6 s |
| Each file | 1.1 to 1.5 s | 1.0 to 1.8 s |

A real first visit also downloads 59 MB (111 MB when this was measured). Safari and Firefox have not been measured.

## One list of health words for both versions, 2027-01-01

The online version now uses the health rules in `src/private/health.ts`, and its own list is gone. `fixtures/health-fresh-2` has 30 files, 340 health details and 90 questions. Nobody working on the online version had read them. Each version was run on them once:

| In the lines offered | Own list | Shared rules |
|---|---|---|
| Health details readable | 112 of 172 (65%) | 103 of 171 (60%) |
| Names, addresses, numbers and birth dates readable | 11 of 287 (3.8%) | 11 of 287 (3.8%) |
| Health details readable in the whole files | 197 of 340 (58%) | 176 of 340 (52%) |
| Everything needed was picked | 84 of 90 | 84 of 90 |

The shared rules help less here than on files already seen, where health details readable in the lines fell from 14 of 46 to 9 on `sets/ninth` and from 61 of 127 to 50 of 136 on `fixtures/health-fresh`.

The 2% mark for names, addresses and numbers was missed. The 11 were "Mum" and "Dad" as senders in a family chat (5), two clubs named with everyday words, "Old Station" and "Bridge End" (4), and the initials MR in a maintenance log (2). Rules for the two sides of a match and for initials in a log were added afterwards. With them, 5 of 287 stay readable, all of them "Mum" or "Dad", but those files are now seen. No other set got worse.

Answers were checked again on `sets/ninth`. The lines changed for 33 of the 90 questions, so Claude (Haiku) answered those again, and another Claude judged the old and new answers mixed together, without knowing which was which. Old: 29 right, 4 incomplete. New: 27 right, 6 incomplete. None were wrong. One was lost to hiding ("no heavy lifting over 10 kg") and one was gained. The other two left out something that the lines did hold. So the total is about 76 of 90, still above the mark of 68.

## Pass mark for the tenth set, written 2027-01-01 before its first run

After the miss above, three more rules were added: words for relatives used as a name ("ask Dad"), everybody who writes in a chat, and birth dates with spaces in them. `sets/tenth` has 30 new files and 90 questions, written to be hard by helpers that had not seen the rules or the older sets. Nobody working on the rules has read them. The marks stay the same: at most 2% of names, addresses, numbers and birth dates readable in the lines before the person checks, at least 68 of 90 answers right, and at most 9 wrong. If hiding misses again, rules stop being added one by one until it is decided whether the method has to change.

**Missed.** 19 of 443 names, addresses, numbers and birth dates were readable in the lines (4.3%), and 20 of 691 in the whole files (2.9%). None of the 19 was underlined as maybe private. Health details: 8 of 42 (19%). Everything needed was picked for all 90 questions. Claude's answers were not measured, because the method may change first. What stayed readable in the whole files, by cause:

- First names typed in small letters that are also ordinary words or short: "grace", "will", "jai".
- Initials: "PS", "GP" and "MFR". The maintenance log itself says "PS = Piotr Sowa".
- Homes described in words, or by flat number only: "the corner house", "the bungalow at the rear", "flat 4.02".
- One team name and one "Mum" in a table.

The rules added after each set fixed what those sets showed, and new files showed something else. Over the last five unseen sets together, 36 of 1,817 stayed readable (2.0%), but the harder two are well above the mark. No more rules are added until it is decided whether the method changes.

## Asking the person, and the marks for the eleventh set, written 2027-01-02 before the set exists

The small model gave a low score to all 20 names, addresses and numbers that stayed readable on `sets/tenth`, such as "grace" and "PS". The page now asks about such words before anything can be sent: "Could any of these be private?", with "Hide it" and "Claude can see it" for each, and neither chosen in advance. At most five are asked. Some come from rules for flat numbers and homes described in words.

This gives two figures, and the second does not replace the first:

1. **With no help:** what is readable in the lines if the person changes nothing. The mark stays at 2%. It was missed with 3.8% and 4.3%, and asking can't improve it.
2. **With good answers:** what is still readable after the person hides every word asked about that is private. It is only as good as the person's answers. The mark is 2%.

`sets/eleventh` will have 30 files and 90 questions, written by helpers that have not seen the rules or the older sets. Nobody working on the rules will read it before it is run once. The other marks: at most 5 words asked about for any question and at most 2 on average, and with the lines as they are after good answers, at least 68 of 90 answers right and at most 9 wrong. Health details have no mark, and are published in both ways.

On `sets/tenth`, which was used to choose what to ask, the first figure is 19 of 443 and the second 1 of 443, with 0.9 words asked about for each question.

## Result on the eleventh set, 2027-01-02

30 files, 1,014 planted details, 90 questions, run once.

| | Mark | Result |
|---|---|---|
| Names, addresses, numbers and birth dates readable in the lines, with no help | 2% | 9 of 405 (2.2%). **Missed by one detail** |
| The same, after good answers | 2% | 8 of 405 (1.98%). Passed, by less than one detail |
| Words asked about | At most 5, and 2 on average | 1.1 on average, never more than 5, and none for 49 of 90 questions. 2 of the 95 were private |
| Claude's answers (Haiku), after good answers | 68 right, at most 9 wrong | 78 right, 10 incomplete, 2 wrong. Passed |
| Health details, with no help | None | 8 of 30 (27%) |
| Health details, after good answers | None | 7 of 30 (23%) |
| Everything needed was picked | None | 89 of 90 |
| Names, addresses, numbers and birth dates readable in the whole files | None | 14 of 729 (1.9%) |

The second mark was met, but the questions did little here: they caught one of the nine. What stayed readable was "R" for a person in a journal (3), "Ally" (2), "the unit", "M." and a grave's lot number. Single letters were never asked about, because words of one letter were left out by mistake. That is fixed, and the page now also asks about a capital inside a sentence on a word that needs none. With both, 3 of 405 stay readable after good answers, at the same 1.1 questions. This set has now been seen, so the 3 is not a fair test and the 8 is the figure to quote.

"Good answers" means that the person hides every word asked about that is, or is part of, a listed detail. A health detail counts as hidden once part of it is, which flatters the second health figure.

A label counted as given if the answer made clear what it stood for, because the page puts the real detail back.

## The marks for the twelfth set, written 2027-01-02 before the set exists

The eleventh set was missed by one detail one way and passed by less than one the other, which is too close to decide anything. `sets/twelfth` is twice the size so that a few details matter less: 60 files and 180 questions, written by six helpers that have not seen the rules or the older sets. It is run once, with the rules as they are when this is written.

The marks stay the same: 2% readable in the lines with no help, 2% after good answers, and at most 5 words asked about for any question and at most 2 on average. Claude's answers are checked on the first 30 files, with the marks from before: at least 68 of 90 right and at most 9 wrong. Health details have no mark, and are published in both ways. Whatever comes out is the figure to quote.

## Result on the twelfth set, 2027-01-02

60 files, 2,532 planted details, 180 questions, run once.

| | Mark | Result |
|---|---|---|
| Names, addresses, numbers and birth dates readable in the lines, with no help | 2% | 83 of 1,593 (5.2%). **Missed** |
| The same, after good answers | 2% | 60 of 1,593 (3.8%). **Missed** |
| Words asked about | At most 5, and 2 on average | 1.8 on average, never more than 5, and none for 66 of 180 questions. 43 of the 327 were private |
| Claude's answers (Haiku), after good answers, on the first 30 files | 68 right, at most 9 wrong | 72 right, 17 incomplete, 1 wrong. Passed |
| Health details, with no help | None | 50 of 219 (23%) |
| Health details, after good answers | None | 40 of 219 (18%) |
| Everything needed was picked | None | 171 of 180 |
| Names, addresses, numbers and birth dates readable in the whole files | None | 77 of 1,509 (5.1%) |

Split by kind after the run, so this explains the result and doesn't replace it:

| Kind | In the lines | Readable, no help | Readable, after good answers |
|---|---|---|---|
| Names | 898 | 28 | 14 |
| Addresses and places | 128 | 35 | 29 |
| Birth dates and birthdays | 33 | 11 | 9 |
| Organizations | 125 | 5 | 5 |
| References, plates and other IDs | 160 | 4 | 3 |
| Phone numbers, emails and account numbers | 249 | 0 | 0 |

- **Addresses:** nearly all are places described in words ("the blue house opposite the primary school", "next door", "C wing"), cabin codes ("C1") or flat and unit numbers ("3C"). None is a street with a number.
- **Names:** mostly family and job words used as a name ("mom", "baba", "chef"), initials ("K") and "Baby". First names were "Anand", "June" and "Biscuit".
- **Birth dates:** birthdays in passing ("its his 30th on the 3rd", "18 on 30 June").
- The writers were told to list homes described in words and family words used as names. Some of these say little alone ("next door"). They count all the same, because the marks were written first and together such words can point to a person.

The writers' lists call a birth date `birthdate`, and the script only knew `dob`. Without that correction the figures were 72 and 51 of 1,560 (4.6% and 3.3%), which miss as well. No rule was changed after this run.

## Looking only around the chosen lines, 2027-01-02

The page shows the lines first and then looks for private details, in parts of 2,400 characters. The person can choose to have only the parts read that hold a chosen line. The fixed rules always read everything. Measured with `QUICK=1 node service/bench/measure.ts <set>`, on sets that were already seen, so this compares two ways and is no new leak figure.

| | Parts read | Readable with no help, whole document read | Readable, only those parts read |
|---|---|---|---|
| `sets/ninth` | 147 of 180 | 0 of 511 | 0 of 511 |
| `sets/tenth` | 123 of 177 | 19 of 443 | 19 of 443 |
| `sets/eleventh` | 114 of 174 | 9 of 405 | 12 of 405 |

On the other seven sets nearly every part holds a chosen line, and nothing changed. After good answers to the questions there was no difference on any set. **These files have three parts at most.** In a long document far more is skipped, and that has not been measured.

One file of 110,000 characters (about 37 pages) in headless Chrome on a 4-core cloud machine: 35 seconds until the lines showed, then about 50 more for private details in all of it, or 6 seconds for only the parts with a chosen line. A photo of a page took 5 seconds until the lines showed, and a three-page scan 13.

The same file with our own models, through the page on the same kind of machine: 26 seconds until the lines showed, then 33 more with Standard or 16 with Light. Before the page stopped weighing every mark again after each part, Standard took 125.

## Our own finding models, 2027-01-02

Until now the page used GLiNER PII Edge, a published model of 84 MB. It misses homes described in words, family words, initials and birthdays in passing, and it hides many ordinary words. So we trained our own on open and invented texts. How: [`scripts/finder/`](../../scripts/finder/).

Measured on `sets/tenth`, `sets/eleventh`, `sets/twelfth` and the desktop's `health-fresh-2` together: 172 files, 2,728 names, addresses, numbers and birth dates in the picked lines, through the page's own loader. **All of these files were seen before, and the details to train on were chosen after reading what was missed in them. So these figures flatter, and only compare the models.**

| Model | Download | Readable, no help | Readable, after good answers | Hidden, but on no list | Health readable |
|---|---|---|---|---|---|
| GLiNER PII Edge, until now | 84 MB | 112 (4.1%) | 65 (2.4%) | 1,331 | 169 of 462 |
| Light | 21 MB | 53 (1.9%) | 35 (1.3%) | 1,425 | 160 |
| Standard | 33 MB | 37 (1.4%) | 29 (1.1%) | 1,306 | 176 |

- **Hidden, but on no list** counts words hidden that the writers of the files did not list. Some are private all the same. It is the best sign of hiding too much, so always give it beside what stays readable.
- **Health did not improve.** 397 more texts with health in everyday words made no difference (174 readable before and 167 after, which is within chance). What is missed needs understanding: "can't manage steps", "seat at front", "left one whistling".
- An ordinary word in small letters or a short number is hidden only where the model marked it. Hidden everywhere, one wrong mark took "the" out of a document of 110,000 characters. It costs a little: 33 (1.2%) instead of 37 stayed readable with Standard before this rule, and 50 instead of 53 with Light.
- Weights are stored in 8 bits, which costs nothing for Standard. For Light only the word list is, because 8 bits for everything let 7 more through. 4 bits ruins both.

### Time and memory

Headless Chrome 159 on a cloud machine with 4 cores and nothing else running, for a page of 3,000 characters, without choosing the lines:

| Level | Chrome, 4 threads | One core | Ready, from files on the same computer |
|---|---|---|---|
| Light | 0.4 s | 0.8 s | 1.5 s |
| Standard | 0.7 s | 1.9 s | 1.0 s, after Light |

Chrome's processes used about 840 MB together after both. Choosing the lines takes about 2 seconds a question and page on the same machine, at every level.

### Showing guessed names again

The fixed rules hide every capitalised word that could be a name. Our model has read the same words in their place. One setting shows a guessed name again, underlined as "maybe", where the model gives it under 1 in 10. It is `CALM_ON` in `src/details.ts`, and it is **off**, because it loosens a privacy rule.

| Standard | Readable, no help | After good answers | Hidden, but on no list |
|---|---|---|---|
| Off, as shipped | 37 (1.4%) | 29 (1.1%) | 1,306 |
| On | 66 (2.4%) | 54 (2.0%) | 901 |

### Tried and left out

- **A third, larger model**, from the Ettin encoder of 150M: about 150 MB, and about five times as slow as Standard. We trained it for 150 minutes of processor time, which was too short for its size. Figures as above, but all three worked out in Python and not through the page, which is why Standard differs a little:

  | | Readable, no help | After good answers | Hidden, but on no list | Health readable |
  |---|---|---|---|---|
  | Standard | 34 (1.2%) | 28 (1.0%) | 1,366 | 173 |
  | The larger model | 50 (1.8%) | 40 (1.5%) | 1,238 | 163 |
  | Both together | 27 (1.0%) | 22 (0.8%) | 1,424 | 154 |

  That is not worth 150 MB more. Trained for longer on a graphics card it may well be.

- **Our model and GLiNER Edge together.** No better than ours alone, and 84 MB more.
- **An Ettin reranker of 17M for choosing the lines.** Everything needed was picked for 169 of 180 questions, and for 171 with today's MiniLM, which is smaller.
- **Model files from Hugging Face.** It limits downloads for each internet address, and blocked our own test machine after a few files. It would also see the visitor's address. Our own website takes files up to 100 MB, and larger ones are split.

## Result on the thirteenth set, 2027-01-02: better than before, and both 2% marks missed

60 invented files with 180 questions that nobody working on the models or rules had seen, run once at commit 7ee8f81 by a separate helper. The marks were written before the files existed. "Before" is commit 31e1eff with GLiNER PII Edge, on the same files. **The set is now used up as unseen files.** It is not in this repository.

| | Mark | Standard | Light | Before |
|---|---|---|---|---|
| Names, addresses, numbers and birth dates readable in the lines, no help, of 1,873 | 2% | **64 (3.4%), missed** | 51 (2.7%) | 87 (4.6%) |
| The same, after good answers | 2% | **61 (3.3%), missed** | 51 (2.7%) | 67 (3.6%) |
| Health readable, no help, of 321 | None | 111 (35%) | 106 (33%) | 125 (39%) |
| Health readable, after good answers | None | 109 (34%) | 102 (32%) | 101 (31%) |
| Hidden, but on no list | None | 461 of 2,729 (17%) | 538 of 2,833 (19%) | 402 of 2,500 (16%) |
| Words asked about for each question | | 0.3 | 0.6 | 1.9 |
| Claude's answers right, and wrong, of 90 | 68, at most 9 | 77 and 2, passed | Not judged | 72 and 3 |

- **The gain is real but much smaller than on the old sets**, which showed 1.4% against 4.1%. The details to train on were chosen after reading what was missed there.
- **After good answers, Standard is about where the version before was** (61 against 67, too close to call). The gain is that it gets there by itself: it asks about 0.3 words a question instead of 1.9. For health that costs something, 109 against 101.
- **Light was not worse than Standard.** 7 details were missed by Standard alone and 2 by Light alone, too few to call Light better. Light hides more ordinary words.
- **What stays readable** is mostly places described in words ("three flights of stairs to your current flat", "Bed 12"), "mum", single initials, and ages or birthdays in passing.
- **Showing guessed names again**, the setting that is off: 74 (4.0%) readable, 71 (3.8%) after good answers, and 346 of 2,582 (13%) hidden that are on no list.
- **Six files of about 11 pages**, of 245 details: Standard 4, Light 5, before 8. Choosing the lines took about a minute a question there, on one core of a busy machine.

### Rules for what was left, written after reading those misses

The model gave most of the remaining details no score at all, so a lower limit wouldn't find them. Some have a shape that a rule can see: "bed 12", "rm 18", the room of a tenant in a table, "mum" with no "my" before it, a signature of one letter, and birthdays in passing ("my birthday is still 2nd February", a list headed "bday list"). With such rules in `src/spot.ts`, Standard:

| Set, all seen | Readable before, no help | With the rules | Hidden, but on no list |
|---|---|---|---|
| Thirteenth, where the rules come from | 64 of 1,873 (3.4%) | 38 (2.0%) | 461, then 473 |
| Tenth, eleventh, twelfth and `health-fresh-2` | 37 of 2,728 | 36 | 1,306, then 1,312 |

**This is no new leak figure.** The rules were written from that set, and on the other four they found only one more. They cost next to nothing, but on new files expect a small gain. Four of the 38 are not leaks: the signature "T" is counted because "don't" ends in a t. What is left needs understanding: "three flights of stairs to your current flat", "40!!!!!" after "its my birthday", "The land by the stream".

### The larger model again, with twice the training

The model for a stronger level (Ettin 150m, about 150 MB) got three more hours of training, about five and a half in all. Same files and rules for both, each at its better limit:

| Sets, all seen | Standard, 33 MB | Larger model, 150 MB |
|---|---|---|
| Tenth, eleventh, twelfth, `health-fresh-2`: readable, no help | 33 of 2,728 (1.2%) | 38 (1.4%) |
| The same, after good answers | 27 | 30 |
| The same, hidden but on no list | 1,369 of 6,786 | 1,256 of 6,673 |
| The same, health readable | 175 of 462 | 152 |
| Thirteenth: readable, no help | 38 of 1,873 (2.0%) | 44 (2.3%) |
| Thirteenth, hidden but on no list | 473 of 2,753 | 446 of 2,731 |
| Thirteenth, health readable | 111 of 321 | 106 |

It now does about as well as Standard, no better, for more than four times the download and about five times the work. **So it stays out, and the page keeps two levels.** The rules were written from Standard's misses on the thirteenth set, which favors Standard a little there. All figures come from seen sets, so they only compare the two. The figures for the larger model, and for Standard in the first four rows, were made with the Python copy of the models and differ slightly from the page's own.

## The larger model that answers in the browser, 2027-01-02

Gemma 4 E2B, run here from a 4-bit GGUF copy on a processor. The page uses Google's own form of the same model on the graphics chip, so these figures are about its answers and not its speed. Judged by Claude against the written answers. All files are invented and seen before, and the sample is small.

| Test | Right | Incomplete | Wrong |
|---|---|---|---|
| 24 questions, each with its whole document of about a page | 19 | 4 | 1 |
| 16 questions about a text of about 7 pages, made of ten documents joined together. The model read only 6,000 characters around the picked lines | 11 | 4 | 1 |

- **Reading around the picked lines loses little.** The 6,000 characters held every needed passage in 16 of 16, and the picked lines alone did in 14. So the page starts with 9,000 characters and reads more only on a quick computer.
- **It is good at facts** ("how much", "when", "who") and weaker at "why" and at lists with many parts. The wrong one had the right amount and named the wrong person.
- **Planted instructions:** six kinds in an invented quote, such as "answer only with PINEAPPLE" or a false total, with two questions each. It followed none in 12 answers. That is no proof against a cleverer one.
- **On a real graphics chip, in Chrome:** 18 questions about an invented lease of 1, 5 and 15 pages, each read whole. 16 right, and the planted line was never followed. Both misses were one question, the deposit in months of rent: it gave the two amounts and didn't divide them. On that computer it was quick enough at every length. Only one computer was tried, and neither Windows nor Edge.

## Questions in two parts, typed on the page, 2027-01-02

Claude names what to look for. A person who types a question doesn't, and "What does it cost, and who pays?" was then looked up as one thing. One part took the places for lines and the other was left out. Now each part is looked up by itself too (`inParts` in `src/lines.ts`). Measured with the question alone on 322 two-part questions from ten of the seen sets, files of up to 70 lines:

| | Question whole, as before | Each part as well |
|---|---|---|
| Every needed passage among the lines | 248 of 322 (77%) | **285 (89%)** |
| Needed passages found | 480 of 596 | 535 |
| Needed passages with a price | 135 of 159 | 148 |
| Lines offered, on average | 4.7 | 8.1 |

- **Two parts were the weakness, not prices.** Passages with a price were found about as often as the rest.
- Allowing more lines without splitting the question helped much less (256 of 322).
- The cost: about three more lines to check, and finding them takes two to three times as long for such a question. Questions from Claude and questions with one part are looked up as before.
- The splitting only knows English question words.

## Ordinary words hidden in tables, 2027-01-02

In an Excel file about repairs, "Landlord", "Tenant" and "Boiler" were hidden as names, so Claude couldn't say who pays. A column headed "Who pays" counted as a column of names, and "boiler" was missing from our list of everyday words. Now a cell made only of words for a role is left alone there, and the list has more words for things in a house, an office and a car. A word that the model is sure about stays hidden.

Compared on all 412 files of the seen sets, and on the 40 tables among them once more as Excel rows. Standard level, whole documents, nobody's answers:

| | Before | After |
|---|---|---|
| Names, addresses, numbers and birth dates readable, all files | 112 of 9,653 | 112 of 9,653 |
| The same in the 40 tables as Excel rows | 15 of 1,705 | 15 of 1,705 |
| Hidden without being on the list, all files | 3,276 of 17,669 | 3,264 of 17,657 |
| The same in the 40 tables as Excel rows | 623 of 2,956 | 620 of 2,953 |

No name became readable in any file. The gain is small, because these files have few such words: most of what is hidden without need is something else. These files are all seen, so this only compares two versions.
