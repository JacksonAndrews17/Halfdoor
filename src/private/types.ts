/** What the approval page and the private-mode code agree on. Everything here stays on this computer. */
import type { PageActs } from '../act/page.ts';
import type { Offer } from '../guide/offers.ts';
import type { Follow, Limits, StartLevel } from './agreed.ts';
import type { Choices, WorkChoices } from './choices.ts';
import type { Better } from '../scores/team.ts';
import type { Preset } from './presets.ts';
import type { ApprovalLevel, DetailGroup, ErrorCode, Find, KeptJob, KindScore, Mode, OnlineChoice, Privacy, RecordKind, SaveAs, Saved, SearchState, SourceKind, WorkJob, WorkKind, WorkResult } from '../contract/index.ts';
import type { MailState } from '../mail/mail.ts';
import type { TerminalAsk } from './pairing.ts';

/** The word in a label such as [organization 2]. Text written by others may have the British spelling. */
export const labelWord = (kind: string): string => kind.toLowerCase().replace('organisation', 'organization');
export type Kind = 'name' | 'organisation' | 'address' | 'email' | 'phone' | 'account' | 'id' | 'number' | 'link' | 'health' | 'code' | 'other'
  // Found only when the person asked for them. `hidden` is one of the person's own words.
  | 'date' | 'amount' | 'hidden';

/** Why an item needs a person's eyes. Any one of these holds it at `ask_if_flagged`. */
export type Flag =
  | 'private_detail'   // a fixed pattern or the Redactor found something, now hidden
  | 'free_text'        // free writing where a short, fixed answer was expected
  | 'left_visible'     // a detail was found and shown, because the person switched off hiding that kind
  | 'checker_failed'   // the Checker says the file does not support the answer
  | 'scanned'          // read from a picture, so a name may be misread and not hidden. Always waits
  | 'repeats_wish'     // repeats how the person asked the model to write, which Claude should not learn
  | 'too_long'         // over the size limit
  | 'check_incomplete'; // a check could not run, so nothing is known about it

export interface Hidden { /** What Claude sees instead, such as "[name 1]". */ label: string; value: string }

export interface PageItem {
  /** Such as "job_7/item_12". */
  key: string;
  /** Real file name. Shown on the page only. */
  file: string;
  /** Who a message is from, name and address. Shown to the person only, and never part of what Claude gets. */
  sender?: string;
  /** What Claude calls the file: "file_012", or its real name if the person chose to show names. */
  alias: string;
  part?: string;
  /** Exactly what Claude will receive if approved. */
  text: string;
  /** Sent back with a decision, so only the text that was on screen can be approved. */
  hash: string;
  /** True when `text` is a JSON list and must stay one after an edit. */
  structured: boolean;
  flags: Flag[];
  hidden: Hidden[];
  /** Kinds of detail found in this answer and left visible, because the person chose that. */
  left_visible: DetailGroup[];
  /** The file holds text that looks like an instruction to an AI: left out of what the model read, or read with it. For the person only. It changes nothing about when or whether the answer goes. */
  planted?: 'left_out' | 'read' | 'hint';
  expires_at: string;
}

export interface PageJob {
  job_id: string; label: string; instruction: string; source: string; level: ApprovalLevel;
  /** Labels in the instruction, and the real details the local model was given in their place. */
  stands_for: Hidden[];
  /** More results may still arrive. */
  running: boolean;
  /** The person pressed "Send the rest of this job without asking". */
  rest_approved: boolean;
  released: number; withheld: number; items: PageItem[];
  /** Files that gave no answer. Claude is told only that they failed. */
  failures: { file: string; code: ErrorCode }[];
}

/** One stand-in and the real detail behind it. Never leaves this computer. */
export interface StandIn {
  label: string;
  /** Every way it was written in the answers and, for a name, in the file. */
  forms: string[];
  /** Missing when the forms may not be the same person or thing, so the person has to choose. */
  value?: string;
}

/** A draft from Claude, waiting for the person to check it with the real details in and save it. */
export interface PageCopy {
  copy_id: string; source: string;
  /** Claude's words, stand-ins and all. */ title: string; text: string;
  format: 'docx' | 'md' | 'txt'; names: StandIn[]; /** Suggested, inside the private folder. */ folder: string; expires_at: string;
}

export interface PageFolder {
  source: string; kind: SourceKind; path: string; mode: Mode; level: ApprovalLevel;
  bypass_ends_at?: string;
  /** What the settings file asks for but nobody has confirmed. It has no effect until confirmed here. */
  asked_for?: { mode: Mode; level: ApprovalLevel };
  /** In force now. */
  privacy: Privacy;
  /** The settings file asks to show Claude more than the person confirmed. That has no effect. */
  privacy_file_looser: boolean;
  /** What Claude gets from a job with steps over all of it. */
  follow: Follow;
  /** A whole home folder, drive or computer. */
  broad: boolean;
  /** The id of the folder this one sits inside. This one keeps its own settings. */
  inside?: string;
  /** Private folders inside this one that vanished from the settings file. They stay closed until the person includes them. */
  left_out: string[];
  /** Missing until someone looked through the folder. */
  size?: { files: number; counting: boolean; /** Folders the system would not open. */ unopened: number; cut: boolean };
  /** Other ways Claude may be able to open this folder. */
  warnings: string[];
  /** What the local model may do on the web for jobs on it. */ online?: OnlineChoice;
}

/** Claude asked for a job, and the person has to pick the files first. */
export interface PageAsk { id: string; source: string; path: string; label: string; instruction: string; stands_for: Hidden[]; /** What Claude looked for. */ find?: Find; most: number }
/** One folder while picking files. Paths are relative to the source, with "/" between parts. */
export interface PagePick { at: string; counting: boolean; total: number; matching: number; folders: { path: string; files: number; matching: number }[]; files: { path: string; matching: boolean; /** Which of the words it has. */ words?: string[] }[]; more: number;
  /** Only when Halfdoor also looks inside the files. */ search?: { searched: number; of: number; done: boolean; failed: boolean; unread: number; away: number } }
/** A place on this computer that can be added, for the page. */
export interface PagePlace { label: string; paths: string[]; broad: boolean; added: boolean }
export interface PageBrowse { path: string; parent?: string; folders: { name: string; path: string; added: boolean }[]; more: number }

export interface PageState {
  server_time: string; stopped: boolean; /** The person paused all jobs. */ paused?: true; model: string;
  /** Goes up when the person asks for the window while it is already open. */
  show: number;
  /** Where the floor asked the open window to go. Same values as SHOW in page.ts. */
  show_first?: string;
  /** A button inside Claude asked for it. */ show_from_claude?: true;
  approval: { bypass_minutes: number; max_release_chars: number };
  /** Starting choices by kind of paperwork, and the sentence shown with them. */
  presets: readonly Preset[]; preset_note: string;
  /** Whether Halfdoor is among this computer's apps, and whether it can add itself. */
  app: { installed: boolean; can_install: boolean };
  /** Claude has given Halfdoor a job before, as far as the log goes back. */
  started: boolean;
  /** The limits that count for everything. */ limits: Limits;
  jobs: PageJob[]; folders: PageFolder[]; asks: PageAsk[]; copies: PageCopy[];
  /** The person's own words, hidden in every private folder. */
  everywhere: string[];
  /** How a folder that is added from now on starts. */ start_level: StartLevel;
  /** Newer versions. `ask`: the person has not said yet whether Halfdoor may look. */ news?: PageNews & { ask?: true };
  /** Where the person can write for help. */ support_email?: string;
  /** The newest job failed as a whole. */ ended_early?: { label: string; model_off: boolean };
  /** The model app is not answering, so a running job waits for it. */ model_off?: true;
  /** The model is not on this computer. Shown on every screen. `agreed`: private folders may use it. */
  other_computer?: { address: string; model: string; encrypted: boolean; agreed: boolean };
  /** Who does the searching for local models. */ search?: SearchState;
  /** Ollama saves what it reads here. `ask`: no file is read until the person agrees. */ model_saves?: 'ask' | 'agreed';
  /** The folder where Ollama saved texts earlier. Left out once the person has read the notice. */ saved_at?: string;
  /** Folders from the form in a Claude app, which came back empty. Claude can't use them until the person decides. */
  form_gone?: string[];
  /** The real details behind stand-ins Claude was given are still in memory. */
  names_kept: boolean;
  /** Acting on websites: the choices, the sites and the tasks. */ acts?: PageActs;
  /** Jobs with steps, newest first. */ work?: PageWork[]; /** And those kept for next time. */ kept?: PageKept[];
  /** Mailboxes, which are in `folders` too. */
  mail?: MailState;
  /** A terminal window asks to show what waits. The person compares the number. */
  terminal?: TerminalAsk;
  /** A terminal is connected now. */
  terminal_on?: true;
  /** Old records wait for the person's yes. Only in "ask" mode, and not after "Not now". */
  records_due?: DeletePlan;
}

/** A job with steps in the list. Its steps and results come with GET /api/work. `needs`: it waits for the person. `units`: which piece of a trial is which file. */
export type PageWork = Omit<WorkJob, 'steps'> & { needs: boolean; /** How many things were looked up. The list comes with GET /api/work. */ looked?: number; units?: { file: string; unit_id: string }[] };
export interface PageWorkJob { job: WorkJob; result?: WorkResult; /** Ways to save it, the best first. */ save?: SaveAs[]; /** What other steps made, to look at and save but not to change. */ others?: { step: string; title: string; /** Its answers with a warning. */ doubtful: number }[]; /** The step `result` is of, if not the last. */ step?: string }
export type PageKept = Pick<KeptJob, 'id' | 'title' | 'for_what'>;
/** `where` is the folder's own name. */
export type PageSaved = Saved & { where: string };

/** Newer versions. Nothing here came from the web as text: only checked version numbers. */
export interface PageNews {
  version: string; /** When it last got an answer. */ looked_at?: string;
  /** `how`: the download for this computer, the release page, or Claude Code's own update. `later`: the person put it off. */
  newer?: { version: string; security: boolean; how: 'file' | 'page' | 'plugin'; later?: true };
}
/** What Halfdoor keeps, for the page that can delete it. */
export interface PageKeeps {
  bytes: Record<'history' | 'results' | 'jobs' | 'choices' | 'mail' | 'programs', number>;
  /** Things in the data folder that Halfdoor did not make. They stay. */ others: number; /** Part of it is somewhere else, through a link the person made. */ linked: boolean;
  folders: number; mailboxes: number; /** Halfdoor is in the person's apps. */ app: boolean; /** The made-up letters are in the home folder. */ practice: boolean;
  /** Claude Code was told to stay out of private folders. Those lines stay. */ blocked: boolean;
  /** In Ollama, and of the kinds Halfdoor downloads. Each is only deleted if ticked. */ models: { name: string; title: string; gb: number }[];
}
/** What was left after deleting everything. */
export interface PageErased { ok: true; /** Something could not be deleted. */ files: boolean; /** What is behind a link stays. */ linked: boolean; /** The window's own files go once it is closed. */ window: boolean; models: string[]; /** Has to be withdrawn at Microsoft. */ outlook: boolean; /** The mailbox could not be signed out. */ mail: boolean; app: boolean }

/** All a terminal gets: what waits, and how many other things wait that only the window can show. */
export interface TerminalState { server_time: string; elsewhere: number; jobs: Pick<PageJob, 'job_id' | 'label' | 'running' | 'items'>[] }

/** The small model that warns about text meant to steer an AI. */
export interface PageSteer { state: 'missing' | 'downloading' | 'failed' | 'here'; mb: number; /** Bytes so far. */ done?: number }

export interface PageSource { text: string; marks: { start: number; end: number; kind: 'private' | 'quoted' | 'planted' }[] }

/** What Claude would get from one file. For the page only: it never becomes a result. */
export interface PagePreview {
  file: string; /** What Claude would call the file. Missing while names are hidden: then it gets a number, which only a real job uses up. */ alias?: string;
  /** The piece shown, when the file is too long for one. */
  part?: { n: number; of: number };
  /** True when `text` is the local model's answer to the person's question. False when it is the file itself. */
  asked: boolean;
  text: string; hidden: Hidden[]; left_visible: DetailGroup[]; flags: Flag[];
  level: ApprovalLevel;
  /** At this level, would an answer like this wait for the person? Means something only when `asked`. */
  waits: boolean;
  /** False when a check could not run, so more may be private than is shown. */
  complete: boolean;
  /** The words being tried, and how often each is in this piece of the file. */
  words: { word: string; found: number }[];
  source: PageSource;
}

/** One line of received.jsonl: what Claude actually got. */
export interface Received { ts: string; /** Missing when Claude listed the folders and was shown names. */ job_id?: string; mode: Mode; chars: number; results: unknown[]; /** What the job was called and where it read, if the log still says. */ label?: string; source?: string; /** The person's own names for the files Claude knows by a stand-in, as far as they are still in memory. */ names?: Record<string, string>; /** What the labels in these answers stand for, as far as that is still in memory. */ stands_for?: Hidden[]; /** Ids of the answers that went without the person reading them. */ unseen?: string[] }

/** When old records go. `off` deletes nothing. `ask` waits for a yes on the page. `auto` does not. */
export interface DeleteRule { mode: 'off' | 'ask' | 'auto'; keep_days: number; kinds: RecordKind[] }

/** What a deletion would remove. Send `before` and `kinds` back to delete exactly this. */
export interface DeletePlan { before: string; kinds: RecordKind[]; counts: Record<RecordKind, number> }

export interface RecordsState {
  rule: DeleteRule;
  /** The saved rule could not be read, so nothing is deleted until the person chooses again. */
  broken: boolean;
  /** The last time anything was deleted. */
  last?: { ts: string; by: 'person' | 'server'; counts: Record<RecordKind, number> };
}

export interface RecordCounts {
  /** Answers the local model finished, and pieces that failed. */ answered: number; failed: number;
  approved: number; edited: number; rejected: number; expired: number;
  /** Released by a rule with nobody looking, after hiding. */ unseen: number;
  /** Released while bypass was on: nothing hidden or checked. */ bypassed: number;
  /** What Claude collected. The same answer read twice counts twice. */ sent: number; chars: number;
}
export interface RecordJob extends RecordCounts { job_id: string; label: string; source: string; mode: Mode; /** At the start of the job. */ level?: ApprovalLevel; first: string; last: string }

/** One job in a few numbers, for the person only. */
export interface JobSummary {
  job_id: string; label: string; source: string; mode: Mode; /** Pieces the model finished, and that gave no answer. */ read: number; failed: number;
  /** By the person: sent (edited ones too), edited, not sent. */ sent: number; edited: number; kept: number; /** Sent by a rule. */ alone: number;
  /** How many different details of each kind are hidden in what Claude may have. */ hidden: Record<string, number>;
}
/** Everything the Settings screen shows. */
export interface PageSettings {
  choices: Choices; work: WorkChoices; /** What this computer's region puts first in a date. */ dates_here?: 'day' | 'month';
  /** These two loosen a rule, so a looser one is refused without `confirm`. */ start_level: StartLevel; unread_chars: number; limits: Limits;
  /** The small extra model for text meant to steer an AI. */ steer?: PageSteer;
  /** What this computer can do. */ can: { icon: boolean };
  /** Only with `?models=1`, because looking for them takes a moment. */ models?: PageModels;
}
export interface PageModels {
  chosen?: { name: string; app?: string; ready: boolean }; memory_gb: number;
  apps: { app: string; models: string[] }[];
  /** Memory of a separate graphics card. */ card_gb?: number;
  /** Halfdoor's whole list, the two to four that suit this computer first. */ offers: Offer[];
  /** Exact names, in Ollama, of the models we tested for finding private details. */ hiding_tested: string[];
  download?: { name: string; state: 'running' | 'done' | 'failed' | 'cancelled'; done: number; total: number; message?: string };
}
/** More than one model: who does which kind of step. Nothing where that isn't possible. */
export interface PageTeam {
  main: string; /** As chosen. */ on: Partial<Record<WorkKind, string>>;
  /** Chosen, and not in the model app now. */ missing: string[];
  /** In the same app. */ others: { model: string; title?: string; scores: KindScore[]; /** As Halfdoor made it. */ made?: true; /** Every kind was measured here. */ checked: boolean; minutes?: { from: number; to: number }; /** Why the last check of it did not finish. */ failed?: string }[];
  scores: KindScore[];
  /** Measured to be clearly better than the main one, and here. */ better: Better[];
  /** The same by our own tests, for models that are not here yet. */ worth: (Better & { title: string; gb: number })[];
  check?: { model: string; done: number; of: number; waiting: boolean };
}
/** The one-page record. Counts come from the activity log, so they survive deleting the text. */
export interface ClaudeRecord {
  made_at: string; from: string; to: string; source?: string; job_id?: string;
  /** Newest first. */ jobs: RecordJob[]; totals: RecordCounts;
  /** Answers Claude received, each counted once. Only from text Halfdoor still has. */ different: number;
  models: string[];
  /** Real folder and file names Claude was shown in lists of private folders. Missing when one job was asked for. */
  names?: { times: number; names: number };
  /** How often each marker, such as "[name 1]", stands in the text Claude received. Only from text still kept. */
  markers: Record<string, number>;
  /** Jobs whose exact text was deleted, so `markers` leaves them out. */ text_gone: number;
  /** Lists of names from before this moment were deleted, and the period starts earlier. */ names_gone_before?: string;
}

/*
 * HTTP API of the approval page. JSON both ways. Every call except the first two needs the
 * header `x-lw-token`. Errors: {"error": {"code", "message"}} with a plain-English message.
 *
 *   POST /api/session       {code}                    -> {token}   code comes from the address, works once
 *   POST /api/reopen        {}                        -> {ok}      opens a fresh page in the browser
 *   GET  /api/state                                   -> PageState
 *   GET  /api/source?item=job_7/item_12               -> PageSource
 *   GET  /api/received                                -> {entries: Received[]}   newest first, last 200
 *   POST /api/approve       {items: [{key, hash}]}    -> {ok}      all or nothing
 *   POST /api/approve-rest  {job_id, items: [{key, hash}]} -> {ok} those, plus everything still to come in the job
 *   POST /api/edit          {key, hash, text}         -> {ok}      saves and releases `text`
 *   POST /api/reject        {key}                     -> {ok}
 *   POST /api/level         {source, level, confirm, minutes?} -> {ok}   looser needs confirm: true
 *   POST /api/mode          {source, mode, confirm}   -> {ok}      private to open needs confirm: true
 *   POST /api/privacy       {source, change, confirm} -> {ok}      change: any of folder_name, file_names, hide, words.
 *                                                             A list replaces the old one. Showing more needs confirm: true
 *   POST /api/preset        {source, preset}          -> {ok}      adds a preset's hiding. Never shows more
 *   GET  /api/mail-folders?source=mail-1              -> {folders: {id, name}[]}   asks the mail service, so it can take a few seconds
 *   POST /api/mail-connect  {provider, read?, keep, source?} -> {ok}  opens the company's sign-in page. `source` signs in again. Watch `mail` in the state
 *   POST /api/mail-check-keep {}                      -> {ok}      finds out whether a sign-in can be kept, then `mail.can_keep` is in the state. Can be slow
 *   POST /api/mail-cancel   {}                        -> {ok}      gives up waiting for a sign-in, or clears its `problem`
 *   POST /api/mail-choose   {source, change, confirm} -> {ok}      change: any of read, folders, days, most, only, never. Reading more, and the
 *                                                             first choice, need confirm: true. read can only go from full to details here
 *   POST /api/mail-signout  {source}                  -> {ok}
 *   POST /api/mail-disconnect {source}                -> {ok}      signs out and forgets the mailbox's settings
 *   GET  /api/keeps                                   -> PageKeeps
 *   POST /api/erase         {models, confirm: true}   -> PageErased   deletes everything Halfdoor keeps, then it closes
 *   GET  /api/support                                 -> {text}
 *   POST /api/news-look | news-later | news-get | news-notes | ask-help   {} -> {ok}
 *   GET  /api/settings                                -> PageSettings
 *   POST /api/settings      {any of Change in choices.ts} -> {ok}  none of these lets Claude see more
 *   POST /api/settings-reset {}                       -> {ok}      back to the first day, which is never looser
 *   POST /api/model         {app, name}               -> {ok}      a model that an app on this computer has now
 *   POST /api/model-get     {name}                    -> {ok}      Ollama downloads one of the offered models, which is then used
 *   POST /api/model-stop    {}                        -> {ok}      stops that download
 *   GET  /api/team                                    -> {team: PageTeam | null}   other models for single kinds of steps
 *   POST /api/team          {kinds, name | null}      -> {ok}      that model does these steps, or the main one again
 *   POST /api/team-get      {kinds, name}             -> {ok}      the same, after Ollama has downloaded it
 *   GET  /api/scores                                  -> {scores?: PageScores}   in src/scores. Missing when no model is chosen
 *   POST /api/scores-check  {name?}                      -> {ok}      starts the short check. Watch `check` in the scores
 *   POST /api/steer-add     {}                        -> {ok}      downloads the small model that warns about text meant to steer an AI
 *   POST /api/steer-stop    {}                        -> {ok}      stops that download
 *   POST /api/steer-remove  {}                        -> {ok}      deletes it. Refused while it is on, because turning it off asks for a yes
 *   POST /api/scores-stop   {}                        -> {ok}      keeps the kinds that were finished
 *   POST /api/scores-forget {}                        -> {ok}      drops every answer the person marked as right or wrong
 *   POST /api/start-level   {level, confirm?}         -> {ok}      how a folder added later starts
 *   POST /api/unread-chars  {chars, confirm?}         -> {ok}      longer answers than this always wait
 *   POST /api/limits        {name, value, confirm?}   -> {ok}      one of LIMITS in agreed.ts, now in `limits` of the state
 *   POST /api/follow        {source, to, confirm?}    -> {ok}      what Claude gets from a full job of this folder
 *   POST /api/other-look    {address}                 -> {origin, address, encrypted, models}  asks a computer on the home network
 *   POST /api/other-use     {origin, name, confirm}   -> {ok}      files are read there from now on
 *   POST /api/other-stop    {}                        -> {ok}      back to the model used here before
 *   POST /api/model-saves   {agree, confirm?}         -> {ok}      files are read although Ollama saves them. Agreeing needs confirm: true
 *   POST /api/model-again   {}                        -> {ok}      tries Halfdoor's own Ollama again
 *   POST /api/saved-folder  {}                        -> {ok}      shows the folder that `saved_at` is in. Nothing is deleted
 *   POST /api/form-folders  {keep}                    -> {ok}      what to do with the folders in form_gone
 *   GET  /api/summary?job=job_7                       -> {summary?: JobSummary}
 *   GET  /api/record?from=&to=&source=&job=           -> ClaudeRecord    from and to are ISO times; source and job are optional
 *   GET  /api/records                                 -> RecordsState
 *   GET  /api/records-plan?days=30&kinds=received,results -> DeletePlan  days 0 means everything up to now
 *   POST /api/records-rule   {mode, keep_days, kinds, confirm} -> {ok}   `auto` that deletes more than before needs confirm: true
 *   POST /api/records-delete {before, kinds, confirm} -> {ok}      always needs confirm: true
 *   POST /api/records-later {}                        -> {ok}      in "ask" mode, asks again in a week
 *   POST /api/everywhere    {words, confirm}         -> {ok}      replaces the list. Removing a word needs confirm: true
 *   GET  /api/places                                  -> {places: PagePlace[]}   usual places and drives
 *   GET  /api/browse?path=                            -> PageBrowse   folders inside one folder. No path: the home folder
 *   POST /api/folder-add    {paths, confirm}          -> {ok, added}  private, asking about every item. Broad ones need confirm: true
 *   POST /api/folder-remove {source, confirm}         -> {ok}      always needs confirm: true. No file is deleted
 *   POST /api/folder-include {source, path, confirm}  -> {ok}      a left-out folder joins the one around it. Needs confirm: true
 *   GET  /api/pick?id=&at=                            -> PagePick  files for a job that waits for a choice
 *   POST /api/pick          {id, paths, matching?}    -> {ok, files}  paths of folders or files. matching: only files that match
 *   POST /api/pick-none     {id}                      -> {ok}      turns the job down
 *   POST /api/copy-save     {copy_id, values: {label: value}, text?, name, folder} -> {ok, saved}   saved is the full path
 *   POST /api/mail-draft {title, text, confirm}     -> {ok}      a new message in the person's mail app, without a receiver. Needs confirm: true
 *   POST /api/copy-discard  {copy_id}                 -> {ok}
 *   POST /api/forget-names  {}                        -> {ok}      forgets what every stand-in stood for, and drops waiting drafts
 *   GET  /api/files?source=docs&find=lease             -> {files: string[], total}   real names, first 200
 *   POST /api/preview       {source, file, part?, instruction?, words?} -> PagePreview   can take minutes. Closing the request stops it
 *   POST /api/preview-forget {}                       -> {ok}      drops the preview kept in memory
 *   GET  /api/work?job=job_7                          -> PageWorkJob
 *   GET  /api/work-source?job=job_7&unit=u3           -> {text, marks: {start, end}[]}
 *   POST /api/work-assign   {job_id, step, who}       -> {ok}      before it starts. Claude is never told
 *   POST /api/work-start    {job_id}                  -> {ok}      the only way a full run of a private folder begins
 *   POST /api/work-again    {job_id, files}           -> {ok, job_id}   a new job: a trial on 1 to 5 other files, or "all"
 *   POST /api/work-redo     {job_id, units, note, whole?} -> {ok}  the note goes to the local model only. `whole` also reads what was left out as planted text
 *   POST /api/work-count    {job_id, counted}         -> {ok}      whether totals count files the model took for another kind
 *   POST /api/work-fill     {job_id, step, unit_id, n, values} -> {ok}      fills in an earlier step for one file, or with no values says that the file belongs
 *   POST /api/work-edit     {job_id, unit_id, n, change: {values} or {text}} -> {ok}
 *   POST /api/work-mark     {job_id, unit_id, mark}   -> {ok}      stays on this computer
 *   POST /api/work-save     {job_id, as, name}        -> {ok, saved: PageSaved}   always new files
 *   POST /api/work-folder   {job_id}                  -> {ok}      shows the folder it was last saved in
 *   POST /api/work-keep     {job_id, title, for_what} -> {ok}      the steps, for next time. Claude can read these
 *   POST /api/kept-remove   {id}                      -> {ok}
 *   GET  /api/kept?job=kept_2                         -> KeptJob
 *   POST /api/work-stop     {job_id}                  -> {ok}
 *   POST /api/work-discard  {job_id, confirm}         -> {ok}      results that aren't saved need confirm: true
 *   POST /api/online-search {service, address?, key?, confirm} -> {ok}  who does the searching. Always needs confirm: true
 *   POST /api/online-key-forget {}                   -> {ok}      forgets the person's key
 *   POST /api/online-folder {source, choice, confirm} -> {ok}      what the model may do on the web. Anything looser needs confirm: true
 *   POST /api/online-job    {job_id, choice, confirm} -> {ok}      the same for one job. null goes back to the folder's setting
 *   POST /api/online-answer {id, send, words?}        -> {ok}      words that wait to go out. `words` are the person's own version
 *   POST /api/acts-*: acting on websites. Each body is in src/act/page.ts. GET /api/acts-history -> {lines: ActLine[]}
 *   GET  /api/online                                  -> {lines: OnlineLine[]}   everything that went out, newest first
 *   POST /api/online-clear  {confirm}                 -> {ok}      deletes that list. Always needs confirm: true
 *   POST /api/terminal-allow {id}                     -> {ok}      lets the terminal that is asking show what waits
 *   POST /api/terminal-deny {id}                      -> {ok}      and no other may ask for a minute
 *   POST /api/terminal-off  {}                        -> {ok}      disconnects it
 *   GET  /api/guard                                   -> BlockPlan  the rules that keep Claude Code out of private folders
 *   POST /api/guard         {sandbox}                 -> {ok}      adds them
 *   POST /api/stop          {}                        -> {ok}
 *   POST /api/resume        {}                        -> {ok}
 *   POST /api/app-install   {}                        -> {ok, where}  adds Halfdoor to this computer's apps. `where` is a sentence saying where
 *   POST /api/app-remove    {}                        -> {ok}  takes it out again. Only what Halfdoor made
 *
 * A connected terminal (`halfdoor review --here`) has a token of its own, good for these and nothing else:
 *   GET  /api/state?used=                             -> TerminalState   `used` when a key was pressed since the last time
 *   GET  /api/source?item=job_7/item_12               -> PageSource
 *   POST /api/approve       {items: [{key, hash}]}    -> {ok}      exactly one
 *   POST /api/reject        {key}                     -> {ok}
 *   POST /api/terminal-bye  {}                        -> {ok}      its token stops working
 */

/** What the private chat can give back. Only the page sees it. A suggestion does nothing until the person presses a button. */
export interface ChatFound { source: string; folder?: string; file: string; answer: string; /** Words that really are in the file. */ quote?: string; unsure?: true; scanned?: true; /** Only part of a long file was read. */ part?: true }
export interface ChatReply {
  text: string;
  /** The model can't be sure of this. */ unsure?: true;
  /** From the model itself, not from a file. */ own_words?: true;
  failed?: true;
  /** Another version of a waiting answer, hidden again. */ version?: { key: string; hash: string; text: string };
  /** Names and numbers in it that the answer did not have. */ added?: string[];
  /** What may be private in the answer `about`. */ details?: string[]; about?: { key: string; hash: string }; left_visible?: DetailGroup[];
  hidden?: Hidden[];
  /** A wish to save, and what to hide for real instead. */ wish?: string; hide?: { words: string[]; kinds: DetailGroup[] };
  /** Offer the ways to where buttons and settings are. */ screens?: true;
  found?: ChatFound[];
  looked?: { read: number; files: number; matched?: number; unread?: number; /** The search ran out of time. */ cut?: true };
}
export interface ChatTurn extends ChatReply { id: number; from: 'person' | 'model'; /** The file behind the answer on screen. */ file?: string }
export interface ChatState { turns: ChatTurn[]; /** What the model is busy with for the chat. */ doing?: string; wishes: string[] }
