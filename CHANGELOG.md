# Changelog

## Unreleased

- The notice when Claude needs you now also says when Claude has a question
  for you ("read-along updates has a question for you"), not only a
  permission prompt. A plan to approve was already said, as a permission
  prompt.
- The notice is heard at once: it cuts into a read, which then goes on from
  the sentence it was on (a paused read stays paused). Before, it waited
  for the read to end, and behind a paused read until that was resumed and
  finished. Notices from several sessions are still said one after another,
  and starting a read no longer drops a notice waiting its turn.

## 0.10.0 (2026-12-19)

- Needs Claude Code 2.1.339 or later (it was 2.1.287): read-along now uses
  what that version draws and hears (text weight, values kept with the
  conversation, keys at the prompt, the session's state, a scrolling pane).
  The plugin says so itself (`engines` in its manifest), so an older Claude
  Code is not given this version.
- Tables are highlighted again beside a docked pane. Since Claude Code
  2.1.339 a message is drawn in the conversation's column alone (66 cells
  with the file tree open), so most tables were too wide and the row being
  read fell back to bold. Read-along now fits a table to the column as
  Claude Code does, wrapping each cell's text inside its column, and the row
  being read keeps its background on every line.
- The line being read looks as Claude Code draws it: a heading keeps its
  weight (an h1 also its italics and underline), a quote its dim bar and
  italics, a task its checkbox, inline code and links their colours, a line
  break stays a break, and a table's header is centred and regular. The
  voice no longer says the `x` of a ticked task.
- The highlight has a style and a colour, set apart. The style is how the
  sentence is marked: `background`, `underline`, `bold`, `reverse` (as
  before) or `none`. The colour is by name (`accent`, `soft`, `orange`,
  `green`, `red` and `plain` from your theme, `marker`, and the gradients
  `sunset`, `ocean` and `aurora`) or your own, typed in the settings pane or
  with `/read-along highlight background #7d1010/#ffffff`; hex colours
  joined by `>` make a gradient. Your own colour stays on offer in the pane
  after you pick another. A colour kept in the highlight setting by 0.9.2
  still works, as a background in that colour.
- Mark the word being heard, optional: underlined, bold or on a block of
  colour inside the sentence. The Windows voices and Kokoro on PyTorch say
  when each word starts; for other voices the service works it out from the
  sound, usually to within a word. A script written without spaces
  (Japanese, Chinese, Thai) needs a voice that reports its words.
  The block is a shade of the sentence's own colour, a step lighter or
  darker with the text still easy to read, where it used to swap the text's
  colour and the background's. `auto` works the shade out; `lighter` and
  `darker` set it yourself where that looks wrong on your terminal or theme.
  With the `auto` theme or an ANSI one, whose colours can't be known, the
  block is the highlight colour as it is.
- Two more settings for the read: mark the line with a bar in the margin or
  a frame, and dim the rest of the message.
- The settings pane has four tabs, Voice, Auto-read, Look and Player, with each
  setting's name in one column and its choices beside it. The explanations
  show when you press `?`. Look has a sample drawn in the look chosen.
- The player's places are each on or off on their own, in the settings'
  Player tab: above the prompt and under the prompt. Under the prompt is
  now a short player at the right end of the hint line, there whether or
  not a read plays: the voice, the speed, auto-read, play last reply and
  the settings, then the read's time and controls. It was dim text that
  showed only during a read. The row above the prompt carries the voice and
  the speed while nothing plays too. Where the column is short of room the
  rows give up auto-read and then the speed before they would wrap.
- The row under the message being read is now the message buttons'
  `always`, which keeps the buttons at every message's top-right corner,
  with the read's time on the one being read (they were a row under every
  message). In a narrow column they give up the time, then the speed, then
  the voice, so play and stop stay in sight; on a light theme they sit on
  white. A `player` setting of `message` or `band+message` still gives
  them, with the message buttons `off` too.
  The message buttons are in the Player tab, and `glyph` shows the player's
  icon in colour, where it was a small dim note.
- This session's choices last with the conversation: a resume or a
  compaction keeps them (a rewind goes back to the choices of that moment).
  Only what you changed is kept, so defaults you save later still apply to
  the rest; choosing one voice no longer keeps every language's. Saving as
  defaults lets go of the session's own choices, since the defaults now hold
  them.
- `ctrl+x p` pauses and resumes and `ctrl+x s` stops while something is
  read, from the prompt, a pane or the band, not only in the focused player.
  (Claude Code passes no keys to mods while one of its own questions, menus
  or dialogs is open.)
- Say when Claude waits for your permission, optional and off by default:
  when a permission prompt opens, read-along says which session asks and
  for what, after anything being read: "read-along updates needs your
  permission to run a command: Delete the build output". The session is
  named as `claude agents` names it (your /rename, else Claude Code's own
  name for it, else the project's folder), since every session shares the
  one voice. A short chime plays before it. The name, what it asks and the
  chime each have a setting, all on, under Permission asks in the
  Auto-read tab. If you answer before its turn comes, it
  is not said.
- `/read-along stop`, `pause` and the rest run at once when typed while
  Claude is answering. What the command prints between turns stays out of
  what Claude reads (but for `doctor` and `setup`).
- A summary block (Claude Code's summing-up of Claude's text between tool
  calls) has the message buttons too, and is highlighted while it is read.
  Auto-read and play last reply read Claude's full text, which isn't on
  screen there, so those reads leave it unmarked.
- Fixed: two quick presses on faster, slower, the volume, the voice or
  auto-read counted once;
  with the player under the message and the hover buttons, a press was
  refused because each button was drawn twice; a custom highlight colour
  could get white text on a mid-tone (now the text with the better
  contrast, per colour along a gradient); a highlight setting with no colour
  in it (`/`) left the message and the settings undrawn.
- Fixed in what is read: a code block inside a list item, or fenced with
  `~~~`, was read aloud with "read code" off and drawn in pieces while the
  line above it was read; `[x]` opening an ordinary line was dropped from
  speech; a slash command was read aloud with auto-read of your messages.
- Fixed in tables: a joined emoji (a family, a flag) is kept whole and
  measured as two cells, signs such as © and ▶ as one.
- Sturdier: choices brought back from the transcript are checked for range
  (speed, volume) and for known voice groups; the service keeps speed and
  volume in range whatever it is sent; a service being replaced no longer
  removes its replacement's socket.
- The settings scroll between the read's state and the buttons, which stay
  put.
- The band above the prompt is a row per mod now, so the player no longer
  wraps other mods' rows; the check for a mod that hides it, and what it
  says, follow.
- The service's scripts moved from `bin/` to `service/`: a plugin's `bin/`
  is put on the PATH, and claude.ai refuses plugins that have one. A service
  still running from the old folder is replaced at the next read.

- Pocket TTS, optional: Kyutai's model adds 27 voices and voices of your own,
  cloned from a short recording. `/read-along setup` offers it, or
  `setup.py pocket` installs it (about 1.3 GB, CPU), or points at an existing
  install with `--python`. It reads the main language when it has a model for
  it (English, French, German, Italian, Portuguese, Spanish, Dutch). Your
  voices are files in the data folder's `voices` folder; cloning needs a
  Hugging Face sign-in to Kyutai's gated model, and only voices whose owner
  agreed may be cloned. `auto` never picks Pocket TTS voices.
- `setup.py kokoro --torch` gets PyTorch's CPU build on Linux without an
  NVIDIA GPU again; it was taking the CUDA build from PyPI.
- Say numbers and symbols as words, optional and off by default: before a
  message is read, Claude Haiku (the `haiku` alias, through your Claude Code
  session) lists how to say its numbers, versions, symbols and abbreviations,
  and the voice says those while the screen and the highlight keep the text
  as written. With it on, each message read is sent once to Haiku; messages
  with no digits or symbols aren't. Settings, or `/read-along words on|off`.
- Reset: "reset…" in the settings and `/read-along reset` put this session's
  choices back to your saved defaults; `/read-along reset defaults` puts the
  saved settings back to the plugin's own. Both ask first.
- The settings list the voices in rows by engine, your own voices first, and
  ask the service for them each time, so newly installed voices show up.
- Pocket TTS starts speaking sooner: its speech is streamed, using Pocket
  TTS's own `generate_audio_stream`, so playback begins after about a quarter
  of a second instead of after the whole first sentence.
- A queued read (auto-read's next update, say) has its first sentences made
  while the current read plays, so it follows without a pause.

## 0.9.2 (2026-10-13)

- While a nested list item is read, the items after it keep their indent;
  the next deeper item used to jump to the left edge, as if a new list began.

## 0.9.1 (2026-10-11)

The highlight follows more of a reply: formatted lines, web addresses, list
items and tables.

- The line being read keeps its bold, italics, struck-through text and links
  (underlined) under the highlight, in the highlight's one colour; it used to
  turn plain while highlighted.
- A web address in the line being read keeps the highlight's background.
- A list item being read keeps Claude Code's `-` marker, and its wrapped lines
  hang under the text.
- A table row being read is highlighted too: read-along draws the whole table
  in Claude Code's box style with that row on the highlight's background
  (a table too wide for the window keeps Claude Code's drawing, the row in
  bold). Table rows had no highlight before.

## 0.9.0 (2026-10-11)

The first public version, renamed from read-aloud: a preview. Used day to day
on WSL; on Linux and macOS it passes CI but hasn't been tried by hand yet.

- `/read-along doctor` lists the surfaces following the session and what each
  has asked read-along to draw. Over Remote Control, the Claude phone and
  desktop apps show no buttons yet; typed commands work from them
  ([#6](https://github.com/tomfluff/claude-read-along/issues/6)).
- When another mod hides the player above the prompt (one listed before
  read-along in `enabledPlugins` that draws there without passing the band
  on), read-along says so once, shows the player on the line under the
  prompt meanwhile, and `/read-along doctor` reports it.
- "Read thinking updates" (off by default; `/read-along auto thinking on`):
  with auto-read `all`, also read Claude's thinking, for setups that show it
  as updates in the transcript, where a step can show only thinking before its
  tool call.
- Auto-read (`all`) reads each of Claude's updates as soon as its text is
  written, rather than once the step's tool call has streamed in, which for a
  long command or file came a minute late and never for a step cut short.

- Voices from several engines: Kokoro, the macOS voices, the Windows voices
  (from WSL) and eSpeak NG. A voice is written `engine:name`, and `auto` picks
  the best one installed for each language.
- Kokoro can be installed by the mod itself (`bin/setup.py kokoro`, or ask
  Claude with `/read-along setup`): kokoro-onnx on the CPU, about 1 GB, into
  the mod's own data folder. An existing Kokoro can be used instead.
- `/read-along doctor` says what works on the machine and what to install;
  `/read-along voices` lists the installed voices; `/read-along restart`.
- Plays through ffplay or SoX, so it runs on macOS and Linux as well as WSL.
- One `voices` setting per language group replaces the six English, Japanese
  and Hebrew voice settings; `player` replaces `controls` and `bottom`;
  `highlight` replaces the two highlight colours; the `python` setting is gone.
- New defaults that suit any terminal: reverse-video highlight, plain-text
  icons, speed 1.25.
- Lowering other apps while reading only shows where it works (WSL).
