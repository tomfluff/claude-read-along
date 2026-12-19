# read-along: working on this plugin

A Claude Code mod (hooks module) plus a local speech service. README.md is
the user's guide; this file is for whoever changes the code. The repository
root is the marketplace (`.claude-plugin/marketplace.json`); the plugin itself
is `plugin/`, so the README's media and these notes aren't installed.

## Layout (in `plugin/`)

- `hooks/register.tsx`: the Claude Code side (drawing, commands, settings).
  `types/index.d.ts` declares its `$.state` values.
- `service/speakd.py`: the speech service (one per user, Unix socket, HTTP).
  Standard library only, so it runs before anything is installed.
- `service/engines.py`: the voice engines and the platform. Standard library
  only; Kokoro's packages are imported lazily.
- `service/pocket_worker.py`: Pocket TTS (a voice of one's own), run in its own
  Python with PyTorch; engines.py talks to it in JSON lines.
- `service/setup.py`: installs Kokoro (kokoro-onnx by default) into the data
  folder, or registers an existing Python.
- `service/duck.ps1`: lowers other Windows apps' volume (WSL only).
- `skills/setup/SKILL.md`: what Claude follows to set a machine up.

## Checks after a change

```bash
claude plugin validate --strict .           # from the root: marketplace and plugin
claude plugin validate --strict plugin      # the plugin alone: adds the directory's checks (icon, hosts)
claude plugin test plugin                   # the mod's tests (plugin/tests/*.test.tsx)
python3 -m unittest discover -s plugin/tests   # the service's tests
python3 -I plugin/service/speakd.py --doctor    # on this machine
```

Type-check with `tsc -p plugin`: `plugin/tsconfig.json` extends the one the
engine writes to `plugin/.claude-plugin/types/` when it loads the mod (git
ignores that folder). Before the engine has loaded it, use the tsconfig from
the header of the engine's types file (the plugin-authoring skill names it),
including `hooks`, `types` and `tests`.

The service replaces itself when `speakd.py` or `engines.py` change, or the
plugin's folder does (it compares their mtimes and its folder), so
`/reload-plugins` plus the next read is enough. The folder is `service/`, not
`bin/`: a plugin's `bin/` is put on the PATH, and claude.ai refuses plugins
that have one.

## Things learned the hard way

- eSpeak NG ignores a data path longer than 160 characters, and Kokoro's
  packages load eSpeak's data from inside their Python environment, so that
  environment's path must stay short (the data folder, not a deep temp dir).
- misaki's `en` extra pulls in spacy-curated-transformers and with it PyTorch
  (several GB); setup installs misaki without extras plus spacy and the
  spaCy English model directly.
- misaki's Japanese rules look for `unidic`, which needs a 500 MB download;
  engines.py aliases the bundled `unidic_lite` in its place.
- WSLg's PulseAudio crackles below a 300 ms buffer.
- In the hooks module: a `$.clock.every` must start in `session.start`; a mod's
  own `$.command.run` never reaches its own `command.run` hook; leave a child
  out with `cond ? [<X/>] : []`, never `cond && <X/>`; write `$.state` only
  when the value changed (each write redraws its readers).
- The band above the prompt is a row per mod (since 2.1.339): a mod's
  `AbovePrompt` hook answers its own row, and another mod takes it away only
  by naming that plugin or `"*"` in its matcher, or through `AbovePromptList`.
  read-along checks whether its row is drawn. A `ui.key` hook likewise hears
  only its own plugin's keys and the prompt's unless its matcher says
  `plugin: '*'`, and no key reaches a mod under Claude Code's own questions,
  menus and dialogs.
- A button's handler never writes a figure it read while drawing (`s.speed +
  step`): it passes the step and `update` works it out when the press lands.
  `update` retries on a miss, so a `state.set` hook in a test sees the missed
  attempt too; assert on the last write.
- A drawing with an empty colour (`backgroundColor: ''`) is refused whole;
  any other string is admitted. `in` finds `constructor` on every object:
  use `hasOwn` for a key that comes from a setting or the transcript.
- The manifest's `engines["claude-code"]` range keeps this version from an
  older Claude Code, which then takes the newest version that fits among the
  tags named `read-along--v<version>` (up to five back).
- In `claude plugin test`, the test's bottom hooks answer `process.run`,
  `http.fetch`, `ui.toast`, `model.complete` and `command.register` as `{ value: ... }`
  (`session.start` as `{ cwd }`); use `mock.env` and `mock.clock` for those.
  The test's `$.command.run` doesn't reach the mod's own command; press a
  pane button instead. The mod's environment has no `AbortSignal.timeout`;
  `$.model.complete` takes `timeoutMs`.
- Over Remote Control, the Claude phone and desktop apps draw no mods
  (2.1.296): no buttons, toasts or status line. Typed commands work (#6).
- The line being read is drawn by the mod to match Claude Code's Markdown,
  read off its drawing in 2.1.339: inline code in the theme's `permission`,
  links bright blue (SGR 94), an h1 bold, italic and underlined, other
  headings bold, a quote `▎` dim with italic text, a table's header centred
  and regular. Markdown's `dimColor` dims everything but tables, so a dimmed
  table is drawn by the mod.
- To see the real drawing, resume a hand-written transcript in tmux with
  `--plugin-dir plugin`, a separate `USER` (its own service) and volume 0,
  and `tmux capture-pane -e`. Claude Code draws 256 colours when `TMUX` is
  set; run it with `env -u TMUX TERM=xterm-256color COLORTERM=truecolor`
  to see gradients as they are.
- The word being heard: an engine's `stream` may yield, last, a list of
  marks `(seconds, start, end)`; speakd.py keeps them per sentence and falls
  back to `guess_words` (silence at the ends, pauses matched to punctuation,
  words by length). Windows marks come from `SpeakProgress` through a small
  compiled class, since a script block can't run on the event's thread; an
  old Desktop voice (David) reports times past the end of its speech, which
  is why marks are checked against the speech's length. The mod keeps the
  word in its own `$.state` value, read only by the row being read, and
  asks for it on a second clock (140 ms) that runs only while a read plays.
- The hint line under the prompt takes no buttons beside it: `PromptHint`'s
  own line fills its row, so a tree around `next(e)` lands on a second row,
  a Box with a `width` around it is refused, and an absolute Box is not
  drawn. `SessionMode`, the footer's labels at the right end of that line,
  takes a tree with buttons; its `viewport.columns` is the conversation's
  column, not the terminal's width.
- A mod can't ask what a theme colour's value is. The word's block is worked
  out in OKLab from a table of the dark and light themes' colours, read off
  the drawing in 2.1.353 (`THEME` in register.tsx), and the theme's name
  from `$.config.list()`. Re-read them with a mod that draws each name as a
  background, captured with `tmux capture-pane -e` in true colour.
- The settings pane's buttons take a click: in tmux, send an SGR mouse press
  and release (`\e[<0;COL;ROWM` then `…m`) to press one in a test session.
- Inside tmux Claude Code draws 256 colours unless
  `CLAUDE_CODE_TMUX_TRUECOLOR=1` is set (found in 2.1.352), so a gradient is
  a few blocks there. A terminal with no bold weight installed for its font
  shows a faint bold of its own making (WezTerm: "Will synthesize bold").
- A pane's settings written with `$.config.set` don't show in a session
  started with `--settings FILE` naming the same option: that file wins.
- GitHub READMEs play no video or audio from repository files: relative links,
  `<video>` tags, blob or raw URLs and an MP3 renamed to `.mp4` all failed
  (2026-10-11). The README uses a GIF; the web page plays the real files.

## Release 0.9.0 (public preview)

- [x] A short recording of a reply being read with the highlight (`docs/videos/`).
- [x] README, changelog and the web page say only WSL has been tried by hand.
- [x] Make the repository public; tag `v0.9.0` and publish a GitHub release (2026-10-11).
- [x] GitHub Pages from `main`, folder `/docs` (`docs/.nojekyll` keeps it
      as-is). It appears at https://sechayk.com/claude-read-along/ (the user
      site's custom domain); set it as the repository's website and link it
      from the README's top and its "Hear it" section.
- [x] Videos: the web page plays the recordings and samples with their voice;
      the README shows `docs/videos/mouse-example.gif` (made from the
      hover-buttons recording, 1200 px, 8 fps, 48 colours) instead of
      uploaded videos. The originals are in `.drafts/videos/`.

## Next release

- [x] Version 0.10.0 in plugin.json and the changelog (2026-12-19); put the
      release date in the changelog's heading when it lands on `main`.
- [x] Tag the released 0.9.2 commit `read-along--v0.9.2` (local, 2026-12-19;
      push it with the release), so Claude Code older than 2.1.339 keeps 0.9.2.
- [ ] Tag the release commit on `main` `read-along--v0.10.0` (and `v0.10.0`),
      and push `read-along--v0.9.2` with the merge (Yotam's call, 2026-12-19).
- [x] `docs/index.html`: the minimum version, the hotkeys, the highlight
      looks, the permission notice (2026-12-19).
- [x] An icon: `plugin/.claude-plugin/icon.png`, 1024 px, drawn by
      `tools/make_icon.py` (2026-12-19).

## Before 1.0.0

- [ ] Test on macOS (issue #1) and on Linux desktops (issue #2).
- [ ] Native Windows (#5), which would bring the buttons to the desktop app.
- [ ] Lowering other apps beyond WSL: Linux through pactl (#3), macOS partial
      at best (#4). Not needed for 1.0.
- [ ] Version 1.0.0 in plugin.json and the changelog; tag it.
