# Read-along for Claude Code

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/banner-dark.png">
  <img src="docs/banner-light.png" width="100%" alt="Read-along, a mod for Claude Code: Claude's replies, read aloud, with the sentence you're hearing highlighted. A terminal shows a reply with one sentence highlighted and a player bar under it, while a small orange robot with headphones lies on the terminal saying hello in Korean, Japanese, Spanish and English.">
</picture>

[![Tests: passing or failing, on Linux and macOS](https://github.com/tomfluff/claude-read-along/actions/workflows/tests.yml/badge.svg)](https://github.com/tomfluff/claude-read-along/actions/workflows/tests.yml)
![Needs Claude Code 2.1.339 or later](https://img.shields.io/badge/Claude_Code-2.1.339%2B-D97757)
![Runs on WSL, Linux and macOS](https://img.shields.io/badge/runs_on-WSL_%C2%B7_Linux_%C2%B7_macOS-4C7A9E)
![Voices run locally; nothing is sent anywhere](https://img.shields.io/badge/voices-local_%26_private-2E7D32)
[![Licence: MIT](https://img.shields.io/badge/licence-MIT-blue)](LICENSE)

A mod for Claude Code: listen to Claude's replies while the sentence being
read is highlighted in the terminal, so you can follow along with your eyes
and ears together. **[Try the demo on its web page](https://sechayk.com/claude-read-along/).**

![Read-along in Claude Code: hovering a reply shows its play, restart, speed and voice buttons; pressing play reads it aloud, each sentence highlighted as it's heard, with the player above the prompt showing the progress.](docs/videos/mouse-example.gif)

<sub>No sound in a GIF; [the web page](https://sechayk.com/claude-read-along/#see-it) has the recordings with the voice.</sub>

Read-along is for anyone who would rather hear long replies than read them:
people with dyslexia, low vision, ADHD or eye strain, people reading in a
second language, and anyone who wants to look away from the screen while
Claude explains something. It is not a screen reader and doesn't replace one.

- **Play any message.** Hover a message for its play, speed and voice
  buttons.
- **Follow the highlight.** The sentence being spoken is highlighted in the
  message, in a style and colour you pick (a background, an underline, bold,
  or reverse video), and so is the word being heard if you like, with a bar
  or frame beside the line and the rest dimmed.
- **A player above the prompt.** Pause, stop, skip back or forward, and
  change speed and voice.
- **Auto-read.** Have each reply read when it arrives, or every update Claude
  writes between tool calls too.
- **Several languages in one reply.** Japanese, Chinese, Korean, Hebrew,
  Arabic, Cyrillic, Hindi, Greek and Thai sentences each get their own voice.
- **Local and private.** Speech is made on your machine. Nothing you read is
  sent anywhere, unless you turn on the optional
  [numbers as words](#numbers-and-symbols-as-words) setting.
- **Fast without chipmunk voices.** Speeds up to 4× keep the voice's pitch.

## Hear it

Kokoro and Pocket TTS voices, made with read-along's own setup on a laptop CPU. Each link
opens a short MP3; [the web page](https://sechayk.com/claude-read-along/#hear-it)
plays them in place, with their text.

| Voice | Language | Sample |
|---|---|---|
| `kokoro:af_heart` | English (US) | [listen](docs/samples/en-us-heart.mp3) · [at 2× speed](docs/samples/en-us-heart-2x.mp3) |
| `kokoro:am_fenrir` | English (US) | [listen](docs/samples/en-us-fenrir.mp3) |
| `kokoro:bf_emma` | English (UK) | [listen](docs/samples/en-uk-emma.mp3) |
| `kokoro:jf_alpha` | Japanese | [listen](docs/samples/ja-alpha.mp3) |
| `kokoro:ef_dora` | Spanish | [listen](docs/samples/es-dora.mp3) |
| `kokoro:ff_siwis` | French | [listen](docs/samples/fr-siwis.mp3) |
| `pocket:alba` | English (Pocket TTS) | [listen](docs/samples/en-pocket-alba.mp3) |
| `pocket:marius` | English (Pocket TTS) | [listen](docs/samples/en-pocket-marius.mp3) |
| `pocket:juergen` | German (Pocket TTS) | [listen](docs/samples/de-pocket-juergen.mp3) |

## What you need

- **Claude Code 2.1.339 or later, in the terminal.** Read-along is a mod, a
  plugin that draws in Claude Code's interface. Mods are on by default
  there. They also draw in the JetBrains plugin and the desktop app's
  Code tab, but not in the desktop app's WSL sessions.
- **WSL, Linux or macOS.** Native Windows isn't supported yet; use it through
  WSL ([#5](https://github.com/tomfluff/claude-read-along/issues/5)). So far
  read-along has been used day to day on WSL only. On Linux and macOS its tests,
  the doctor and a spoken sentence pass in CI, but nobody has tried it there by
  hand yet: reports are welcome in
  [#2](https://github.com/tomfluff/claude-read-along/issues/2) (Linux) and
  [#1](https://github.com/tomfluff/claude-read-along/issues/1) (macOS).
- **Python 3.9 or newer** as `python3`. The speech service needs only the
  standard library.
- **An audio player:** `ffplay` (comes with ffmpeg) or SoX's `play`.
- **At least one voice engine:**

| Engine | Where | Quality | Setup |
|---|---|---|---|
| **Kokoro** | everywhere | natural, neural | `/read-along setup` (about 1 GB, CPU is fine) |
| macOS voices | macOS | good (Enhanced and Premium voices are better) | built in |
| Windows voices | WSL | good with the newer "natural" voices | built in |
| eSpeak NG | Linux, WSL | robotic, but about 100 languages | `sudo apt install espeak-ng` |
| Pocket TTS (optional) | everywhere | natural, neural; 27 voices, and your own | `/read-along setup` (about 1.3 GB, CPU is fine) |

Other languages use the system voices or eSpeak NG
([its languages](https://github.com/espeak-ng/espeak-ng/blob/master/docs/languages.md)).

### Kokoro

[Kokoro](https://huggingface.co/hexgrad/Kokoro-82M), by hexgrad, is the
default: an 82-million-parameter model that speaks English (US and UK),
Japanese, Chinese, Spanish, French, Hindi, Italian and Portuguese
([its voices](https://huggingface.co/hexgrad/Kokoro-82M/blob/main/VOICES.md)).
Setup installs [kokoro-onnx](https://github.com/thewh1teagle/kokoro-onnx),
which runs on the CPU at about 3 times real time, and `auto` picks Kokoro
whenever it has a voice for the language.

### Pocket TTS

[Pocket TTS](https://github.com/kyutai-labs/pocket-tts), by Kyutai, is
optional. It adds 27 voices (`pocket:alba`, `pocket:marius`, …) and can
speak in a voice of your own, cloned from a short recording. It reads the
main language when it has a model for it (English, French, German, Italian,
Portuguese, Spanish or Dutch), and English otherwise, at about 3 times real
time on 4 CPU threads. `auto` never picks it, so you choose its voices
yourself, in the settings or with `/read-along voice pocket:alba`.

Install it with `/read-along setup` (Claude asks whether you want it), or
yourself with `python3 <plugin folder>/service/setup.py pocket`. It goes into a
Python of its own in the data folder, with PyTorch for the CPU: about 1.3 GB
with its English model.
Its model and built-in voices download from Hugging Face the first time each
is used. Already have Pocket TTS? Point read-along at its Python instead:
`setup.py pocket --python /path/to/python`.

**A voice of your own.** Put a recording in the voices folder
(`~/.local/share/claude-read-along/voices`; on macOS, under
`~/Library/Application Support/claude-read-along`), one file per voice, and
run `/read-along restart`: `me.wav` becomes the voice `pocket:me`, listed
under "Your voices" in the settings. About 10 to 30 seconds of clear speech
works well. A `.safetensors` voice state made by `pocket-tts export-voice`
works too, and loads at once. Use `setup.py pocket --voices FOLDER` to keep
your voices somewhere else.

Cloning a voice from a recording uses Kyutai's gated model:

1. Make a free account at [Hugging Face](https://huggingface.co).
2. Accept Kyutai's terms on [kyutai/pocket-tts](https://huggingface.co/kyutai/pocket-tts).
3. Sign in on your machine: `hf auth login` (or set `HF_TOKEN`).

Without that, Pocket TTS loads a model that can't clone: the built-in voices
and saved voice states still work, and setup says what's missing.

Clone only your own voice, or a voice whose owner has agreed. Kyutai's terms
forbid cloning or impersonating anyone without their explicit consent, and
passing generated speech off as a real recording
([Prohibited use](https://github.com/kyutai-labs/pocket-tts#prohibited-use)).
Your recordings are read only on your machine and never uploaded.

`setup.py pocket-off` stops read-along using Pocket TTS; delete the data
folder's `pocket` folder to free the space.

## Install

At the Claude Code prompt:

```
/plugin install read-along --marketplace tomfluff/claude-read-along
```

Answer `y` to add the marketplace, then pick the user scope.

Next, check what your machine has:

```
/read-along doctor
```

To get the voices, run `/read-along setup`. It puts a request in the
prompt box; press Enter and Claude walks you through it with the mod's
setup skill: Kokoro, and Pocket TTS if you want it too, asking before it
installs anything. To do it yourself instead, run
`python3 <plugin folder>/service/setup.py kokoro` (add `--japanese` for
Japanese), and optionally `python3 <plugin folder>/service/setup.py pocket`.
Both go into their own folder,
`~/.local/share/claude-read-along` (on macOS,
`~/Library/Application Support/claude-read-along`), and nowhere else.

To see what the mod hooks and calls before you install it, clone the
repository and run `claude plugin validate .` in it.

## Using it

- **Hover a message** for its buttons: play or pause, restart, slower,
  faster, and the voice (click to step to the next voice).
- **The player** sits above the prompt. While idle it shows the voice and
  speed, plus buttons to read the last reply and open the settings. While
  reading it shows progress, pause, stop, back, forward and speed. Its buttons
  have hotkeys: `p` pause, `s` stop, `b` back, `n` next, `r` read the last
  reply, `o` settings. While something is read, `ctrl+x p` pauses and
  resumes and `ctrl+x s` stops, from the prompt, a pane or the band (not
  while a question, menu or dialog of Claude Code's own is open).
- **`/read-along`** opens the settings, in four tabs: Voice (a voice per
  language, speed, volume), Auto-read, Look (the highlight) and Player
  (where the player shows). `?` shows a line of help under each setting.
  Voice and Auto-read changes last for the conversation (a resume or a
  compaction keeps them); **save as defaults** keeps them for new ones.
  Look and Player changes, and `/read-along highlight`, are saved as your
  defaults at once.

| Command | |
|---|---|
| `/read-along read` | read the last reply |
| `/read-along stop`, `pause` | stop, or pause and resume |
| `/read-along speed 1.5` | set the speed (0.5 to 4) |
| `/read-along voice kokoro:af_heart` | set the main voice; `voice ja kokoro:jf_alpha` for Japanese |
| `/read-along voices` | list the installed voices |
| `/read-along auto replies all` | auto-read: `off`, `final` (each turn's last reply) or `all` |
| `/read-along auto mine on` | also read your own messages |
| `/read-along auto thinking on` | with auto-read `all`, also read Claude's thinking where it's shown as updates |
| `/read-along highlight underline marker` | how the sentence being read is marked: a style (`background`, `underline`, `bold`, `reverse`, `none`), a colour (a name such as `marker`, or your own: `#7d1010`, `#7d1010/#ffffff`), or both |
| `/read-along words on` | say numbers and symbols as words (optional; asks Claude Haiku, see below) |
| `/read-along save` | keep this session's choices as the defaults |
| `/read-along reset` | put this session's choices back to your saved defaults (asks first; also "reset…" in the settings) |
| `/read-along reset defaults` | put the saved settings back to the plugin's own (says what changes, then asks) |
| `/read-along doctor` | what works on this machine and what to install |
| `/read-along setup` | ask Claude to set up the Kokoro voices |
| `/read-along restart` | restart the speech service |

## Settings

All in `/config` under read-along.

| Setting | Default | |
|---|---|---|
| Voices | `auto` | A voice per language; see below. |
| Speed | 1.25 | 0.5 to 4. |
| Volume | 100 | Percent, 0 to 200. |
| Auto-read Claude's replies | off | `off`, `final`, `all`. |
| Auto-read my messages | off | |
| Read thinking updates | off | With auto-read `all`, also read Claude's thinking. Turn it on where your Claude Code shows thinking as updates in the transcript; Claude Code doesn't tell read-along whether it's shown. |
| Say numbers and symbols as words | off | Optional: asks Claude Haiku how to say a message's numbers and symbols before reading it. See [below](#numbers-and-symbols-as-words). |
| Say when Claude needs you | off | When a permission prompt or a question opens, says which session asks and for what: "read-along updates needs your permission to run a command: Delete the build output", "read-along updates has a question for you". It cuts into anything being read, which then goes on from its sentence (a paused read stays paused); notices from several sessions are said one after another. The session is named as in `claude agents` (your /rename, else Claude Code's own name for it, else the project's folder). Leave it off if another mod already alerts you. |
| Permission notice: say which session | on | With the notice on, names the session. Off, the notice says "Claude". |
| Permission notice: chime first | on | With the notice on, a short two-note chime plays before its words. |
| Permission notice: say what it asks | on | With the notice on, says what the prompt asks for: a command's description, a file's name, a web site. Off, only that Claude is waiting. |
| Read code blocks | off | Off says "code block" instead. |
| Highlight style | `reverse` | How the sentence being read is marked: `background` (on the highlight colour), `underline` or `bold` (the text in that colour), `reverse` (swaps text and background colours, which works on any theme and takes no colour), or `none`. The settings pane shows each on a sample. |
| Highlight colour | `accent` | The colour the style uses. `accent`, `soft`, `orange`, `green`, `red` and `plain` are your theme's colours; `marker` is a yellow highlighter; `sunset`, `ocean` and `aurora` are gradients. Or a colour of your own, typed in the settings pane or with `/read-along highlight`: `#7d1010`, `#7d1010/#ffffff` (the text's colour too), `#ff5f6d>#ffc371` (a gradient). The pane keeps your own colour on offer after you pick another. |
| Mark the word being heard | off | `underline` or `bold` on top of the sentence's look, or `block`, the word on a shade of the sentence's colour. See [the word being heard](#the-word-being-heard). |
| Shade of the word's block | `auto` | `auto` works the block's shade out; `lighter` or `darker` sets which way it steps from the sentence's colour, if `auto` looks wrong on your terminal or theme. |
| Mark the line being read | none | `bar`: a bar in the margin beside the line; `box`: a frame around it (in a table, the rules around the row). The frame adds a row above and below the line while it's read. |
| Dim the rest of the message | off | The rest of the message is dim while a sentence is read, so the sentence stands out. |
| Message buttons | hover | `hover` (over the message's top-right corner while the pointer is on it), `glyph` (only while the pointer is on the icon at the message's right; no flashing while scrolling), `always` (they stay at that corner of every message, with the read's time on the one being read; in a narrow column they give up the time, then the speed, then the voice), `off`. A `player` setting from before that names `message` keeps them `always`, `off` included, until you pick one in the Player tab. |
| Player | band | Where the player shows, each place on or off on its own in the settings' Player tab: above the prompt (`band`) and under the prompt (`hint`). Above the prompt is a row that is always there: the voice, the speed, play last reply and the settings, then the read's progress and controls; where the column is short it gives up the auto-read note and then the speed. Under the prompt is a short form of it at the right end of the hint line, with glyphs for words; on a terminal too narrow for both it moves to a line of its own. In /config: `band`, `hint`, `band+hint` or `none`. |
| Icons | text | `nerd` for Nerd Font media icons. |
| Lower other apps while reading | off | WSL only for now: turns music and browsers down while speaking. |

### Voices

A voice is written `engine:name`:

- `kokoro:af_heart`, `kokoro:jf_alpha`: Kokoro (the first letter is the
  language, the second the gender)
- `mac:Samantha`, `mac:Ava (Premium)`: macOS
- `win:Microsoft Aria`: Windows, from WSL
- `espeak:en-us`, `espeak:he`: eSpeak NG
- `pocket:alba`, `pocket:me`: Pocket TTS, its own voices and yours
  ([Pocket TTS](#pocket-tts))
- `auto`: the best voice installed for the language

The Voices setting gives each language group a list. Latin-script text is
read by `main`, and every other script by its own group (`ja`, `zh`, `ko`,
`he`, `ar`, `ru`, `hi`, `el`, `th`). The first voice in a list is the one
used; the voice button steps through the main list:

```
main=kokoro:af_heart, kokoro:bf_emma, mac:Samantha; ja=kokoro:jf_alpha; he=mac:Carmit
```

If your Latin-script text isn't English, tell `auto` which language it is:
`python3 <plugin folder>/service/setup.py language es`.

### The word being heard

With "mark the word being heard" on, the word moves through the sentence as
it is spoken. The Windows voices and Kokoro on PyTorch say when each word
starts, and read-along uses that. For the other voices (Kokoro's default
ONNX build, eSpeak NG, macOS, Pocket TTS) the service works the times out
from the sound: where the speech starts and ends, the pauses at commas, and
each word's length. Measured against word-by-word alignment of 24 sentences,
that guess was on the right word or the one beside it 92% of the time, so
expect the mark to run a word early or late now and then with those voices.

A `block` is worked out from the colours in use, to be seen without pulling
the eye off the line. In a sentence on a background it is that colour a step
lighter or darker, whichever keeps the text easy to read (a dark red turns a
clearer red, a marker's yellow turns amber); the text keeps its colour. With
the other styles it is the highlight colour laid thinly over the terminal's
background. For a colour named after your theme, read-along works from the
colours Claude Code's dark and light themes draw, and it assumes a usual
terminal background, since neither can be asked for. Where that guess looks
wrong (an unusual background), set the block's shade to `lighter` or
`darker` yourself, in the Look tab or in /config. With Claude Code's `auto`
theme or an ANSI one, whose colours can't be known, the block is the
highlight colour as it is (on a background, the word underlined and bold),
and the shade has nothing to set.

Japanese, Chinese, Thai and other scripts written without spaces have no
spaces to tell the words by: there the mark moves only with a voice that
reports its words (the Windows voices), and with the others the sentence
keeps its own look.

Bold needs a bold font: a terminal whose font has no bold weight installed
draws a faint bold of its own making. Gradients run smoothly where the
terminal draws true colour. Inside tmux Claude Code draws 256 colours unless
`CLAUDE_CODE_TMUX_TRUECOLOR=1` is set in its environment, and a gradient
shows as a few blocks.

### Numbers and symbols as words

Voices read some written forms badly: `v0.9.1`, `2.5x`, `~/.claude`, `->`,
`API`. With **Say numbers and symbols as words** on (in the settings, or
`/read-along words on`), read-along first asks Claude Haiku how a person
would say each such span in a message, and the voice says that. The message
on screen stays as written, and the highlight still follows it.

It's optional and off by default, because it changes what leaves your
machine:

- Each message read is sent once to Claude Haiku, through your own Claude
  Code session. That text came from Claude in the first place, but with this
  on, "nothing you read is sent anywhere" no longer holds.
- It uses a little of your Claude usage, and reading starts a second or two
  later. A message with no digits, symbols or abbreviations isn't sent.
- If Haiku fails or takes over 10 seconds, the message is read as written.

It uses the `haiku` alias, so it follows the newest Haiku model.

## Privacy

The mod runs a small speech service on your machine. It is reached over a
Unix socket that only your user can open, and it sends nothing over the
network. The network is used only to get the voices: by setup, where Python
packages come from PyPI and Kokoro's model from the
[kokoro-onnx releases](https://github.com/thewh1teagle/kokoro-onnx/releases),
checked against a pinned SHA-256; and, if you install Pocket TTS, by Pocket
TTS fetching its model and built-in voices from Hugging Face the first time
each is used. What you read is never sent anywhere, and neither are your
voice recordings, with one optional exception: with
[numbers as words](#numbers-and-symbols-as-words) on, each message read goes
once to Claude Haiku through your Claude Code session.

## Troubleshooting

- **Silent?** Run `/read-along doctor`, then look at the service's log:
  `/tmp/read-along-<your uid>.log`.
- **Changed something (installed a voice, ran setup)?** Run
  `/read-along restart`.
- **Crackling on WSL?** The service already uses a 300 ms audio buffer there,
  which WSLg needs. Check that nothing else is holding the audio device.
- **No player above the prompt?** The band above the prompt has a row for
  each mod, but a mod can draw over every mod's row. Read-along notices this,
  says so once, and shows the player on the line under the prompt meanwhile;
  `/read-along doctor` reports it too. To get the band back, turn that mod
  off, or move `"read-along@claude-read-along": true` above it in
  `enabledPlugins` in `~/.claude/settings.json` and run `/reload-plugins`, or
  set `player` to `hint` to keep it under the prompt.
- **No buttons in the phone or desktop app (Remote Control)?** Neither shows
  read-along's buttons when it follows a terminal session over Remote Control
  ([#6](https://github.com/tomfluff/claude-read-along/issues/6)); the desktop
  app draws no mods there at all as of Claude Code 2.1.296. Typed commands such
  as `/read-along read`, `pause`, `stop` and `speed 2` still work from both, and
  the voice always plays on the computer running the session.
  `/read-along doctor` in the terminal lists, under "Surfaces", each app
  following the session and what it has asked read-along to draw.
- **The first read is slow.** Kokoro loads its model on the first read of a
  session (a few seconds), then keeps it until the service has been idle for
  30 minutes.

## How it works

```mermaid
flowchart LR
    reply["Claude's reply"] --> mod["read-along<br/>(in Claude Code)"]
    mod -- "text" --> service["speech service<br/>(on your machine)"]
    service -- "a sentence" --> engine["voice<br/>Kokoro · macOS · Windows · eSpeak · Pocket TTS"]
    engine -- "audio" --> player["ffplay or SoX"] --> speakers(["your speakers"])
    service -. "the sentence being heard" .-> mod
```

`plugin/hooks/register.tsx` is the Claude Code side: the buttons, the highlight, the
player and the commands. `plugin/service/speakd.py` is the speech service, shared by
every Claude Code session so only one voice talks at a time. It splits a
message into sentences, makes each one with the engines in `plugin/service/engines.py`,
and plays them through ffplay or SoX, sped up without changing pitch.
`plugin/service/setup.py` installs Kokoro.

## Credits and licence

MIT licence; see [LICENSE](LICENSE). Read-along uses, without bundling:
[Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M) and
[misaki](https://github.com/hexgrad/misaki) (Apache-2.0),
[kokoro-onnx](https://github.com/thewh1teagle/kokoro-onnx) (MIT),
[eSpeak NG](https://github.com/espeak-ng/espeak-ng) (GPL-3.0, run as a
separate program), optionally [Pocket TTS](https://github.com/kyutai-labs/pocket-tts)
by Kyutai (code MIT, model weights CC BY 4.0, run in its own Python; its
built-in voices come from [kyutai/tts-voices](https://huggingface.co/kyutai/tts-voices),
each under its own licence, some non-commercial), and FFmpeg or SoX for
playback.
