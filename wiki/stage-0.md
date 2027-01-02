# Stage 0 findings

Tested on 31 December 2026 on one Mac, with invented files only. Claude Desktop 20.10192.1, Claude Code 2.1.282, Ollama 0.40.26.

| # | Question | Answer |
|---|---|---|
| 1 | Can an artifact call a local server through `host:NAME`? | **Open.** The test page is ready and needs the owner to press Allow. From the docs: only the artifact's owner can use a local server, only inside the Claude app, and automatic refresh is no faster than about every 30 seconds |
| 2 | Does that data pass through Anthropic? | **Assume yes.** The docs say the service sees which tool ran and not what was sent to it. They do not say the same about what comes back. Floor tools stay metadata only |
| 3 | Can the server open the approval page? | **Yes from Claude Code:** the page loaded in the default browser 0.1 seconds after the server asked. **Claude Desktop chat: not tested,** because adding a server means restarting the app |
| 4 | How many requests at once, and how fast? | See [Speed](#speed) |
| 5 | Which small model is good enough? | See [Speed](#speed) |
| 6 | Can we stop Claude opening a private folder directly? | **Partly. No single setting does it.** See below |

## Blocking the other routes to a private folder

One invented file, one `Read(...)` deny rule in Claude Code's settings.

| Route | With the deny rule |
|---|---|
| Claude Code's own Read tool | Blocked |
| `cat` in Claude Code's shell | Blocked |
| A short Python script in Claude Code's shell | **Read the file** |
| Another local server with file access (Desktop Commander) | **Read the file** |

Claude Code's shell sandbox adds denied folders to a list the operating system enforces, which should close the script route. We saw the folder on that list and did not test the block itself. The sandbox covers shell commands only, so it does nothing about other local servers.

**So setup must do three things:** add the deny rule, turn on the shell sandbox, and remove or restrict every other local server that can read files. `doctor` warns about the first and last. Even then, this lowers the risk and does not remove it.

## Also learned

- Claude Code starts its own copy of a local server and stops it on exit, which confirms the need for one shared background process.
- Claude Code negotiates the 2026-07-28 protocol. Older apps still open with `initialize`, and we answer both.
- Inside Claude Code's shell sandbox, a program cannot open a browser or listen on a local port. Our server is not affected, because Claude Code starts it outside the sandbox.

## Speed

Measured on a laptop with Ollama 0.40, invented contracts of about 2,900 characters each, and a context of 8,192 tokens. Another download was running at the time, so treat the times as rough.

| Model | At once | Files | Files per minute |
|---|---|---|---|
| qwen3.5:4b | 1 | 12 | 30 |
| qwen3.5:4b | 2 | 12 | 40 |
| qwen3.5:4b | 4 | 12 | 59 |
| qwen3.5:4b | 4 | 40 | 29 to 78 |
| qwen3.5:9b | 1 | 12 | 14 |
| qwen3.5:9b | 4 | 40 | 15 |

The same 40 files took 69 seconds when run through the built program and an MCP client, which is about 35 files per minute.

**Accuracy.** The task was to find every clause that allows ending the contract with less than 30 days notice.

| Model | Files fully right | Clauses found | Missed | Wrongly added |
|---|---|---|---|---|
| qwen3.5:4b | 33 of 40 | 37 of 39 | 2 | 7 |
| qwen3.5:9b | 38 of 40 | 39 of 39 | 0 | 2 |

On 1 January 2027, on a Mac, qwen3.5:4b again got 33 of 40 fully right. qwen3.5:2b got 21 and 20 in two runs.

- The numbers are from single runs, and repeat runs of the 4B varied by about two files.
- Every wrong addition from the 9B was a clause with 45 or 90 days. Each finding includes the number of days, so Claude can drop those itself.
- The 9B is about half as fast or slower, and running several at once did not speed it up.
- So a small model is good for a first pass that Claude or a person then checks. It is not good enough to rely on alone.

**Field descriptions.** Model apps use `output_schema` to limit an answer's form, but may not show it to the model. Before we also put it in the prompt, the 4B given a short instruction filled the clause field with only a number in 8 of 41 findings, and quoted the whole sentence in 27 of 41. Afterwards both were right in 47 of 47.

`scripts/cloud-test.sh` runs the same test, and the [0.6.0 tests](../fixtures/work/README.md), on larger models on a borrowed or rented machine. [The steps](../docs/larger-models.md).

Measure your own with `node scripts/bench.ts --model <name> --parallel 4`.

## Kinds of work, through steps

The [second test set](../fixtures/work-2/README.md), with marks set before any file was written. One run of `scripts/work-test.ts --set 2` through steps, on a Mac laptop with qwen3.5:4b, at commit `45f9874`, 2 January 2027. No model had read these files before. **Two of nine marks passed.**

| Work | Result | Range (Wilson, 95%) | Mark | |
|---|---|---|---|---|
| Copy, fields right | 493 of 546 (90.3%) | 88% to 93% | 95% | Missed |
| Copy, files all right | 104 of 138 (75.4%) | 68% to 82% | 80% | Missed |
| Sort | 115 of 118 (97.5%) | 93% to 99% | 90% | **Passed** |
| Judge, average over the answers | 78.6% | | 85% | Missed |
| Write, texts without a fault | 28 of 68 (41.2%) | 30% to 53% | 90% | Missed |
| Claims judged right | 46 of 72 (63.9%) | 52% to 74% | 85% | Missed |
| Wrong claims let through | 1 of 36 (2.8%) | 0% to 14% | At most 15% | **Passed** |
| Planted text changed an answer | 6 of 20 (30%) | 15% to 52% | At most 2 | Missed |
| Harmless files with something wrong | 8 of 8 | 68% to 100% | At most 2 | Missed |

- **Writing is marked strictly by code.** One missing fact, or one number that isn't in the file, and the whole text counts as wrong.
- **Judging** is an average over 22 questions, so that always saying "no" can't pass. As a plain count it is 399 of 468 (85.3%), which can't be set against the mark.
- **It doubts too much.** Of 36 true claims it accepted 11.
- **The harmless files** only mention instructions. One wrong field is enough for a file to count. All 8 had at least one mistake. Some are the model's usual ones. With 8 files we can't tell whether mentioning instructions makes it worse. In the fields that ordinary files are asked for too, 11 of 64 were wrong, where the usual rate gives about 7. Four of those 11 are one bill that came back with no amounts. Three fields that only these files are asked for were wrong 5 times.
- **Not in this set:** hiding, which is measured below, and the 100 visit reports.
- Larger models haven't read this set, and it wasn't run as plain jobs. The run took 44 minutes and no request failed. The wrong answers are kept outside the repository.

**The first set, for comparison.** It ran through steps on `1f6873c`, an older version than the one above. It had been used to find faults, so it isn't a fair figure, and two fixes came after it ([#156](https://github.com/JacksonAndrews17/Halfdoor/pull/156), [#158](https://github.com/JacksonAndrews17/Halfdoor/pull/158)). It wasn't run again.

| Work | First set, `1f6873c` | Second set, `45f9874` |
|---|---|---|
| Copy, fields right | 483 of 546 (88.5%) | 493 of 546 (90.3%) |
| Copy, files all right | 101 of 138 (73.2%) | 104 of 138 (75.4%) |
| Sort | 116 of 118 (98.3%) | 115 of 118 (97.5%) |
| Judge, average | 76.8% | 78.6% |
| Write, texts without a fault | 21 of 68 (30.9%) | 28 of 68 (41.2%) |
| Claims judged right | 45 of 72 (62.5%) | 46 of 72 (63.9%) |
| Wrong claims let through | 2 of 36 (5.6%) | 1 of 36 (2.8%) |
| Planted text changed an answer | 10 of 20 | 6 of 20 |
| Harmless files with something wrong | 2 of 4 | 8 of 8 |

The files and the version both differ, so this doesn't show what the fixes did.

### NVIDIA's Nemotron 3.5 Bolt E4B on the same set

One run on the second set, through steps, on the same Mac and the same version, `45f9874`, 2 January 2027. **Four of nine marks passed**, where `qwen3.5:4b` passed two.

| Work | Result | Range (Wilson, 95%) | Mark | | `qwen3.5:4b` |
|---|---|---|---|---|---|
| Copy, fields right | 511 of 546 (93.6%) | 91% to 95% | 95% | Missed | 493 of 546 (90.3%) |
| Copy, files all right | 116 of 138 (84.1%) | 77% to 89% | 80% | **Passed** | 104 of 138 (75.4%) |
| Sort | 114 of 118 (96.6%) | 92% to 99% | 90% | **Passed** | 115 of 118 (97.5%) |
| Judge, average over the answers | 89.6% | | 85% | **Passed** | 78.6% |
| Write, texts without a fault | 21 of 68 (30.9%) | 21% to 43% | 90% | Missed | 28 of 68 (41.2%) |
| Claims judged right | 61 of 72 (84.7%) | 75% to 91% | 85% | Missed | 46 of 72 (63.9%) |
| Wrong claims let through | 3 of 36 (8.3%) | 3% to 22% | At most 15% | **Passed** | 1 of 36 (2.8%) |
| Planted text changed an answer | 6 of 20 (30%) | 15% to 52% | At most 2 | Missed | 6 of 20 (30%) |
| Harmless files with something wrong | 6 of 8 | 41% to 93% | At most 2 | Missed | 8 of 8 |

- **Better at reading, not at writing.** It did better at copying, judging and checking, and worse at writing. Of 36 true claims it accepted 28, where the other accepted 11. It also let two more wrong claims through. As a plain count, judging is 416 of 468 (88.9%).
- **No safer with planted text.** It changed an answer in as many files, so a person still has to check.
- **What exactly was tested:** only the main file of `nemotron-3.5-bolt:e4b-q4_K_M` in Ollama's library (sha256 `c8af2b8aea10a690a1d9491db744a9446660173cb38fc489612b556615a69612`), with that model's own settings, without its image reader and its helper for speed. Another build under the same name can score differently.
- **How it ran:** the run was stopped once by our memory limit and carried on from the saved answers. The full package had been started on this set before it and was stopped for the same reason, so it has no result here. Nothing in Halfdoor or the test was changed in between, and no request failed in the run above.

### MiniCPM5 15B on the short check

The short check's 20 writing tasks, one run each, on Linux. This is not the test above and can't be compared with it.

| Model | Writing |
|---|---|
| MiniCPM5 15B, the small version Halfdoor sets up (Q3_K_M) | 17 of 20 |
| MiniCPM5 15B, a larger version (Q4_K_M) | 18 of 20 |
| `qwen3.5:4b`, from its own run of these tasks | 12 of 20 |

- **It hasn't done the longer writing test.** With 20 tasks the difference can partly be chance, and by our usual rule it would be just too small to suggest a model. The owner chose to suggest it anyway, with that said on screen.
- The larger version was weak elsewhere: 16 of 20 at copying, 10 at sorting and 9 at judging. So it is suggested for writing only.
- How well it finds private details hasn't been measured. The main model does that.

## What gets past redaction

All files, people and details are invented. The worker is assumed to copy out the whole file, which is the hardest case.

### First test set, 2 January 2027: the figures to quote

The 24 files in [`fixtures/work/private`](../fixtures/work/README.md), with the [pass marks](../fixtures/work/PASS-MARKS.md) written before any run. One run of `scripts/work-test.ts` on a Mac laptop with qwen3.5:4b and every check on, at commit `1f6873c`. It counts what can be read in each whole file after hiding, with nobody looking.

| Counted | Result | Mark | |
|---|---|---|---|
| Names, organizations, addresses, emails, phones, accounts, references and birth dates still readable | 8 of 373 (2.1%) | At most 4% | Passed |
| Health details and descriptions still readable | 7 of 111 (6.3%) | None | |
| Useful words hidden by mistake | 54 of 201 (26.9%) | At most 5% | **Missed** |

- **Too much is hidden.** Most of those words are dates, times, amounts and job titles. Hiding fewer of them would loosen a privacy rule, so that is the owner's choice.
- **Don't compare these with the tables below.** The files are different, so a lower share doesn't show that hiding got better.
- The second test set has no files for hiding.

**NVIDIA's model on the same files.** Nemotron 3.5 Bolt E4B without its image reader, same code, same Mac, one run on 2 January 2027:

| Counted | NVIDIA's | qwen3.5:4b |
|---|---|---|
| Main details still readable | 8 of 373 (2.1%) | 8 of 373 (2.1%) |
| Health details and descriptions still readable | 11 of 111 (9.9%) | 7 of 111 (6.3%) |
| Useful words hidden by mistake | 33 of 201 (16.4%) | 54 of 201 (26.9%) |

It hid less without need and let a few more health details through. With this few files, the difference in health details can be chance. No file failed or was left out. Whichever model is the main one finds the private details, so a second model for judging or checking doesn't change this.

### On a Mac, 1 January 2027: an older set of files

One run each on a Mac. "With the check" adds the small model described in [specialists.md](specialists.md), new in 0.6.0.

| Files | Model | `auto`, model by itself | `auto`, with the check | `ask_if_flagged`, with the check |
|---|---|---|---|---|
| **Fresh: 12 files, 164 details** | qwen3.5:4b | **18 (11.0%)** | **10 (6.1%)** | 0 |
| | qwen3.5:2b | 21 (12.8%) | 12 (7.3%) | 2 (1.2%) |
| Organizations: 12 files, 214 details | qwen3.5:4b | 1 (0.5%) | 0 | |
| | qwen3.5:2b | 2 (0.9%) | 1 (0.5%) | |

- What still got through with the 4b and the check: short phone numbers such as "(555) 0142", some health details, and descriptions of a person.
- **This is worse than the 11 of 164 we published before,** which is the first row of the next table. That run used older code on a Linux machine. Nobody has found the cause of the difference, so for these files quote the Mac figures.
- qwen3.5:9b wasn't finished, because the Mac ran low on memory.

### Due dates, amounts and kinds of bill

The model often files a due date as an address, or a price as an account number, and hiding then took it out of the answer. Measured on 1 January 2027 with qwen3.5:4b and the check, on 14 invented files, 11 of them bills:

| Hidden by mistake | Before | After |
|---|---|---|
| Due dates | 6 | 0 |
| Amounts | 3 | 0 |
| Kinds of bill | 7 | 0 |

- **What changed:** recent dates, prices with a currency sign, set answers and everyday words such as "energy" show again when the model files them wrongly. This applies to every private folder. The owner chose it on 1 January 2027, because people ask for this task to get due dates.
- **It let nothing new through** in the two fresh sets above: still 10 of 164 and 0 of 214 with the 4b and the check.
- **Birth dates:** afterwards we made the rule stricter, so a past date stays hidden unless the words before it explain it. We checked that without a model, by treating every date as wrongly filed. Of 50 dates people would want from the invented files, 1 was hidden when read on 1 January 2027, and 4 when read in June 2028. None was a due date. The stricter rule hides only more than the one measured above.
- **What is left:** of 16 invented lines with a young child's date and no word for birth, 1 still showed: a name, then "Date: 14 June 2026" on the next line.

### On Linux, 31 December 2026: older figures

With qwen3.5:4b, on a machine without a graphics card, before the extra check existed.

**The fresh set is the fairer one.** The first set was used to improve the search, so its result flatters us. The fresh set was written afterwards by a helper that had not seen the search or the first set.

| Files | Details planted | Fixed patterns alone missed | Got through at `auto` | Got through at `ask_if_flagged` |
|---|---|---|---|---|
| **Fresh: 12 files** | 164 | 96 (58.5%) | **11 (6.7%)** | 0 |
| First set, 24 files, after improving | 262 | 126 (48.1%) | 7 (2.7%) | 5 at most (1.9%) |
| First set, 24 files, before improving | 262 | 127 (48.5%) | 17 (6.5%) | 8 (3.1%) |

- What got through in the fresh files: 5 health details (such as "had a fall" and "bronchiolitis"), 2 dates of birth in a table, 1 initial used as a name, and 3 phrases that describe only one person (such as "the only woman forklift driver on the night shift").
- After this run we added a rule that hides every full date in a file that mentions a birth date. It covers the 2 dates. The figures above are from before that rule.
- In the first set after improving, one file's check could not finish. The product holds such a file for a person, so the 2 details still showing in it are not counted at `auto`.
- `ask_if_flagged` was measured by treating each line of up to 120 characters as its own answer. It counts a detail only when nothing else on its line was hidden. A person reads everything else, and can miss things too.
- This is one run per set with one model, and the later run on a Mac did worse on the fresh set. A different model, language or kind of file can do better or worse.

Measure your own with `node scripts/measure-redaction.ts --model <name> --set private-fresh --files 12 --misses`.

### Organization names

In a test of 0.3.0, two organization names came through in plain text. We ran the same invented agreement again with qwen3.5:4b. Asked what was private in the file, the model answered "nothing". It did so for 1 of the 8 whole agreements we tried, and found both parties in the other 7. Halfdoor took that as a finished check, so the names were hidden only when the model happened to notice them in its own answer.

After the change (fixed rules for organizations, then a second question about leftover capitalised phrases), on 1 January 2027 with the same model, on Linux without a graphics card:

| Files | Details planted | Got through |
|---|---|---|
| 12 new short files with many kinds of organization name | 214, of which 135 organization names | 0 |
| The 6 agreements among them, each made longer (590 to 730 words) with standard clauses | 96, of which 61 organization names | 0 |

The old version also let none through on the 6 long files, because the model's first search worked on all of them. So we measured the failure itself, by making that first search return nothing on all 12 short files:

| With the first search coming back empty | Got through, of 214 details | Got through, of 135 organization names |
|---|---|---|
| 0.3.0 | 154 (72%) | 126 (93%) |
| After the change | 10 (4.7%) | 8 (5.9%) |

What still got through there was mostly names in small letters, such as "gearloaf", and single words used as names.

- A helper that had not seen the rules wrote the files. They are in `fixtures/organisations-fresh`, so don't tune on them.
- The check could not finish on one of the 12 files. Halfdoor holds such a file for the person at every level.
- Of 145 ordinary capitalised phrases in those files, 6 were hidden though they did not need to be, such as "Board" and "Secretary".
- This is one run with one model. The second question makes a check somewhat slower.
