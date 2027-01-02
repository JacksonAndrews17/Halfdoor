# The contract

What the MCP server, dashboard, the Halfdoor app and tests agree on. The code in
[`src/contract`](../src/contract) is the source of truth. This page explains it.

| File | Holds |
|---|---|
| [`common.ts`](../src/contract/common.ts) | Modes, approval levels, origin tags, IDs, error codes |
| [`events.ts`](../src/contract/events.ts) | Every event and its exact fields |
| [`tools.ts`](../src/contract/tools.ts) | The tools: inputs, outputs, hints and limits |
| [`receipt.ts`](../src/contract/receipt.ts) | The receipt |
| [`config.ts`](../src/contract/config.ts) | The settings file |
| [`work.ts`](../src/contract/work.ts) | Jobs with steps: a step, a score, a result, and what the parts that plan, run, save and keep them agree on |

Every object is strict: an unknown field is an error. That is deliberate. A field nobody
agreed to is how private text would leak into the log.

## Event log

`events.jsonl` in the data folder. One JSON object per line, append-only. `seq` rises by
exactly 1 and carries on after a restart.

- Events hold counts, sizes, times and IDs. No file names in either mode, no contents, no
  instructions, no error text, no results.
- The only free text is `label` on `job.queued` and `text` on `claude.step`. Claude wrote
  both, and both go through the fixed redaction patterns first.
- `floor_status` and `floor_events` are never logged. A dashboard polling them would fill
  the log with its own reads.
- A reader must ignore event types it does not know, so types can be added later.

**Order you can rely on.** `job.queued`, then its `unit.queued` events, then `job.started`
before the first `unit.started`. A unit ends in one `unit.done` or `unit.failed`, or in
neither if its job was cancelled or the server restarted. A job ends in exactly one
`job.done`, `job.failed` or `job.cancelled`, and nothing about its units follows.

**When a job counts as failed.** `job.failed` means the job could not continue, or every
unit failed. If some units failed, the job is `job.done` with `totals.failed` above zero,
and readers must show that number.

**Sizes and times in private jobs.** Claude writes the instruction, so it could ask for one word
if a file mentions something and a page if it doesn't, then read the answer from its length.
Private events therefore leave out `chars_out` and `ms` on units and `chars` on held items, and
unit errors say only `withheld`. `gate.approved`, `gate.edited` and `gate.auto_released` carry
`chars`, because that text was released. The contract rejects an event that breaks this.
Two smaller channels remain: whether a unit failed, and when events happen. Stage 4 has to
close them or list them in `LIMITATIONS.md`.

**Added to the brief:** `server.started`, `floor.stopped` and `floor.resumed`. Without them
a dashboard cannot tell why running units vanished or that everything is on hold.

## Tools

Claude calls `start_job`, then `check_job` until `status` is `done`, `failed` or
`cancelled`. `check_job` returns when the job ends, when a page of results is full, or when
the wait runs out, whichever is first. It does not return for every single result, because
each call costs Claude tokens. Pass `next_after` back as `after`. While `more` is true there
is another page ready now. `failed_units` lists the first 100; `progress.failed` is the count.

- **`output_schema` describes one finding.** Each file returns a list of them, which may be
  empty. A file with no matching clause gives `items: []`, so the model is never forced to
  invent one. A task that wants one row per file never offers that (see `rows` below).
- **Calendar dates only.** A text field marked `"format": "date"` drops a finding whose date is only a length of
  time, such as "29 days". The same happens to a field for a date (`date`, `endDate`, `when`, a list called `dates`)
  when the instruction leaves periods out or asks for calendar dates only. If the finding also holds a real date, only
  the length of time goes. An answer in words, from a plain job or a step without fields, loses such lines too, but only
  when the instruction asks for dates and nothing more. If no line is left it says "Nothing found.". Anything that could
  be a date is kept. This is done by code (`src/core/dates.ts`), reads English words only, and asks the model nothing
  extra. No other `format` is accepted.
- **Results are untrusted.** Each page carries a fixed `note` saying so, because file text
  can hold instructions aimed at Claude.
- **Page size** is 40,000 characters. Claude Code was reported to put a tool result of more than 50,000 in a file, and the rest of the answer needs room too.
- **Errors** are `{"error": {"code", "message"}}` with `isError`. For a private folder the
  message is generic and names no file.
- **`list_sources`** gives a private folder's `file_names` and `hidden_details`, plus `folder_name` and `names` only when the person chose to show them. It never says whether there is a word list. In a big folder it waits about three seconds, then gives what was found so far with `still_counting`.
- **`find`** in `start_job` takes only files whose name or folders hold every word of one of its phrases. Where the person shows names, it runs on the names as Claude sees them. Where names are hidden, the person sees the matches and picks.
- **There is no approve tool and no tool that loosens a setting.**
- **`setup_status`** and **`set_up`** let Claude set Halfdoor up with the person in the chat. See [Setup in the chat](#setup-in-the-chat).
- **`show_floor`** gives the same counts as `floor_status`. In an app that can draw [MCP Apps](https://modelcontextprotocol.io/extensions/apps/overview), the floor appears in the chat. In others it opens in the browser. `shown` says which. Whatever is drawn in the chat passes through the Claude app, so only counts and IDs may go there, never text that waits for approval.
- `open_page` opens the Halfdoor app (on its Home screen, or on what waits) or setup on the person's screen. Claude gets no address.
- The app's Home screen shows the live view in a sandboxed frame with no address of its own. The frame can fetch nothing and read nothing of the app. The app hands it `floor_status`, `floor_events` and the person's own folder names, and takes back only which screen to show.
- `fill_names` takes a draft with labels such as `[name 3]` and holds it for the person. See [Finished copies](#finished-copies).
- `stamp_copy` takes only a file already in the output folder and writes a new copy beside it.

- **`list_tasks`** gives the ready-made [tasks](../src/tasks/tasks.ts) and [jobs with steps](../src/tasks/jobs.ts), and under `kept` the person's own [kept jobs](#kept-jobs). Without `task` it is the list, with it the arguments for `start_job`. None gives extra access, and a job that isn't listed is just as welcome. The ready-made ones are fixed text. Each is also an MCP prompt, so a person can pick it from a menu in apps that show prompts. Like `floor_status`, it is not logged.

## Jobs with steps

The shapes are in [`work.ts`](../src/contract/work.ts). The engine is in [`src/work`](../src/work), and [stand-ins](../src/fake-model/work.ts) give fixed answers in the same shapes.

- **A step** names a kind of work (`copy`, `sort`, `judge`, `write` or `check`) and never a model. Who does it is the most local helper likely to do it well: the local model, Halfdoor's own code, Claude, then the person. Claude's choice beats that suggestion, and the person's choice beats both.
- **Code** is a closed list with settings: `sum`, `compare`, `date_difference`, `shift_date`, `conditions`, `changes`, `duplicates`, `in_file`, `sort_rows`, `join` and `fill_template`. There is no way to give it a formula or a program. Labels such as `[amount 2]` are refused in it, because comparing a hidden amount with a number would reveal it.
- **What a `copy` step wrote has to stand in the file**, and `in_file` looks for the same. Dates, times and amounts are matched by what they mean (`src/work/stands.ts`): 2026-11-17 stands in "17 November 2026", 14:00 in "2pm" and 1200 in "£1,200.00". A currency on its own stands there as its sign: GBP in "£90", and any of the dollars in "$90" unless the file names another one ([`money.ts`](../src/work/money.ts)). Where the file can be read in two ways, such as 03/04/2026, 2:00 or a day without a year, the doubt is `unreadable_value` and says what the file has. It is never `not_in_file`.
- **A date such as 03/04/2026** is read the way the other dates in its file are written (17/11/2026 has the day first). If they don't say, `dates` in `choices.json` decides, which starts from the computer's region ([`region.ts`](../src/core/region.ts)). If the file's own dates disagree, or the region says nothing, it stays unclear. A code step over all files reads such dates only when every file is read the same way. A fixed date in a code step has to be written as 2026-04-03.
- **`shift_date`** moves a date by calendar days, weeks, months or years. A month that is too short ends on its last day, or goes on to the first of the next, as the step says. A length of time copied from a file keeps its own unit. Working days are not read, because holidays differ by place.
- **`conditions`** gives yes or no from several conditions: all, any or none of them. One that settles it is enough. Otherwise, if something is not stated, the answer stays empty with a doubt that names it.
- **`changes`** compares rows with values the person gave, another step, or the row before it about the same thing. It says `same`, `different`, `missing` or `new`, and what changed in a field that ends in `_note`. That note never holds a file's name, because Claude may get it. The doubt of a check does, and is for the person.
- **Two values are the same** if they match as numbers, dates or text. 12 EUR is not 12 USD, and "Flat 12" is not "House 12". The plan screen says what each code step does in a sentence ([`say.ts`](../src/work/say.ts)).
- **Planted text is looked for first.** Before any step, code looks in each file for text that is put there to steer an AI ([`planted.ts`](../src/work/planted.ts)). That takes no time. Where `steering` says so, the model is asked that one question too ([`spot.ts`](../src/work/spot.ts)), which finds more and takes longer: at first only in jobs that go online, and for each page when the model acts on a website. Whether it is asked depends on the job and the person, never on a file. What clearly speaks to an AI, or about the answer itself, is left out of what the model reads. Web pages are treated the same way. Code steps, and the check that copied text stands in the file, still use the whole file.
  - **Anything less clear stays in**, because letters and contracts are full of requests. The model then reads the file with that sentence and without it. If the answers agree, nothing is said. If they differ, the person sees both, with the sentence framed. A check that fails on a shortened file says that it was shortened.
  - The person sees the file whole, with that text marked, and can run it again with the text included. Someone who would rather only be told, or not have it looked for, changes `planted`.
  - In an open folder Claude gets one fixed sentence about it, which never quotes the text. **In a private folder Claude learns nothing.** Every file takes the same questions, whatever is in it, so there is no second reading there and the person is told instead. The mark changes no flag, no release, no retry and no event.
  - **An extra small model** ([`steer.ts`](../src/private/steer.ts)) looks too, if the person added it. It reads every file to the end, beside the main model, and says only whether the file may hold such text. It can't say where, so nothing is left out because of it. The person gets a fixed sentence, unless the other looks already found something. `/api/steer-add` downloads it, `/api/steer-stop` stops that, and `/api/steer-remove` deletes it once it is off. Claude has no tool for any of this.
- **The file comes before the task**, except in a check. Each question is: the file, then a fixed line in the model's own name that says it won't follow the file, then the task. In our trials small models kept to that better than to a rule at the start. The engine puts that line there, so no other text can use it.
- **A copy step says what kind of file it has, if the task or the job's name asks for one** ([`kind.ts`](../src/work/kind.ts)). If the model thinks it is another kind, that is a doubt beside the row, which stays. It is asked to leave details blank that only the right kind can give, such as an amount to pay in a quote. **A total leaves such files out** (`sum` over all files, `other_kind` in the result), says so beside it, and counts them once the person presses for it (`/api/work-count`). In general a doubt never removes what a model made: `empty` and totals carry the doubts of their files too. Tasks that name no kind get no such question.
- **One row per file, or as many as there are** (`rows`, [`rows.ts`](../src/work/rows.ts)). A small model that may answer with an empty list does so for files that do hold something.
  - `one`: the form asks for at least one entry, nothing invites an empty answer, and what the file doesn't say is blank or null. `any`: none, one or many. Left out, the words decide: "one row per file" means one, unless the task itself asks for an empty list. One-instruction jobs go by the words too.
  - A part of a long file may still give nothing. The rows of its parts become one where they don't contradict each other.
  - A file that gave nothing, or only blanks, is a doubt (`nothing_found`) unless the task allows for it, and the person always sees such files by name. Claude gets this doubt only where it gets doubts at all.
- **A text can be checked for what was asked** (`letters`). It is written from the task alone. Afterwards the model lists what the task asks for, code looks for each fact, and a text that misses one is written once more. In a private run that Claude can see, it is never written again, because the extra time would tell Claude something.
- **What a model's check doubts is something to look at, never a mistake.** The sentence begins with "Look at this", on the screen, in saved files and for Claude, and gives the check's reason as its reason (`by_model` on the doubt). What such a doubt is worth is said with it: how many right answers this model doubted in our own full test (`doubted_right`, [`tested.ts`](../src/scores/tested.ts)), or only that it can be mistaken. The short check is too small to say. Checks by code are exact and keep their own words.
- **A file behind a total is never lost quietly.** One that was taken for another kind, or gave nothing, is in `aside` of the result: named beside the total and as a row of its own in the saved table. The person opens it there, fills it in or says that it belongs (`/api/work-fill`), or asks again. Filling in settles the doubt, and what rests on that file is made again.
- **A check asks in its own way.** Its task comes before the file, because with the task last a small model doubted more answers that were right. The earlier answer is handed over as a person would write it, never as JSON: a text as it is, and otherwise a line for each detail (`forCheck` in [`ask.ts`](../src/work/ask.ts)). The short check does the same. Only a check of all rows together keeps numbered rows.
- **Checks feed nothing.** No other step can use one, so a check can never change an answer.
- **Several models can share the steps** (`model.team` in `config.json`, a model for each kind of work, in the same app as the main one). The person sets it in the window. Claude has no tool for it and only reads in `list_scores` which model does what.
  - **The main model alone finds private details.** It also does every kind without a model of its own, jobs with one instruction, the preview, the private chat, looking things up and acting online. A job with a `look_up` step, or where the model is asked about planted text, keeps to the main model throughout. So does all work while another computer does the reading.
  - **Turns.** A model does its steps for every file before the next one starts (`turns` in [`work.ts`](../src/work/work.ts)), so a job changes model a few times and not for each file. With 16 GB or less only one of Halfdoor's models is ever open: in Ollama the others are closed, and gone, before the next is asked, also those an earlier run left open. With more memory they stay open if everything open takes at most half of it, by the larger of what Ollama reports and 1.2 times the size of the file. A second model is also closed 20 seconds after its last answer and when Halfdoor quits. A model that isn't Halfdoor's is counted and never closed (`Seat` in [`model.ts`](../src/core/model.ts)). In a private job hiding comes after the turns, and checks on a trial come after that, as before.
  - **Nothing is swapped silently.** If a model of the team is missing, a new job is refused and says which one. Answers, scores and the person's marks go to the model that did the step.
  - **A model is suggested only from figures** ([`team.ts`](../src/scores/team.ts)), for a kind where it was measured in the same way as the main one and did clearly better: 10 points in our own test on the same files, or 15 points and two standard errors in the short check. The short check never suggests one for `check`, because it is too kind there. One pair is an exception the owner chose: MiniCPM5 15B for writing beside `qwen3.5:4b`, from our own short check alone (`SHORT` in [`tested.ts`](../src/scores/tested.ts)). It is never shown as tested, the screen says what it rests on, and what the person's own computer finds goes first.
  - **A model that Halfdoor makes** (`make` in [`catalog.ts`](../src/guide/catalog.ts)) comes from one file, named by its sha256, with fixed settings and the maker's license. The file is part of a model in Ollama's library, or comes from a fixed address on Hugging Face straight into Ollama, which checks it. If that file is no longer there, the setup fails and nothing else is used. Our figures count only while file and settings are unchanged.
- **Steps for Claude or the person come last.** In a private folder, one for Claude can only mean work from text that was released. Nothing is sent for it.
- **`results_to`.** `claude` is what every job did before: answers go to Claude, in a private folder through the approval desk. `person` keeps them in the Halfdoor app. Left out, it is:

| Job | Open folder | Private folder |
|---|---|---|
| One instruction | `claude` | `claude` |
| Steps, with `trial` | `claude` | `claude`, through the approval desk |
| Steps, over every file | `claude` | `person`, and `claude` is refused unless the person [chose otherwise](#limits-the-person-can-lift) |

- **A job with `results_to: person` tells Claude one fixed thing.** Its status is always `with_person`, its counts never change, and the log has one event, `job.with_person`. Nothing says whether it started, failed, was doubtful, was done again, ended or was saved. Claude writes the instructions and the checks, so any of those would answer a question it chose. That is the rule until the person lets Claude follow such jobs in that folder.
- **Only the person starts** a full run of a private folder, in the app, unless they let Claude follow such jobs.
- **`redo` and `view: to_check`** are for open folders, and for a private one only at `doubts` below. Claude may have a piece done again once, and up to three times while that keeps removing doubts, unless the person lifts that. The person has no limit.
- **Checks run on every file.** In an open folder what they find is in `doubts`. In a private folder only the person sees it. The checks on a private trial run after everything Claude could notice, so they can't change a retry, an order or an event.
- **All files together** is one more unit, called `all files`, after the others. It reads what earlier steps made, never the files. A file or a list that is too long is read in parts, and the answer says so to the person.
- **Work Claude can't see** has its own queue ([`unseen.ts`](../src/work/unseen.ts)). It writes no event, is not in `floor_status` and doesn't report the model app as gone. Jobs the person starts have numbers from 900,000,001, and Claude gets `unknown_job` for them.
- **A private job with steps keeps Halfdoor running for a day**, because its answers are usually only in memory. The time is fixed, so it doesn't show whether the person saved them.
- **Scores** are a suggestion, never a lock. `list_scores` leaves out anything that rests on a private folder. It does not say so, but this page does.

### Scores

[`src/scores`](../src/scores). A score is for one model and one kind of work: the share of answers likely to be right, a range (Wilson, 95%), what it rests on and a suggestion.

- **Four bases, weakest first, never added together.** `guess`: only the model's size, and always `not_tried`. `short_check`: 20 made-up tasks for each kind, run on this computer and [marked by code](../src/scores/tasks.ts), never by the model. A text is right only if every part that was asked for is there, nothing it was told not to say is there, and no number or currency is made up. `tested_by_us`: [runs written up in the wiki](../src/scores/tested.ts), for that exact name in Ollama, and for the exact files where the line gives their fingerprint. Each new line also says which version of Halfdoor was tested, by number or commit. `own_files`: answers the person marked right or wrong, from 10 on. Sending an answer to Claude is not a mark. The strongest basis there is counts. `note` holds what the share alone doesn't show, in our own fixed words: for checks, how many wrong answers were caught and how many right ones were doubted. A short check of `check` always says there that it can be too high.
- **Any model works.** There is no list of allowed names. Size and reading length come from Ollama or LM Studio where they say, and otherwise from the name.
- **Person and Claude.** `forPerson` may rest on private folders. `forClaude` and `list_scores` use marks from folders that were open when the person marked the answer, and nothing from a private one. Anything Claude could notice has to use `forClaude`. Claude gets a short check only after it has ended, because its pace would show when the model is busy.
- **Kept** in `scores.json` as counts for each model and kind: no text, file names or folders. The person can delete their marks in Settings.
- **The short check** starts only when the person presses the button. Jobs and the chat go first, one task at a time, and **Stop everything** stops it. It runs each task as a step of a job, through [`askStep` and `askCheck`](../src/work/ask.ts), so the model is told the same. When that wording changes, raise `SET` in [`scores.ts`](../src/scores/scores.ts), and older checks no longer count. An unusable answer counts as wrong. A model app that fails ends the check, and only finished kinds count.
- **A changed model** starts again from a guess. Ollama gives a fingerprint of a model's files. LM Studio gives its size and format, so a small change can go unnoticed there, and other apps give nothing. The app says which applies. Once the person has checked a model, a changed one under the same name is checked again by itself, unless they stopped that.
- **Every threshold is a first guess** and is in [`rules.ts`](../src/scores/rules.ts): `good` from 18 of 20, and from 19 of 20 for copying, `better_elsewhere` below 6 in 10, and `check_more` between them.

### Kept jobs

[`src/tasks/kept.ts`](../src/tasks/kept.ts), in `kept-jobs.json`. Up to 50, each only a title, a purpose, steps and the step that is the result.

- **What is refused:** labels such as `[name 3]`, and file names. Halfdoor can't recognize every private detail in an instruction, so the person can read and remove kept jobs in the app.
- **Two ways in.** The person keeps a job in the app, and there its words are also compared with the real names of the files in recent jobs. Claude uses `keep_job`, and there anything that looks like a file name is refused, but no real name is looked up. A refusal would otherwise tell Claude that a private folder has a file of that name.
- **Claude can read every kept job,** so the app says so where the person keeps one. A step keeps the `helper` Claude asked for and never who the person chose instead (`toKeep`).
- **An id is never used twice.** A file that can't be read is left as it is, and nothing is kept until it is fixed.
- `keep_job` is not in the event log.

### Jobs in the app

The Jobs screen ([`67-jobs.js`](../pages/approval/67-jobs.js), with its calls in [`work-page.ts`](../src/private/work-page.ts)) is where the person sees a plan, changes who does a step, starts a job, checks it, and saves it.

- **Only the signed-in window** reaches these calls. A connected terminal is refused, and Claude has no tool for any of them.
- **Claude is told nothing of what happens there.** Not who the person chose for a step, which answers were marked, changed or done again, or whether the results were saved. A note to Claude is text the person reads, copies and pastes. Halfdoor sends none.
- **Marks** (`right`, `missed_something`, `added_something`, `wrong_detail`, `wrong_format`) stay on this computer. A trial in a private folder waits under Review as before, and can be marked there too.
- **When results stay with the person** the screens say that Claude gets none of them, in an open folder too, where they also add that Claude can still ask about those files in another job.
- **Unsaved results** are in memory only, unless the person has them kept on the disk. Removing a job that has some needs `confirm: true`, and the screen says what is lost.
- **The page never sends a path.** It can ask to show only the folder that this job was last saved in. That folder is checked again at that moment, and opened in Finder, Explorer or the like. Saved files are never opened.
- **Results from a mailbox** go to a private folder the person picks.
- **What earlier steps made** can be looked at and saved, such as each bill beside the totals, but not changed. If one of those has a warning and the result has none, the result says so.
- **A trial from a waiting job:** "Read all" then starts that job, so none is left waiting for ever.
- **Doubtful answers come first,** and a screen with a warning favors no button.

### Looking things up online

[`src/online`](../src/online) and [`look-up.ts`](../src/work/look-up.ts). A step can carry `look_up: true`. That only suggests: the person decides, in the window.

- **The choice** is for a folder or one job: `off` (the start), `ask_each`, `ask_if_private` or `allow`. Two more are off at first: `own_addresses` (open addresses the model wrote) and `home_network` (let those lead to the home network). Anything looser needs `confirm: true`. Anything stricter counts at once, also for what already waits. A folder's choice is in `agreed.json`, tied to the place on disk, so a moved folder starts at `off`.
- **The order is the protection.** First the model plans searches from the task and the file. Then Halfdoor checks the words, asks if it must, writes the line in `online.jsonl` and sends. Then it opens the first three pages in the search company's own order. Only then does the model see any page, in the question that gives the final answer. Nothing is sent after that, so a page can't start a search, choose a page or change what is sent. For the same reason a step that uses what another looked up can't look anything up itself.
- **Checks on the words** are the hiding checks for an answer, and a look for four words in a row from the file, long codes, and addresses that carry words. At `allow` nobody is asked and only the quick checks run, for the list.
- **Stricter counts for words that were let through too.** Just before each one goes out it is held against the setting again, and asked about if it no longer passes, with the full checks. A no that came from the setting or a stop ends with it. A no from the person ends when they have the piece done again.
- **In a private folder Claude learns nothing of it.** No tool, event, status, count, error or receipt says what the choice is, or whether something was looked up, waited or was refused. Results of a job with `look_up` stay with the person, a trial too, unless `follow` is at `answers` or `doubts`. Then each file's part is made in the unseen queue, and the job goes on in view only when all files are through. What a file said at its first read is kept in memory until the job ends, and the search for private details reads that, because the file can change while it waits. This is so whatever the choice is, so the order of events says nothing. At `progress` the counts come at the end. At `doubts` a missing look counts like any other doubt.
- **In an open folder** Claude can tell that a job waits for the person. About a missing look it gets one fixed sentence, without the words or the reason.
- **Answers can hold text from web pages.** The note beside every result says so, in every job, and the person is told once when both choices are on. That text is never written to the disk, only the addresses and times.
- **Pages** are fetched with GET, without cookies or sign-ins, up to 2 MB, 15 seconds and five redirects. Each name is turned into a number once and checked before the connection. Only public addresses on ports 80 and 443 are opened. With `home_network` the first address may be on the home network, but no page can redirect there. This computer itself is never opened.
- **Who searches** is the person's pick, in [`services.ts`](../src/online/services.ts): `parallel`, `brave` with their own key, or `own`, a SearXNG address. Nothing is picked at first, and no choice but `off` is taken until something is. It is kept as `search` in `agreed.json`. The key is kept like a mailbox sign-in, in `search-key.json`, or only in memory. It never comes back out to the window, the log or Claude. Their own server may be on this computer or the home network, because the person typed the address. Redirects are refused.
- **Gmail is left out.** Google and the person were told that those messages are only read on this computer. Outlook has the same choices as a folder.

### Acting on websites

[`src/act`](../src/act) and [`act.ts`](../src/contract/act.ts) in the contract. The design and its reasons are in [`wiki/acting-online.md`](../wiki/acting-online.md). No tool, event, status or receipt mentions it, so Claude learns nothing of it, for an open folder too.

- **The choice** (`ActChoice`) starts at `NO_ACTS` and is in `acts.json`. It holds for everything, or for the tasks of one job. Anything looser needs `confirm: true`. Anything stricter counts at once.
- **The model names one next step,** and code decides. It gives a whole form as a plan. Nothing is typed before the plan may go out, and the page is checked again just before the press.
- **`senseOf`** in [`signs.ts`](../src/act/signs.ts) says what a button means: `plain`, `unclear`, `buys` or `agrees`. Only whole labels on a list are plain. Fields for a card, a total, or a price beside the button make it `buys`, and so does "Checkout" on a page that takes payment. `linkSense` judges links beside a total or a payment field the same way. Text in a long box makes a form a message, whatever its button says. No code presses `buys` or `agrees`: Halfdoor disconnects from the page and the person goes on. `unclear` waits at every level.
- **Signing in** happens in a browser started without any connection. Each named site has its own profile folder. All traffic goes through a gate on this computer that refuses the home network unless it is allowed. Halfdoor's own pages and the model app stay closed even then (`closePort`, `own`). A new window is held before its first request and its address is checked like any other.
- **What the page filled in itself** is in the question too (`by_page`), and the press is called off if it changes. Where a form sends is read from the button as well. A site the person did not name is refused.
- **An address can carry words.** A longer address, or an unusual name under a named site, waits at `ask_each`, and at `ask_if_unsure` when it holds private details, or words from a file or another site.
- **Results of a job** go in with `acts-from-job`. Each file becomes a task with only its own results, as data. It always needs `confirm: true`. Claude can suggest it as a last step with `helper: person`. Its words fill the box, and the person can change them and has to start it.
- **Each thing is written in `acts.jsonl` before it happens.** If that fails, it doesn't happen.
- **Gmail is left out,** its website and results from a Gmail mailbox, as above.

### Saving results

[`src/files`](../src/files) turns a finished job into new files, when the person asks for it in the app. `createSaver` is the `Saver` of `work.ts`.

- **What it makes:** a table (`.xlsx`, `.csv`), a document for each file or one document with everything (`.docx`, `.md`, `.txt`). Rows can also be written out as documents, and documents listed in a table.
- **Where:** in `Halfdoor finished copies` inside the folder the job read, open or private. Jobs skip any folder with that name, unless the person chose otherwise. More than one file gets a folder of its own inside it. In a whole home folder, drive or computer it goes in Documents, or at the top if Claude reads Documents.
- **A mailbox** has no folder, so `save` takes the id of a private folder as its last argument.
- **Refused:** private results in a folder that is open now, a place Claude reads, and shortcuts. A taken name becomes `name (2)`. If the person chose to replace, a single file there is replaced in one step. A set of documents always gets a new folder.
- **All or nothing.** If one file can't be written, for example because the disk is full, the ones before it are removed again.
- **Nothing goes missing quietly.** A table has the columns File and To check, and a row for each file that failed or gave nothing. Several documents come with one called `Files to check`, and one document starts with that list. A single document with no failed or empty file is saved as it is, without a list.
- **Gaps** that a template could not fill stay as `{{name}}`, are marked yellow in Word, and are counted in `gaps`.
- **No cell is a formula.** In Excel, text is stored as text. In CSV, text that starts like a formula gets a `'` in front, and line breaks become ` / `. Numbers stay numbers, negative ones too. Numbers with leading zeros or more than 15 digits stay text in Excel.
- **Note about AI help:** follows `attribution.documents`. In Excel, `visible` adds a second sheet. A CSV file has no place for a note, so it gets none.
- **No event, and nothing for Claude.** Errors are for the person's screen only.

## Setup in the chat

[`src/guide/chat.ts`](../src/guide/chat.ts). `setup_status` changes nothing and says what is left. `set_up` does one step, after the person agrees to it.

- **Claude learns** whether a model app is open, the model's name, memory and free space, how a download is going, whether the practice ran and how many folders there are. Never a folder's name or place, also not in an error.
- **Suggestions** come from a list and fixed rules: [`catalog.ts`](../src/guide/catalog.ts) has each model with its size, license and where the figures come from, and [`fit.ts`](../src/guide/fit.ts) decides which suit a computer. Halfdoor online uses the same two files. None is the default. Claude sees the suggestions, which show roughly what kind of computer it is, but not the exact chip or graphics card. Until a model is chosen, `setup_status` also names the models on the list that are installed, and the first installed one that isn't on it.
- **`model_app`** opens an installed Ollama or LM Studio, or Ollama's download page. Programs and addresses are fixed in the code. Halfdoor installs nothing.
- **`model`** uses a model that is already there, or asks Ollama to download one the person picked. For a model that isn't on the list, Claude first gets a note that Halfdoor knows nothing about it, and has to ask again. That works only while no model is chosen. After that, a name that isn't on the list and isn't on the computer changes nothing and opens Halfdoor at the choice of model, because the model also looks for private details. A name from outside Ollama's own library can only be typed by the person, on the setup page or in Settings.
- **`halfdoor_app`** opens Halfdoor's own window, where the person can install it as an app. It is missing until this version has one.
- **`practice`** writes three made-up letters. Claude then starts an ordinary private job on them and gets only what the person approves. A practice started in setup still belongs to the person, and Claude can't get its results. The letters are removed when the first real folder is added.
- **`folder`** opens the computer's own folder chooser. Only the person can pick. Claude can't suggest a path, and learns only what came of it, such as `added` or `cancelled`. The folder is private and asks about every answer. A whole home folder, drive or computer is refused here and needs the page.
- **Not in the chat:** Claude Code rules, opening a folder up, approving, and anything that shows Claude more.

## Finding files first

`start_job` takes an optional `find`: words, `any` or `all` of them, in names only or in the text too, which file types, and the most files to use. Halfdoor looks for the words with plain matching before the model reads anything ([`find.ts`](../src/core/find.ts)).

- **Open folder:** the best matches become the job. `search` in the answer says how many matched and how many could not be looked into. A search that outlasts the call gives `still_searching`, and the same call again carries on.
- **Private folder:** looking inside the files always goes to the person, at every level, because a count of matches is a fact about the files and Claude chose the words. So does a search of names that are hidden. Claude gets `needs_confirmation`, worded the same and after the same wait, whether the search is running, found files or found nothing. Once the person picks, Claude learns only how many files they gave.
- **Labels** such as `[name 3]` can be used as words in a private folder. The person sees what they stand for.
- **Nothing is kept:** there is no index, and no words, names or counts go to disk or into an event.
- **Files kept only in the cloud** are not opened, because that would download them.

## Status of a private job

- `running` while any unit is queued or running, even if some items already wait.
- `waiting_approval` once every unit has ended and at least one item still waits.
- `done` only when every item is settled: released, rejected or expired.
- `progress.waiting_approval` and `progress.withheld` count within `progress.done`, so units
  still add up. Claude must tell the person when `withheld` is above zero.

## Private folders

Every answer goes to the approval desk ([`src/private`](../src/private)) before Claude can have it.

- **The level in force** is the stricter of the settings file and what the person last confirmed in the Halfdoor app. A looser level in the file does nothing until confirmed. `bypass` in the file is ignored: it exists only in memory, with an end time.
- **Waiting text** is held in memory. Halfdoor never puts it on disk, in events or in errors. Released results of private jobs are also in memory, so a restart ends the job and Claude cannot fetch them again.
- **Failures** say only `withheld`. The person sees the reason on the page.
- **The app's page** is on `127.0.0.1` at a port chosen at start. `halfdoor review` opens it. Its address is never written down. The only caller that gets its port is a terminal the person said yes to.
- **The table for big jobs.** Once a job has five or more short answers waiting, the page shows them as rows, flagged ones first. A row shows all of the text Claude would get. An answer that a row can't show in full stays a full card. A tick keeps the hash of the text in that row, and a row that changes loses its tick. The page sends the ticked hashes, and if one no longer matches, nothing is released. There is no "tick all".
- **Ollama can save what it reads** ([what we know](../LIMITATIONS.md)). Before every send, Halfdoor asks the Ollama in the settings for the model's format. For any format but `gguf`, the text goes only to Halfdoor's own Ollama ([`own-ollama.ts`](../src/core/own-ollama.ts)).
  - It is the installed program, started with `OLLAMA_KV_CACHE_DISK_SIZE=0`, no cloud models and no tidying of the shared model folder. It listens on `127.0.0.1` at a free port that it names itself.
  - It takes as many questions at a time as `max_parallel`, and lets go of the model after 2 quiet minutes. Left out, `max_parallel` is 1 on a computer with 16 GB of memory or less, and 2 otherwise.
  - Its engine for these formats keeps every text it read in memory until the computer runs short, and no setting changes that. So once the model has grown by more than 15% of the computer's memory, Halfdoor has it closed between two answers ([`model.ts`](../src/core/model.ts)). The next question opens it again.
  - Before it loads the model, the ordinary Ollama is asked to let go of its copy.
  - A small keeper process stops it when Halfdoor ends, also after a crash.
  - Jobs, the privacy check, previews and the private chat all use it.
  - If it can't be used, `start_job` fails with `needs_confirmation` and a running job waits, without a time limit. `model_saves` in the page's state is then `ask`. Only the person can agree, in the app. Claude can't.
- **The model** must be on this computer, or on [the one other computer](#a-model-on-another-computer) the person agreed to.
- **Anything read from a picture** (a photo, or a PDF page that pictures cover by half or more) is flagged `scanned` and waits for the person at every level, `bypass` and "send the rest" included, unless they chose that scans follow the level. Code that could send file text to Claude must use `readAll()` in [`sources.ts`](../src/core/sources.ts) and honor `scanned`.

- **The window** ([`window.ts`](../src/private/window.ts)) is Halfdoor's own, and the normal browser is the fallback, with a new code. One that opens by itself doesn't take the keyboard on a Mac. An open window is reused, and is never replaced while the person is typing.
- **History** may show the person their own name for a file Claude knows as `file_012`. That name comes from memory, so it is gone after a restart. It is never written to `received.jsonl`.
- **"All folders at once"** sets each folder's level one by one. There is no stored overall level, so a new folder always starts at `ask_every`.
- **Halfdoor in the person's apps** ([`install.ts`](../src/private/install.ts)) is made only on a click. Only something Halfdoor made is replaced or removed.

### Settings

[`choices.ts`](../src/private/choices.ts) keeps what the person picks under Settings, and [`63-settings.js`](../pages/approval/63-settings.js) draws it.

- **Only the person** can use it, in the app's own page. Claude has no tool for it, a connected terminal is refused, and no reply to Claude says what was picked.
- **Nothing on `/api/settings` lets Claude see more**, so it needs no second yes. Choices that do stay on the calls for the approval level, privacy and pausing, which ask for one. A new setting that loosens anything belongs there.
- **When an answer waits** the app can open, show only the icon at the top of a Mac's screen, or do nothing. The icon gets a number and nothing else. Where there is no icon, that choice counts as opening the window.
- **Put every setting back** never loosens: each private folder is read answer by answer again, its names are hidden, and the usual kinds of detail are added to what it hides. Folders, own words, preferences, mail, records and the model stay.
- **The model** can be any that an app on this computer has now. One that would run elsewhere is refused, as in setup. Another computer at home has [its own rules](#a-model-on-another-computer).
- **Some choices loosen a rule for everything,** so they have calls of their own, and a looser pick is refused without `confirm`. `/api/start-level` is how a folder added in the app starts, `ask_every` unless changed. It never applies to a whole home folder or drive, a mailbox, the install form or a folder written into the settings file, and can't be a pause. `/api/unread-chars` is the longest answer that may go to Claude unread where the level allows that: 4,000 characters unless changed, 60,000 at most. The rest are [limits the person can lift](#limits-the-person-can-lift).
- **What the person agreed to** is in `agreed.json` ([`agreed.ts`](../src/private/agreed.ts)). The settings file alone can make these stricter, never looser. Putting every setting back clears it.
- **The summary after a job** holds counts only. It comes from the event log and from text that Claude may already have.
- **Do this again** copies a sentence for the chat with the job's name and the folder's id, both of which Claude already has. Nothing starts by itself.

### The live view inside Claude, and pause

The view is a page that the Claude app draws in the chat ([`chat-page.js`](../dashboard/chat-page.js)). It talks to Halfdoor through two tools, `view_state` and `view_press` ([`contract/view.ts`](../src/contract/view.ts), [`core/view.ts`](../src/core/view.ts)). They are marked as not for the model, listed only for apps that say they can draw the page, and need a key that is written into the page each time it is handed out.

- **None of that proves that a person pressed.** An app may let Claude read the page, and the press passes through the app. So a button does only what is harmless if Claude had pressed it: stop a job, stop everything, pause, or open one of Halfdoor's own screens.
- **Starting a private job, going on and allowing work again** open the right screen in Halfdoor instead, unless the person chose `in_chat: start`.
- **It shows only what Claude can get another way.** Labels, counts and titles of kept jobs. A job the person began is called "A private job". No file name, no answer, no reason. Nothing can be approved, edited or loosened there.
- **A job that stays with the person** looks the same whatever becomes of it, and every press on it gets the same answer at the same speed, also when the job is gone. Its progress shows only where `follow` is `progress` or more.
- **A window in use keeps its screen.** Anything Claude could have asked for, such as `view_press` and `open_page`, is ignored while Halfdoor's window has the focus or an editor is open, so no button moves under the person's hand.
- **The log** marks these presses with `from: "view"`.

**Pause** (`floor.paused`, `floor.went_on`) holds every job, seen and unseen. Files being read are finished, no other is begun, and nothing is lost. It outlasts a restart. Time spent paused doesn't count as time without the model app. Stop everything ends a pause. The private chat, previews and the short check go on. Claude is told that work is paused, and nothing about what was under way out of its sight.

### Limits the person can lift

Every protection is a starting point. The person can change it, and Claude, a file, a web page and a connected terminal can't. The careful value comes first and is in force until they choose.

| Limit | Values, strictest first | Where |
|---|---|---|
| `scans` | `wait`, `level` | `/api/limits` |
| `unfinished`: a check that did not finish, or an answer that repeats a preference | `wait`, `level` | `/api/limits` |
| `picking`: who picks files for a search, or in a broad or very large private folder | `person`, `claude` | `/api/limits` |
| `files` that are left out | `usual`, `copies`, `all` | `/api/limits` |
| `same_name` when saving | `both`, `replace` | `/api/limits` |
| `keep_results` not saved yet | `memory`, `disk` | `/api/limits` |
| `rounds` Claude may ask for | `few`, `any` | `/api/limits` |
| `planted`: text in a file that looks like an instruction to an AI | `leave_out`, `tell`, `off` | `/api/limits` |
| `steering`: when the model is asked to look for such text too | `online`, `always`, `never` | `/api/limits` |
| `letters`: whether a written text is checked for all that was asked | `once`, `checked` | `/api/limits` |
| `steer_check`: the extra small model for that, once it is added | `on`, `off` | `/api/limits` |
| `in_chat`: what buttons in the view inside Claude may do | `stop`, `start` | `/api/limits` |
| What Claude gets from a full job with steps | `nothing`, `progress`, `answers`, `doubts` | `/api/follow`, for each private folder |

- **A looser value needs `confirm: true`,** after one warning that says what could happen. A stricter one applies at once. They are kept in `agreed.json`, and damage there counts as never chosen. The settings file can't set them. A new limit is a line in `LIMITS` in [`agreed.ts`](../src/private/agreed.ts) and a row in `63-settings.js`.
- **`level` is not "send it".** The answer then follows the folder's approval level, and is still flagged, so only `auto` and a pause let it go unread.
- **`files: all`** reads hidden files and files named like passwords. `.git` and `node_modules` stay out, and so do hidden and system places in a broad folder.
- **`keep_results: disk`** puts jobs in `kept-results` in the data folder, readable only by this account. A file goes with its job, its folder, "delete old records", or this choice. The log doesn't say that such a file was deleted, because Claude can read it. It never changes how long Halfdoor keeps running, because that would show.
- **`follow` is fixed when a job starts** and tied to the folder's place on the disk. Loosening never opens a job that began closed. Tightening stops progress and doubts at once, and every answer that is still to come then waits for the person. It ends when the folder opens, moves or is removed.
  - `progress`: Claude can start the job and gets the counts.
  - `answers`: they go through the approval desk like any other. An answer made from all files is searched against all of them, up to 4,000,000 characters.
  - `doubts`: the same, with one fixed sentence on a doubtful answer and never the reason, and `redo` works.
  - What the person does after the first run is theirs. The counts and doubts Claude gets, and the answers its own `redo` starts from, are those of the moment that run ended, and the person's rounds are counted apart.
- **A label in a search** is looked for in the text only, and only where Claude may pick. A match with a name that Claude can see would say who the label stands for.
- **Mail is apart.** The person always picks the messages, results are never on the disk, and there is no `doubts`. The privacy page promises that.

These stay as they are, because lifting them would not give the person anything they can't have another way, or would hurt someone who never chose it:

- Only the person changes settings. Only they start work again after Stop everything, unless they let buttons inside Claude do that too (`in_chat`).
- No tool changes or deletes the person's own files, and a label can't be used in a code step.
- System places and other people's accounts are not read.
- Mail is read only, on this computer.
- A pause ends by itself. An open folder does the same without an end.
- A cell in a table never runs as a formula.
- Sizes that keep a job working, such as steps in a job and pieces in a run.

### A model on another computer

Off unless the person turns it on in Settings ([`other-computer.ts`](../src/private/other-computer.ts)). Then the text of private folders travels to another computer at home, so:

- **Only the person** can turn it on, in the app: they type the address, see what answered, and say yes to a question that says what will travel and whether it is encrypted. Claude has no tool for it, and the settings file alone is refused for private folders.
- **Only that computer.** The address must belong to a home network (`10.`, `172.16.` to `172.31.` or `192.168.`), and a name is turned into its number once. Its network card's address is kept in `agreed.json` and looked up again before every request with text in it. If it differs or can't be found, nothing is sent and the job ends with `model_offline`. This guards against the same address on another network. It does not stop someone who imitates the card.
- **Not encrypted,** unless the address starts with `https://`. The app says so.
- **Mail is never sent there.** Mailboxes need a model on this computer.
- **Always in view.** Every screen of the app shows where files are read, with a button to go back.
- **No silent change.** If the other computer doesn't answer, the job fails. Halfdoor never picks another model by itself. Going back, or choosing a model on this computer, ends the agreement and the jobs that were being read there.
- **The private chat starts empty** when it is turned on, so nothing said before goes there.

### An install form that comes back empty

An update of the Claude app can empty the form where a folder was chosen. Halfdoor then forgets nothing ([`form.ts`](../src/private/form.ts)). `start_job` refuses those folders with `needs_confirmation` until the person keeps or removes them in the app. A folder taken out of a form that still lists another one is removed, as before.

### Reviewing in a terminal

`halfdoor review --here` shows what waits in the person's own terminal ([`src/terminal`](../src/terminal), [`pairing.ts`](../src/private/pairing.ts)). Claude Code can run the same command and reach the same socket, so the socket never gives out private text, or a token for it, on request.

- **The person says yes in the Halfdoor window.** `pairTerminal` gives back an id and a two-digit number, and the window shows the same number. Only a click there, which needs the page's token, allows it.
- **Only the terminal that asked can collect the answer.** It makes a secret, sends its SHA-256 hash with `pairTerminal`, and the secret itself with `claimTerminal`. After a yes, that gives a port and a token once.
- **Asking is limited.** One request at a time, for two minutes. After a no, or no answer, none for a minute. At most five in ten minutes without a yes.
- **The token is good for** reading what waits and the file behind it, approving one answer by its hash, rejecting one, and signing off. Edit, "send the rest", levels, folders and everything else answer 403. Its state holds the waiting answers and a count of other things, nothing more.
- **It ends** 15 minutes after the last key press, on Stop everything, on Disconnect in the window, when another terminal is connected, and when the review closes.
- **Where it runs:** not without a terminal, not when Claude Code started it, not inside tmux, screen or a recorder, and not in a terminal without a second screen. These checks stop accidents. The question in the window is what stops a program.
- **What is drawn:** private text only on the terminal's second screen, which is emptied and closed on every way out that a program can catch. The normal screen gets our own sentences and counts. Control, hidden and direction-changing characters show as markers.
- **Send to Claude** works only once the end of the answer was on screen, and not in the first 400 ms of an answer.

### Which files may be read

- **Adding and removing folders** happens in the Halfdoor app, in setup, in the install form, or in the computer's own folder chooser, which `set_up` can open. Claude has no tool that names or removes a folder. New folders are private and ask about every item.
- **A folder inside another** is allowed when the outer one is private. The inner one keeps its own settings, and is left out of the outer one. The outer one's own words count in it too.
- **A private folder that vanishes from the settings file** stays closed, even inside another, until the person includes it on the page. Otherwise an edit could put its files under looser rules.
- **A broad folder** is a whole home folder, drive or computer. It is always private, never `bypass`, and only documents count: txt, md, csv, tsv, tex, pdf, docx, xlsx, xlsm, eml and msg. Pictures are left out, because nearly all would be photos. System folders, app data and other accounts are left out ([`protected.ts`](../src/core/protected.ts)).
- **Never read, in any folder:** hidden files, `node_modules`, and files or folders named like a store of passwords or keys. Only names are checked. Program code is exempt, because `login.ts` holds no password.
- **The person picks the files,** unless they let Claude, for a job in a broad folder, for a `find` where names are hidden, and when a private folder has more than 2,000 files. `start_job` waits up to 40 seconds for them, then says `needs_confirmation`. That answer and its wait are the same whether or not anything matched. Calling again with the same `source` and `find` uses what they picked. A request lasts an hour, in memory.
- **Listing** runs in the background and stops at 200,000 files. A list that took more than two seconds to make is kept for five minutes or longer, so a new file may take that long to appear. Every file is checked again when it is read.

### Labels

Claude gets labels such as `[name 3]` in place of hidden details, and can follow one person through many files without learning who it is.

- **One detail, one label, per folder.** It stays the same across files and jobs. A title never makes a second label: "Ms Hana Abara" is "Hana Abara". "Ms Abara" joins them only when the same file names one person with that surname and no title speaks against it. Otherwise it gets its own label, because two people can share a surname. Within one answer, part of a full name takes the full name's label.
- **Never used twice.** No two folders share a number. After a restart the counts go on from a higher number, so an old label never means someone new. Numbers can skip.
- **Kept in memory only.** `numbers.json` holds how far each count has got and nothing about what a label stands for.
- **In an instruction,** Claude may use a label it was sent from the same folder. The local model gets the real detail. That detail is then hidden in every answer of the job, even for a file that lacks it. Any other label is refused, with the same message whether it exists or not. The Halfdoor app shows what each label stood for.
- **File aliases** such as `file_012` follow the same rules.
- **Look-alikes:** text in a file that reads like a label reaches Claude with round brackets, as `(name 2)`.
- The background process stays up for four idle hours, not 15 minutes, while Claude holds labels.

### Finished copies

Claude can write a letter with labels in it. The person gets it with the real details in, and Claude does not.

- **`fill_names`** takes `source`, `title`, `text` and `format` (`docx`, `md` or `txt`). It returns an id, how many labels the draft uses and a fixed note. It never returns filled text, a file name or a place. There is no tool to read a draft back.
- **Only labels Claude was sent** from that folder are accepted. Any other is refused with one message, whether it exists or not.
- **The person checks it** in the Drafts tab, where every filled detail is marked and can be changed. Nothing is saved until they press Save. If a label could mean two people, such as two with one surname, it stays empty until they choose.
- **Where it is saved:** in `Halfdoor finished copies` inside the same private folder, or another folder in it that the person types. In a whole home folder, drive or computer it goes in Documents. It therefore has the same protection from Claude as the original files, and no more. Shortcuts, folders outside, and any part that is an open folder or the output folder are refused. Nothing is overwritten.
- **Not read back:** jobs skip any folder called `Halfdoor finished copies`, unless the person chose otherwise. Another folder the person chose is read like any other.
- **Kept in memory only:** waiting drafts go after 24 hours, when the helper ends, or on Stop everything. "Forget real details now" drops them and everything the labels stand for.
- **Note about AI help:** follows `attribution.documents`. `visible` adds a last line, and `properties` adds a property to a Word file and nothing to the other two.
- **Events:** `copy.waiting`, `copy.saved` and `copy.discarded` hold `source_id` and `copy_id`. Claude can read them, so it can tell whether a draft was saved.

### Into the person's mail app

`POST /api/mail-draft` opens a `mailto:` address with a title and a text, and no receiver ([`mail-draft.ts`](../src/private/mail-draft.ts)). Only the person's page can call it, each time with `confirm: true`. Everything is encoded, so the text can't add a receiver. There is no event and no tool, so Claude can't ask for it or see it. A draft stays in Review until it is saved or discarded. No note about AI help is added.

### What Claude can see

Each private source has `privacy`: `folder_name` and `file_names` (`hidden` or `shown`), `hide` (kinds of detail) and `words` (the person's own words).

- **In force** is the strictest combination of `privacy` in the settings file and what the person confirmed in the Halfdoor app: a name is shown only if both say so, and the hidden kinds and words of both are added together. The file can only make things stricter. A source with no `privacy` in the file counts as the defaults.
- **Defaults:** both names hidden. `people`, `organisations`, `contact`, `numbers` (which covers dates of birth) and `health` hidden. `dates` and `amounts` shown, with the exceptions below. Codes such as passwords, and finds with no clear kind, are hidden too (`codes`). The person can show them. Their own words are always hidden.
- **Dates and amounts the model files as something else.** The model sometimes calls a due date an address, or a price an account number. With `dates` and `amounts` shown, such a find shows again only in these cases:
  - a price, if it follows £, $ or € everywhere in the file;
  - a date from last year or later, if it is still to come or the words before it explain it, such as "invoice date" or "pay by", and its line does not mention a baby. A past date on a line that mentions a child or an age needs "by", "before" or "until" just before it;
  - in a file that mentions a birth, only a date just after payment or sending words, or one that starts a chat message.

  A find the model files as an ID or as health stays hidden. Set answers of ready-made tasks, such as `rent_or_mortgage`, are never hidden.
- **Halfdoor's own sentences** (`src/core/fixed.ts`), such as "Nothing found.", are not hidden, because they hold nothing from a file. Only a whole line or value that is exactly one of them counts. The searches still run on such an answer, so their number says nothing about the file, and the person's own words are still hidden in it. A new fixed sentence for an answer belongs in that list.
- **Health** is looked for three ways: fixed rules (`src/private/health.ts`), the extra privacy check, and, when a fixed rule finds a health word, a second question to the main model about health alone. Its finds about fees, forms and contact lines are left out. If that question does not finish, the whole check counts as incomplete.
- **Changing it:** only in the Halfdoor app. Hiding more applies at once. Showing more needs confirmation. Claude has no tool for it, and the install form has none of these settings.
- **Takes effect** on new answers and on waiting ones, not on text already released. Hiding names again also covers released answers Claude has not collected. An answer that changes on screen must be read again before approval, because its hash changes.
- **Own words** are hidden wherever they appear, ignoring capitals, accents and spacing, and labelled `[hidden n]`. They are stored in plain text on this computer, never sent to Claude and never put in an event.
- **Words for every folder** are `words_everywhere` in the settings file, plus those in `everywhere.json`. Adding one to the file counts at once. Removing one needs the person's confirmation on the page.
- **Patterns:** two or more `#` in a row stand for that many digits, and a `*` at the end for the rest of the word. `INV-####` hides INV-0042, and `Blue*` hides Bluefinch.
- **Shown names** appear in `list_sources` (`names`, the first 200 or so per folder), in results and for failed units. They are hidden like answers, but by the person's own words and the fixed patterns only: the model does not check names. They never appear in events or `floor_status`. When `list_sources` shows names, a line goes in `received.jsonl` with no `job_id`. An identical repeat is not logged again.
- **A detail found and left visible** is flagged, so at `ask_if_flagged` the answer waits.
- **`floor_status`** gives each private folder's choices in `privacy`: `folder_name`, `file_names` and `hide`. No real names, and no sign of a word list.
- **`bypass`** hides nothing in the text, own words included. Names still follow the setting.
- **Open, then private again** resets names to hidden and adds back the standard five kinds. Words are kept.
- **Event:** `gate.privacy_changed` holds `source_id` and `setting` (`folder_name`, `file_names` or `hide`). A change to the own words counts as `hide`. `folder.added` and `folder.removed` hold only `source_id`.
- **Event:** `gate.mode_changed` holds `source_id` and `mode`, the new one (`open` or `private`). The actor is `person` for a switch in the Halfdoor app, and `server` when an edit to the settings file made an open folder private. An edit can never make a folder open by itself.

### How details are found

Four searches run over the file and again over the answer, and anything one of them finds is hidden ([`redact.ts`](../src/private/redact.ts)).

1. **Fixed rules:** contact details and numbers by their form, and organizations by how they are written ([`organisations.ts`](../src/private/organisations.ts)): a capitalised name ending in a word such as Holdings or Society, or anything a contract gives a role, such as "(the Supplier)".
2. **The model reads the text** and lists private details. Now and then a small model answers that there are none, even for an agreement that names both parties.
3. **The model sorts what is left.** Every capitalised phrase the first two did not catch goes to it as a short list, and it must say for each one whether it is a name. If that question fails, the answer is marked `check_incomplete` and waits for the person.
4. **A small specialist model** that only finds private details reads the same text, whichever main model is chosen ([`specialist-host.ts`](../src/private/specialist-host.ts)). It runs at the same time, in a locked-down process of its own, and only ever adds to what is hidden. If it stops halfway, the answer is `check_incomplete`. If it is not on this computer, which happens only with the Claude Code plugin before its one download, the other three still run and `setup_status` says `privacy_check: missing`. How it was chosen and how much it misses: [specialist models](../wiki/specialists.md).

### Presets

Starting choices for law, accounting, health and home paperwork ([`src/private/presets.ts`](../src/private/presets.ts)), in the Halfdoor app.

- A preset only adds hiding. It hides both names again, adds its kinds of detail, keeps the person's words and leaves the approval level alone. So it needs no confirmation.
- Use `applyPreset(levels, source, id)`. It goes through the same check as any other change, and logs the same events.
- Nothing records which preset was used. The choices themselves are what counts.
- Wherever presets are offered, show `PRESET_NOTE`: a preset does not make a folder comply with any law or professional rule.

### Previews

The Halfdoor app can show the person what Claude would get from one file ([`src/private/preview.ts`](../src/private/preview.ts)).

- It uses the desk's own `find` and `prepare`, as real answers do. Trial words are added to the words in force, so a preview can only hide more. Its label numbers are its own and thrown away: it uses up none of the folder's numbers, and Claude can't use them.
- It is for the page only. There is no tool or event for it, and nothing goes in `received.jsonl`, `jobs/` or `floor_status`.
- One runs at a time. Closing the request, a newer preview, a new page or Stop everything ends it. The last one is kept in memory for up to 10 minutes.
- Private folders only, with the same rules for the model as a job.

An `open` folder needs the person's confirmation before it can be used, because another program could edit the settings file. Until then it reports `needs_confirmation`.

### Private chat

The person can talk to their own model in the Halfdoor app ([`src/private/chat.ts`](../src/private/chat.ts)).

- **Claude never learns of it.** No tool, no event, nothing in `floor_status` or any file. Only the window's token reaches it, not a terminal's. It is in memory until the person presses Clear, a folder is removed or the helper ends, and at most 60 messages long.
- **It can only suggest.** `chat.ts` has functions that read, and none that send, approve or change a setting. What the model returns is text or a suggestion. The page draws every button, and each does what the same button does elsewhere in the app. Nothing it offers shows Claude more.
- **The person's own message decides what happens.** What sorts a message, and what turns it into a preference, never sees text from a file.
- **Another version of an answer** is made from the text that is already hidden, and goes through the hiding again. It opens in Edit, and is sent only as the person's own version. A version with a label the answer never had is thrown away. New names and numbers are pointed out.
- **"Leave out"** is done by code. The model only says which pieces are meant.
- **Questions about files** look only in folders Halfdoor may read, not in mailboxes. An answer without a matching quote in the file is marked as unsure.
- **Preferences** are wishes for how answers are written, in `preferences.json`. They go into the local model's prompt for private folders, from the next job on, and the person can change them in Settings. They protect nothing, so anything that must stay hidden is offered as a hiding rule. Private details in a preference are hidden in every answer. An answer that repeats one gets the flag `repeats_wish` and waits at every level.
- **One place at the model** is kept free for the chat while it runs.

### Mailboxes

A source can be a Gmail or Outlook mailbox instead of a folder ([`src/mail`](../src/mail)). `list_sources` says which in `kind` (`folder` or `mail`). A message counts as a file.

- **Always private.** `open`, `bypass` and showing its address are refused.
- **What may be read** is `mail` in the source: `provider`, `address`, `read` (`full` or `details`), `folders`, `days`, `most`, `only` and `never`. It must equal what the person confirmed on the page. If the settings file differs in any way, the source reports `needs_confirmation` and nothing is read.
- **Asked again for every message,** so a narrower choice also stops a running job. `never` wins over `only` and looks at the sender and every recipient.
- **Read only.** Every call to a mail service is a GET, to addresses fixed in the code ([`src/mail/apps.ts`](../src/mail/apps.ts)). Attachments are never fetched.
- **Senders and recipients** go to the desk as `known` details, so they are hidden even if the model misses them. The sender also goes to the page as `sender`, so the person sees who wrote. It is never in what Claude gets.
- **Sign-in tokens** stay in memory, or encrypted in `mail-signin.json` if the person asks. They never appear in a tool result, error, event, page state or `daemon.log`.
- **Errors:** `sign_in_needed` when the person has to sign in again, `mail_unavailable` when the service does not answer.
- **Event:** `mail.changed` holds `source_id` and `change` (`connected`, `signed_in`, `signed_out`, `reading` or `disconnected`). Never the account or the choice.
- **Disconnecting** cancels the mailbox's jobs and forgets its labels, because its id can be used again.
- **No finished copies.** There is no folder to save one in.

## The record, and deleting old records

Only the Halfdoor app reaches these. Claude has no tool for them.

- **The record** counts from `events.jsonl`, for a period and optionally one folder or job. The stored text gives only the markers, such as `[name 1]`, and the lists of names. The record says when that text is gone. It lists what was sent, never that it was safe.
- **The rule** is in `records.json`: `mode` (`off`, `ask` or `auto`), `keep_days` and `kinds`. Without the file the mode is `off`. A file that can't be read counts as `off`, and the page says so. Only the page writes it. Turning on `auto`, or making it delete more, needs confirmation.
- **What can go:** lines of `received.jsonl`, files in `jobs/` and files in `receipts/`, matched by exact name. Never the person's files, the settings, `numbers.json` or any other file.
- **`events.jsonl` is never trimmed.** `seq` and job numbers carry on from it, and the record is counted from it.
- **Age:** a job's text and results are as old as the last time the job ended or Claude read from it. A receipt is as old as the day it was made. A job that is running or waiting keeps everything.
- **Once deleted,** Claude can't fetch those results again, also not from memory.
- **When:** `auto` and `ask` are checked at start, every hour while the helper runs, and when the rule changes. Nothing happens while Halfdoor is closed.
- **Events:** `records.deleted` holds the cut-off, the kinds and counts. `records.rule_changed` holds the rule.

## Deleting everything

Only the Halfdoor app reaches this ([`care.ts`](../src/private/care.ts), [`erase.ts`](../src/private/erase.ts)). Claude has no tool for it.

- **By name and content.** Only what is listed in `erase.ts` is deleted from the data folder. A new file there needs a line in that list, and a test fails without it. In Halfdoor's own subfolders only the files it writes go, and the subfolder only if nothing else is in it. `HALFDOOR_HOME` can name a folder with the person's own files, so unless the folder is called `.halfdoor`, a file's content has to look like Halfdoor's too. Anything else stays, such as `roles/`, and the app says how many things that is.
- **Links** are never followed. What is behind one stays, and the app says so.
- **Order:** mailboxes are disconnected while their sign-ins exist, a search company's key leaves the system's key store, then ticked Ollama models go, then all jobs stop, then the files go. The helper ends, and deletes again under its lock what was written meanwhile.
- **Never touched:** the person's folders, finished copies, and Claude Code's settings. Practice letters go only if they are unchanged.
- **Ollama models** go only if the person ticked each one, and only the ones Halfdoor offers.

## New versions

[`news.ts`](../src/private/news.ts) asks GitHub's public list of releases, at most once a day, and only when `updates` in `choices.json` is `on`. It starts as `ask`, and only the person answers. The request holds no version and nothing about the person. A release counts as a security fix if its notes have a heading that starts with "Security". The link the button opens is built from a checked version number, never taken from the answer. Nothing is downloaded or installed by Halfdoor. Claude is not told.

## Details for support

[`support.ts`](../src/private/support.ts) puts in only numbers, versions and words from fixed lists. A model's name is given only if Halfdoor offers it. Nothing from `daemon.log` goes in, because it can hold a path.

## Data folder

`~/.halfdoor`, or `HALFDOOR_HOME`. Readable only by the person's own account.

| File | Holds |
|---|---|
| `config.json` | Settings, including each private folder's own words to hide |
| `confirmed.json` | Folders, modes and privacy choices the person confirmed, own words included |
| `mail-signin.json` | Mailbox sign-ins the person chose to keep, encrypted. Names no account |
| `choices.json` | How the app looks and behaves, as picked under Settings. Nothing about files |
| `everywhere.json` | The person's own words to hide in every private folder |
| `preferences.json` | How the person wants answers written, in their own words, and the private details found in those words |
| `kept-jobs.json` | Jobs kept to use again: their steps and instructions. No folders, file names or answers |
| `events.jsonl` | The event log |
| `jobs/` | Results of open-folder jobs, with origin tags. Private results are never written here |
| `roles/` | The person's own worker roles. Optional |
| `numbers.json` | How far the numbers in labels have got. Nothing about what they stand for |
| `online.jsonl` | Every search and page a local model looked up: time, job, file, words, address and warnings. Real file names, for the person only |
| `received.jsonl` | The exact text Claude received, with time, job and size. Names shown by `list_sources` have no job |
| `receipts/` | One file per receipt |
| `records.json` | When to delete old records. Missing until the person chooses |
| `news.json` | When Halfdoor last looked for a new version, and what it found |
| `run.sock` | How each Claude window reaches the background process |
| `daemon.lock` | Keeps a second background process from starting |
| `daemon.log` | Start-up and crash messages from the background process |
