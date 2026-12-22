import { atom, read, update } from 'claude-code'
import type { Elements, EngineInterface, Register, RenderElement, RenderInput, RenderSurface } from 'claude-code'

import type { ReadAlongCursor, ReadAlongInfo, ReadAlongSettings, ReadAlongStatus, ReadAlongVoice, ReadAlongWord } from '../types'

// Read-along: buttons on every message, a player while reading, auto-read,
// and the sentence being read highlighted in its message.
// The speech itself is service/speakd.py, one local service per user that every
// session shares (so only one voice talks at a time), reached over HTTP on a
// Unix socket. A voice is `<engine>:<name>` (kokoro:af_heart, win:Microsoft
// Aria, mac:Samantha, espeak:en-us, pocket:me) or `auto`, the best one installed.

const now = atom({ plugin: 'read-along', key: 'now' } as const, null)
const current = atom({ plugin: 'read-along', key: 'prefs' } as const, null)
const cursor = atom({ plugin: 'read-along', key: 'cursor' } as const, null)
const machine = atom({ plugin: 'read-along', key: 'info' } as const, null)
const browsing = atom({ plugin: 'read-along', key: 'browsing' } as const, null)
const installed = atom({ plugin: 'read-along', key: 'voices' } as const, null)
const bandCheck = atom({ plugin: 'read-along', key: 'bandCheck' } as const, 0)
const confirmReset = atom({ plugin: 'read-along', key: 'confirmReset' } as const, false)
const heardWord = atom({ plugin: 'read-along', key: 'word' } as const, null)
const ownColour = atom({ plugin: 'read-along', key: 'ownColour' } as const, null)
const paneTab = atom({ plugin: 'read-along', key: 'paneTab' } as const, 'voice')
const paneHelp = atom({ plugin: 'read-along', key: 'paneHelp' } as const, false)

const PANE = 'read-along'
const SPEED_STEP = 0.25
const VOLUME_STEP = 10
/**
 * The player's status icon, by state. `nerd` uses Nerd Font icons (speaker,
 * pause, hourglass); `text` uses plain symbols, which every terminal has.
 */
const ICONS = {
  nerd: { idle: '\u{F057E}', playing: '\u{F057E}', paused: '\u{F03E4}', loading: '\u{F051F}' },
  text: { idle: '♫', playing: '♫', paused: '‖', loading: '…' },
} as const
const icons = () => (str('icons', 'text') === 'nerd' ? 'nerd' : 'text')
const icon = (state: 'idle' | 'playing' | 'paused' | 'loading') => ICONS[icons()][state]
/** Button glyphs, Nerd Font media controls or their plain-text stand-ins. */
const BUTTONS = {
  nerd: { play: '\u{F040A}', pause: '\u{F03E4}', stop: '\u{F04DB}', back: '\u{F04AE}', forward: '\u{F04AD}', slower: '\u{F0374}', faster: '\u{F0415}', restart: '\u{F0450}' },
  text: { play: '▶', pause: '‖', stop: '■', back: '«', forward: '»', slower: '−', faster: '+', restart: '⟲' },
} as const
const btn = (name: keyof (typeof BUTTONS)['text']) => BUTTONS[icons()][name]
const stateOf = (status: ReadAlongStatus) => (status.state === 'paused' ? 'paused' : status.state === 'loading' ? 'loading' : 'playing')
const DUCK_LEVELS = ['off', '50%', '30%', '15%']
/** Other apps' volume while reading, as a fraction of their own: `30%` → 0.3, `off` → 1. */
const duckLevel = (duckOthers: string) => (duckOthers === 'off' ? 1 : Math.max(0, Math.min(1, parseFloat(duckOthers) / 100 || 1)))

type $ = EngineInterface
type Options = Readonly<Record<string, string | number | boolean | readonly string[]>>
type MessageEvent = RenderInput<'AssistantMessage' | 'UserMessage'>

/**
 * Voice groups: Latin-script text goes to `main`, every other script to its
 * own group, so a Japanese sentence in an English reply gets a Japanese voice.
 */
const GROUPS: Record<string, string> = {
  main: 'Main',
  ja: 'Japanese',
  zh: 'Chinese',
  ko: 'Korean',
  he: 'Hebrew',
  ar: 'Arabic',
  ru: 'Cyrillic',
  hi: 'Hindi',
  el: 'Greek',
  th: 'Thai',
}

let opt: Options = {}
const str = (k: string, d: string) => (typeof opt[k] === 'string' ? (opt[k] as string) : d)
const num = (k: string, d: number) => (typeof opt[k] === 'number' ? (opt[k] as number) : d)
const bool = (k: string, d: boolean) => (typeof opt[k] === 'boolean' ? (opt[k] as boolean) : d)

/**
 * The `voices` setting: `main=kokoro:af_heart, win:Microsoft Aria; ja=auto`.
 * A list with no `group=` is the main one. Each group's first voice is the
 * one used; the voice button steps through the main list.
 */
export const parseVoices = (text: string): Record<string, string[]> => {
  const out: Record<string, string[]> = {}
  for (const part of text.split(';')) {
    const m = part.match(/^\s*([a-z]{2,4})\s*=(.*)$/)
    const group = m?.[1] ?? 'main'
    const voices = (m?.[2] ?? part)
      .split(',')
      .map(v => v.trim())
      .filter(Boolean)
    if (voices.length) out[group] = voices
  }
  if (!out.main) out.main = ['auto']
  return out
}

export const formatVoices = (lists: Record<string, string[]>) =>
  Object.entries(lists)
    .filter(([, voices]) => voices.length)
    .map(([group, voices]) => `${group}=${voices.join(', ')}`)
    .join('; ')

const favourites = () => parseVoices(str('voices', 'auto'))

const defaults = (): ReadAlongSettings => ({
  voices: Object.fromEntries(Object.entries(favourites()).map(([g, list]) => [g, list[0] ?? 'auto'])),
  speed: speedIn(num('speed', 1.25)), // in range whatever was typed in /config
  volume: volumeIn(num('volume', 100)),
  duckOthers: str('duckOthers', 'off'),
  autoReadReplies: str('autoReadReplies', 'off'),
  autoReadMine: bool('autoReadMine', false),
  readThinking: bool('readThinking', false),
  rewriteForSpeech: bool('rewriteForSpeech', false),
  sayWaiting: bool('sayWaiting', false),
  sayWaitingSession: bool('sayWaitingSession', true),
  sayWaitingWhat: bool('sayWaitingWhat', true),
  sayWaitingChime: bool('sayWaitingChime', true),
})
/**
 * The message buttons' form on a surface (the `buttons` setting): `hover`
 * and `glyph` show them over the message's corner; `always` keeps them
 * there. The phone has no pointer to hover with, so it shows them in a row
 * under the message. A `player` setting that names `message` (the row under the message,
 * a place of the player's until this became `always`) still means the row.
 */
const hadMessagePlace = () => /(^|[+,\s])message($|[+,\s])/i.test(str('player', 'band'))
const buttons = (surface: RenderSurface = 'terminal') => {
  const chosen = str('buttons', 'hover')
  if (hadMessagePlace()) return 'always'
  return surface === 'mobile' && (chosen === 'hover' || chosen === 'glyph') ? 'always' : chosen
}
/**
 * Where the player shows (the `player` setting): `band`, a row above the
 * prompt; `hint`, at the end of the line under it; both joined by `+`, or
 * `none`. `above` and `under` are read as `band` and `hint`.
 */
export const PLACES = ['band', 'hint'] as const
export type Place = (typeof PLACES)[number]
export const placesOf = (value: string): Place[] => {
  const named = value.toLowerCase().split(/[+,\s]+/).map(word => (word === 'above' ? 'band' : word === 'under' ? 'hint' : word))
  return PLACES.filter(place => named.includes(place))
}
const places = () => placesOf(str('player', 'band'))
const shows = (place: Place) => places().includes(place)

/**
 * What each surface has asked this mod to draw since it loaded, and the remote
 * clients that attached: \`/read-along doctor\` shows them, so a surface that
 * shows no buttons can be told apart from one that never asks.
 */
const drawn: Record<string, Record<string, number>> = {}
const attached = new Set<string>()
const saw = (e: { surface: RenderSurface; component: string }) => {
  const bySurface = (drawn[e.surface] ??= {})
  bySurface[e.component] = (bySurface[e.component] ?? 0) + 1
}

/**
 * Whether another mod hides the player band. The band is a row per mod (it
 * was one shared tree before Claude Code 2.1.339 or so), and a mod takes
 * read-along's row away with an \`AbovePrompt\` hook for every plugin
 * (\`plugin: '*'\`) that answers without passing it on. That keeps
 * read-along's hook from running at all, so read-along can't see it from
 * inside the hook. Instead, after the session starts and after each turn, the clock redraws
 * the band and the hint line (bumping \`bandCheck\`, which only those two
 * read: \`$.ui.invalidate\` would redraw every message's buttons too, the
 * transcript jitter again) and watches which of read-along's hooks run: the
 * hint line under the prompt without the band means the band is taken. The player then shows on
 * the hint line meanwhile, and a toast says so, once a session.
 */
const band = {
  /** undefined until checked; then whether the last check found the band taken. */
  isHidden: undefined as boolean | undefined,
  /** The clock tick to check at (0: none due) and the one the check began at. */
  dueTick: 0,
  startTick: 0,
  sawBand: false,
  sawHint: false,
  isToasted: false,
}
const checkBandSoon = () => {
  band.dueTick = ticks + 8 // about 3 s on, so the other mods have drawn
}
const hidesBand = () => shows('band') && band.isHidden === true

/** One step of the check, from the clock. */
async function checkBand($: $) {
  if (band.startTick === 0) {
    if (!band.dueTick || ticks < band.dueTick || !shows('band')) return
    band.dueTick = 0
    band.startTick = ticks
    band.sawBand = band.sawHint = false
    await update($, bandCheck, n => n + 1)
    return
  }
  if (ticks - band.startTick < 4) return // about 1.5 s for the redraw
  band.startTick = 0
  if (!band.sawHint) return // no prompt drawn in the terminal: nothing to tell
  const isHidden = !band.sawBand
  const isChanged = isHidden !== band.isHidden
  band.isHidden = isHidden
  if (isChanged) await update($, bandCheck, n => n + 1) // the hint line takes the player, or gives it back
  if (isHidden && !band.isToasted) {
    band.isToasted = true
    $.ui.toast(
      'Read-along: another mod draws over the player above the prompt, so it shows under the prompt for now. /read-along doctor says more.',
      { timeoutMs: 12000 },
    )
  }
}

/** What the session was waiting on when last told, of the waits sayWaiting says: '' for none. */
let wasWaiting = ''
/** The notice said for the prompt that is open, while it may still be waiting its turn to be heard. */
let waitingNotice: Promise<unknown> | undefined
/** A key per notice: the service is shared by every session, and withdrawing one must not take another's. */
const WAITING = `notice:waiting:${Math.random().toString(36).slice(2, 8)}`
let waitingCount = 0
let waitingKey = ''
/** The permission prompt last drawn, and whether a notice has named it or it was answered. */
let lastAsk: { id: string; tool: string; input: unknown; isUsed: boolean } | undefined
/**
 * The notice's wait for the prompt's drawing: `go` says it now (the
 * drawing came, or the wait ran out); `drop` never says it (answered first).
 */
let askWait: { go: () => void; drop: () => void } | undefined
/** How long a permission notice waits for the prompt to be drawn, to say what it asks. */
const ASK_WAIT = 400
/** The folder the session started in: its name when it has no other. */
let sessionFolder = ''

/**
 * The session's name, as `claude agents` and the resume list show it: the
 * one given with /rename, else the one Claude Code gave it, else the
 * project's folder. The service is shared by every session, so a notice
 * says whose it is. Claude Code writes the name into the transcript again
 * as it goes, so its last stretch holds it; a new session's own name is
 * near the start.
 */
export function nameIn(text: string): string {
  const found: Record<string, string> = {}
  for (const m of text.matchAll(/"type":"(custom-title|agent-name|ai-title)","(?:customTitle|agentName|aiTitle)":("(?:[^"\\]|\\.)*")/g)) {
    try {
      const name = JSON.parse(m[2] ?? '""') as unknown
      if (typeof name === 'string' && name.trim()) found[m[1] ?? ''] = name.trim()
    } catch {}
  }
  return found['custom-title'] ?? found['agent-name'] ?? found['ai-title'] ?? ''
}

async function sessionName($: $): Promise<string> {
  try {
    const path = (await $.session.info()).transcriptPath
    if (path) {
      const size = (await $.fs.stat(path)).size
      const STRETCH = 1 << 20
      const name = nameIn(await $.fs.read(path, { offset: Math.max(0, size - STRETCH), length: STRETCH })) || (size > STRETCH ? nameIn(await $.fs.read(path, { length: STRETCH })) : '')
      if (name) return name
    }
  } catch {}
  return sessionFolder.split(/[\\/]/).filter(Boolean).at(-1) ?? ''
}

/** What a permission prompt asks for, in a few words to hear: "run a command: Delete the build output". */
export function askFor(tool: string, input: unknown): string {
  const args = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>
  const text = (key: string) => (typeof args[key] === 'string' ? (args[key] as string).trim() : '')
  const file = text('file_path') || text('notebook_path') || text('path')
  const fileName = file.split(/[\\/]/).filter(Boolean).at(-1) ?? ''
  const mcp = /^mcp__(.+?)__(.+)$/.exec(tool)
  const words = (name: string) => name.replace(/[_-]+/g, ' ').trim()
  if (tool === 'Bash' || tool === 'PowerShell') return text('description') ? `run a command: ${text('description')}` : 'run a command'
  if (tool === 'Edit' || tool === 'MultiEdit' || tool === 'NotebookEdit') return fileName ? `edit ${fileName}` : 'edit a file'
  if (tool === 'Write') return fileName ? `write ${fileName}` : 'write a file'
  if (tool === 'Read') return fileName ? `read ${fileName}` : 'read a file'
  if (tool === 'WebFetch') {
    const host = /^[a-z][\w+.-]*:\/\/([^/?#:]+)/i.exec(text('url'))?.[1]
    return host ? `fetch a page from ${host}` : 'fetch a web page'
  }
  if (tool === 'WebSearch') return 'search the web'
  if (mcp) return `use ${words(mcp[2] ?? '')} from ${words(mcp[1] ?? '')}`
  return `use ${words(tool)}`
}

/** The permission notice: the session first, so the person knows which one, then what it asks. */
export function waitingText(name: string, ask?: { tool: string; input: unknown }): string {
  const who = name || 'Claude'
  return ask ? `${who} needs your permission to ${askFor(ask.tool, ask.input)}.` : `${who} is waiting for your permission.`
}

let socketPath = ''
let isEnsured = false
let lastError: string | null | undefined

// ------------------------------------------------------------ the service

async function sock($: $) {
  if (!socketPath) socketPath = `/tmp/read-along-${(await $.env.get('USER')) ?? 'user'}.sock`
  return socketPath
}

const speakd = ($: $) => `${$.plugin.root}/service/speakd.py`

async function ensure($: $) {
  if (isEnsured) return
  const run = await $.process.run(['python3', '-I', speakd($), '--ensure', '--socket', await sock($)], { timeoutMs: 20000 })
  if (run.exitCode !== 0) throw new Error(`speech service didn't start: ${run.stdout || run.stderr}`)
  isEnsured = true
}

async function call<T = ReadAlongStatus>($: $, path: string, body?: unknown): Promise<T> {
  const go = async () => {
    const res = await $.http.fetch(`http://speakd${path}`, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      socketPath: await sock($),
    })
    return JSON.parse(res.text) as T
  }
  await ensure($)
  try {
    return await go()
  } catch {
    isEnsured = false // the service exited (idle timeout): start it again once
    await ensure($)
    return go()
  }
}

/** Whether `key` is the object's own: `in` also finds `constructor` and the rest of every object. */
const hasOwn = (o: object, key: string) => Object.prototype.hasOwnProperty.call(o, key)
/** Speed and volume as the player takes them. */
const speedIn = (speed: number) => Math.round(Math.max(0.5, Math.min(4, speed)) * 100) / 100
const volumeIn = (volume: number) => Math.round(Math.max(0, Math.min(200, volume)))
/** The values a choice may hold, beyond its type. */
const IN_RANGE: Record<string, (v: unknown) => boolean> = {
  speed: v => typeof v === 'number' && v >= 0.5 && v <= 4,
  volume: v => typeof v === 'number' && v >= 0 && v <= 200,
  duckOthers: v => typeof v === 'string' && /^(off|\d{1,3}%)$/.test(v),
  autoReadReplies: v => typeof v === 'string' && ['off', 'final', 'all'].includes(v),
}

/**
 * Of this session's choices, those still settings, of their default's type
 * and in its range: they come back from the transcript on a resume, and
 * anyone can edit that file.
 */
export function knownChoices(stored: unknown, base: ReadAlongSettings): Partial<ReadAlongSettings> {
  if (!stored || typeof stored !== 'object' || Array.isArray(stored)) return {}
  const kept: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(stored)) {
    if (!hasOwn(base, k)) continue
    if (k === 'voices') {
      // A voice for a known group alone, by a name of a sane length.
      const voices = v && typeof v === 'object' && !Array.isArray(v) ? Object.entries(v).filter(([g, name]) => hasOwn(GROUPS, g) && typeof name === 'string' && name.length <= 120) : []
      if (voices.length) kept.voices = Object.fromEntries(voices)
    } else if (typeof v === typeof base[k as keyof ReadAlongSettings] && (!hasOwn(IN_RANGE, k) || IN_RANGE[k]?.(v))) kept[k] = v
  }
  return kept as Partial<ReadAlongSettings>
}

async function settings($: $): Promise<ReadAlongSettings> {
  const base = defaults()
  const s = knownChoices(await read($, current), base)
  return { ...base, ...s, voices: { ...base.voices, ...(s.voices ?? {}) } }
}

/**
 * Changes this session's choices: only what was changed is kept, over the
 * defaults, and it lasts with the conversation, so a resume or a compaction
 * keeps it.
 */
function setSettings($: $, change: Partial<ReadAlongSettings>) {
  return update($, current, s => ({ ...(s ?? {}), ...change }), { lasts: 'transcript' })
}

/** What the machine offers (engines, ducking), fetched once a session. */
async function loadInfo($: $) {
  try {
    const info = await call<ReadAlongInfo>($, '/info')
    await update($, machine, () => info)
  } catch {
    // the first read reports it
  }
}

/**
 * Every installed voice, for the settings pane's lists: asked again each time
 * a list opens, since voices come and go (an engine set up, a Pocket TTS
 * voice file added), and written only when they changed.
 */
async function loadVoices($: $) {
  try {
    const { voices } = await call<{ voices: ReadAlongVoice[] }>($, '/voices')
    if (JSON.stringify(await read($, installed)) !== JSON.stringify(voices)) await update($, installed, () => voices)
  } catch {
    // the pane says it couldn't list them
  }
}

/**
 * Writes the service's status into state, and only what changed: every write
 * redraws its readers, and every message row reads \`cursor\`, so an
 * unchanged write (the idle check every 3 s) redrew the whole transcript and
 * made it jitter when it met a message being sent.
 */
async function show($: $, { word, ...status }: ReadAlongStatus) {
  const isIdle = status.state === 'idle' && !status.queue
  const nextNow = isIdle ? null : status
  if (JSON.stringify(await read($, now)) !== JSON.stringify(nextNow)) await update($, now, () => nextNow)
  const nextCursor: ReadAlongCursor | null = isIdle || !status.key ? null : { key: status.key, text: status.text ?? '' }
  const at = await read($, cursor)
  if (at?.key !== nextCursor?.key || at?.text !== nextCursor?.text) await update($, cursor, () => nextCursor)
  await showWord($, nextCursor, word)
  if (status.error && status.error !== lastError) $.ui.toast(`Read-along: ${status.error}`)
  lastError = status.error
}

/**
 * Writes the word being heard, where the look marks it: kept apart from the
 * cursor, which every message row reads, so a new word redraws only the row
 * being read. The service counts the word's place in code points; here it
 * is in UTF-16 units, as the sentence's place in the message is.
 */
async function showWord($: $, at: ReadAlongCursor | null, word: ReadAlongStatus['word']) {
  const units = (n: number) => [...(at?.text ?? '')].slice(0, n).join('').length
  const next: ReadAlongWord | null = at && word && wordMark() !== 'off' ? { key: at.key, text: at.text, start: units(word[0]), end: units(word[1]) } : null
  const shown = await read($, heardWord)
  if (shown?.key !== next?.key || shown?.text !== next?.text || shown?.start !== next?.start || shown?.end !== next?.end) await update($, heardWord, () => next)
}

/**
 * The clock that keeps the player and the highlight current. It runs from
 * session.start for the session's life: a timer started inside another
 * dispatch (a press, an append) loses its \`$\` once that dispatch ends,
 * which froze the player mid-read. While a read runs it asks the service every
 * 400 ms; otherwise every 3 s, so a read another session started shows too.
 * It never starts the service: one that is not running just means no read.
 */
let isActive = false
let ticks = 0
let ticker: { cancel: () => void } | undefined

function poll() {
  isActive = true
}

let isTicking = false
async function tick($: $) {
  ticks += 1
  // The clock doesn't wait for a tick to end: a slow one is left to finish alone.
  if (isTicking) return
  isTicking = true
  try {
    await checkBand($)
    if (!isActive && ticks % 8 !== 0) return
    const res = await $.http.fetch('http://speakd/status', { socketPath: await sock($), timeoutMs: 2000 })
    const status = JSON.parse(res.text) as ReadAlongStatus
    await show($, status)
    isActive = !(status.state === 'idle' && !status.queue)
    isPlaying = status.state === 'playing'
  } catch {
    isActive = false
    isPlaying = false
    if ((await read($, now)) !== null) await update($, now, () => null)
    if ((await read($, cursor)) !== null) await update($, cursor, () => null)
    if ((await read($, heardWord)) !== null) await update($, heardWord, () => null)
  } finally {
    isTicking = false
  }
}

/**
 * A faster clock for the word being heard, which changes several times a
 * second: it asks only while a read plays and the look marks the word, and
 * writes the word alone, so the player and the other rows are left as they
 * are. A new sentence is the slower clock's to show, the rest of it too.
 */
const WORD_EVERY = 140
let isPlaying = false
/** The key of the message this session last drew a read in. */
let drawnKey: string | undefined
let isAskingWord = false
let wordTicker: { cancel: () => void } | undefined
async function wordTick($: $) {
  if (!isPlaying || isAskingWord || isTicking || wordMark() === 'off') return
  isAskingWord = true
  try {
    // A read another session started is heard here too, but its message is not on this screen.
    const before = await read($, cursor)
    if (!before || before.key !== drawnKey) return
    const res = await $.http.fetch('http://speakd/status', { socketPath: await sock($), timeoutMs: 1000 })
    const status = JSON.parse(res.text) as ReadAlongStatus
    // The cursor is read after the answer: one that no longer fits it (a new
    // sentence, a pause) is the slower clock's to show, never this older one.
    const at = await read($, cursor)
    if (status.state === 'playing' && at && status.key === at.key && status.text === at.text) await showWord($, at, status.word)
    isPlaying = status.state === 'playing'
  } catch {
    isPlaying = false
  } finally {
    isAskingWord = false
  }
}

const SAY_SYSTEM = [
  'You prepare text for a text-to-speech voice. List every span in the text that a voice would read wrongly or awkwardly as written:',
  'numbers, versions, dates, times, money, percentages, units, ranges, symbols and operators, abbreviations, acronyms read as letters, file names and paths, code identifiers.',
  'For each, give the exact text as written (without markdown backticks or asterisks) and how a person would say it aloud, in the language of the sentence around it.',
  'Leave ordinary words alone. Answer with a JSON array of [written, spoken] pairs and nothing else; [] when there is nothing to change.',
  'Example: [["v0.9.1", "version zero point nine point one"], ["2.5x", "two and a half times"], ["~/.claude", "the home dot claude folder"]]',
].join(' ')

/** Text worth asking about: digits, symbols, capitals in a row, or a dot inside a word. */
const NEEDS_WORDS = /[0-9%$€£¥#@&\/\\_~^<>=+|]|\b[A-Z]{2,}\b|\w\.\w/

/** The pairs from Haiku's answer: a JSON array of [written, spoken], each written form found in the text. */
export const parseSayPairs = (answer: string, text: string): [string, string][] => {
  const json = answer.slice(answer.indexOf('['), answer.lastIndexOf(']') + 1)
  try {
    const raw: unknown = JSON.parse(json)
    if (!Array.isArray(raw)) return []
    return raw
      .filter((p): p is [string, string] => Array.isArray(p) && p.length === 2 && typeof p[0] === 'string' && typeof p[1] === 'string')
      .map(([written, said]): [string, string] => [written.replace(/[`*]/g, '').trim(), said.trim()])
      .filter(([written, said]) => written && said && written.length <= 200 && said.length <= 400 && text.includes(written))
      .slice(0, 200)
  } catch {
    return []
  }
}

let hasSaidSayFailed = false

/** How to say a message's numbers and symbols, asked of Claude Haiku once per message. */
const sayCache = new Map<string, [string, string][]>()
async function sayPairs($: $, text: string, key: string): Promise<[string, string][]> {
  if (!NEEDS_WORDS.test(text)) return []
  const known = sayCache.get(key)
  if (known) return known
  // `haiku` is the alias for the latest Haiku, so this follows new releases.
  const r = await $.model.complete({ model: 'haiku', system: SAY_SYSTEM, prompt: text, maxTokens: 4000, effort: 'low', timeoutMs: 10000 })
  const pairs = r.isAnswered ? parseSayPairs(r.text, text) : []
  if (r.isAnswered) {
    if (sayCache.size > 100) sayCache.delete(sayCache.keys().next().value ?? '')
    sayCache.set(key, pairs)
  }
  return pairs
}

async function speak($: $, text: string, key: string, label: string, mode: 'now' | 'queue' | 'notice', chime = false) {
  if (!text.trim()) return
  const s = await settings($)
  // Read as written when Haiku fails or is slow: the words matter more than their form.
  const say = s.rewriteForSpeech
    ? await sayPairs($, text, key).catch(err => {
        if (!hasSaidSayFailed) $.ui.toast(`Read-along: couldn't ask Claude Haiku how to say numbers (${String(err)}); reading as written.`)
        hasSaidSayFailed = true
        return []
      })
    : []
  try {
    const status = await call($, '/speak', {
      say,
      text,
      key,
      label,
      mode,
      speed: s.speed,
      volume: s.volume / 100,
      duck: duckLevel(s.duckOthers),
      voices: s.voices,
      readCode: bool('readCode', false),
      chime,
    })
    await show($, status)
    poll()
  } catch (err) {
    $.ui.toast(`Read-along: ${String(err)}`)
  }
}

async function control($: $, action: string) {
  try {
    await show($, await call($, '/control', { action }))
    poll()
  } catch (err) {
    $.ui.toast(`Read-along: ${String(err)}`)
  }
}

/**
 * Writes the speed or the volume, worked out from the choice in force when the
 * write lands: a button passes its step, never a figure it read while it was
 * drawn, so two presses before a redraw both count.
 */
async function changeNumber($: $, key: 'speed' | 'volume', next: (from: number) => number) {
  const base = defaults()
  let value = base[key]
  await update(
    $,
    current,
    s => {
      value = next(knownChoices(s, base)[key] ?? base[key])
      return { ...(s ?? {}), [key]: value }
    },
    { lasts: 'transcript' },
  )
  return value
}

async function setSpeed($: $, to: number | { by: number }) {
  const speed = await changeNumber($, 'speed', from => speedIn(typeof to === 'number' ? to : from + to.by))
  if (await read($, now)) await show($, await call($, '/set', { speed }))
}

async function setVolume($: $, to: number | { by: number }) {
  const volume = await changeNumber($, 'volume', from => volumeIn(typeof to === 'number' ? to : from + to.by))
  if (await read($, now)) await show($, await call($, '/set', { volume: volume / 100 }))
}

async function setDuck($: $, duckOthers: string) {
  await setSettings($, { duckOthers })
  if (await read($, now)) await show($, await call($, '/set', { duck: duckLevel(duckOthers) }))
}

/**
 * Reads Claude's last reply. The buttons call this directly: a mod's own
 * \`$.command.run\` never reaches its own command.run hook.
 */
async function readLast($: $) {
  const newest = (messages: unknown) => (Array.isArray(messages) ? (messages as { role: string; text: string }[]) : []).filter(m => m.role === 'assistant' && m.text.trim()).pop()
  // A read of the whole transcript costs with its length: look in the newest first.
  const last = newest(await $.session.messages({ last: 20 })) ?? newest(await $.session.messages())
  if (last) await speak($, last.text, messageKey('a', last.text), 'reply', 'now')
  return last !== undefined
}

/** Takes the main voice after the one in force, worked out when the press lands. */
async function nextVoice($: $) {
  const list = favourites().main ?? ['auto']
  await setVoice($, 'main', from => list[(list.indexOf(from) + 1) % list.length] ?? 'auto')
}

/** Sets a group's voice: a name, or the next from the one in force when the write lands. */
async function setVoice($: $, group: string, to: string | ((from: string) => string)) {
  const base = defaults()
  let voice = 'auto'
  // Over the voices chosen in this session, not the defaults merged in: those
  // would be kept with the conversation and outrank a default saved later.
  await update(
    $,
    current,
    s => {
      const chosen = knownChoices(s, base).voices ?? {}
      voice = typeof to === 'string' ? to : to(chosen[group] ?? base.voices[group] ?? 'auto')
      return { ...(s ?? {}), voices: { ...chosen, [group]: voice } }
    },
    { lasts: 'transcript' },
  )
  if (await read($, now)) await show($, await call($, '/set', { voices: { [group]: voice } }))
}

async function saveDefaults($: $) {
  const s = await settings($)
  // Each group's voice in use goes first in its list, the others stay after it.
  const lists = favourites()
  for (const [group, voice] of Object.entries(s.voices)) {
    lists[group] = [voice, ...(lists[group] ?? []).filter(v => v !== voice)]
  }
  const fields: [string, string | number | boolean][] = [
    ['voices', formatVoices(lists)],
    ['speed', s.speed],
    ['volume', s.volume],
    ['duckOthers', s.duckOthers],
    ['autoReadReplies', s.autoReadReplies],
    ['autoReadMine', s.autoReadMine],
    ['readThinking', s.readThinking],
    ['rewriteForSpeech', s.rewriteForSpeech],
    ['sayWaiting', s.sayWaiting],
    ['sayWaitingSession', s.sayWaitingSession],
    ['sayWaitingWhat', s.sayWaitingWhat],
    ['sayWaitingChime', s.sayWaitingChime],
  ]
  const refused: string[] = []
  for (const [field, value] of fields) {
    const { deny } = await $.config.set({ key: `read-along.${field}`, value })
    if (deny) refused.push(`${field} (${deny})`)
  }
  if (refused.length) return `Not saved: ${refused.join(', ')}`
  // The defaults now say what this session chose, so it keeps nothing of its
  // own: kept with the conversation, the choices would outrank a default
  // changed later, on every resume.
  await update($, current, () => null, { lasts: 'transcript' })
  return 'Saved as the defaults for new sessions.'
}

/** This session's choices back to the saved defaults; a read in progress takes them at once. */
async function resetSession($: $) {
  await update($, current, () => null, { lasts: 'transcript' })
  const s = await settings($)
  if (await read($, now)) await show($, await call($, '/set', { voices: s.voices, speed: s.speed, volume: s.volume / 100, duck: duckLevel(s.duckOthers) }))
  return 'This session is back to your saved defaults.'
}

type SavedValue = string | number | boolean

/** The plugin's own defaults for its saved settings, from its manifest's userConfig. */
export const factoryDefaults = (manifest: string): [string, SavedValue][] =>
  Object.entries((JSON.parse(manifest) as { userConfig?: Record<string, { default?: unknown }> }).userConfig ?? {}).flatMap(([key, field]) =>
    ['string', 'number', 'boolean'].includes(typeof field.default) ? [[key, field.default as SavedValue] as [string, SavedValue]] : [],
  )

/**
 * /read-along reset defaults: every saved setting back to the plugin's own
 * default, and this session with them. Without `isConfirmed` it only says
 * what would change and how to confirm.
 */
async function resetDefaults($: $, isConfirmed: boolean) {
  const all = factoryDefaults(await $.fs.read(`${$.plugin.root}/.claude-plugin/plugin.json`))
  const changes = all.filter(([key, value]) => opt[key] !== undefined && opt[key] !== value)
  if (!changes.length) return 'Your saved settings are already the defaults.'
  if (!isConfirmed) {
    return [
      "This puts read-along's saved settings back to the plugin's defaults, and this session with them:",
      ...changes.map(([key, value]) => `  ${key}: ${String(opt[key])} → ${String(value)}`),
      '',
      'To do it: /read-along reset defaults yes',
    ].join('\n')
  }
  const refused: string[] = []
  for (const [key, value] of changes) {
    const { deny } = await $.config.set({ key: `read-along.${key}`, value })
    if (deny) refused.push(`${key} (${deny})`)
  }
  await resetSession($)
  return refused.length ? `Not reset: ${refused.join(', ')}` : 'Saved settings are back to the defaults, and so is this session.'
}

/** /read-along doctor: what works on this machine and what to install. */
async function doctor($: $) {
  const run = await $.process.run(['python3', '-I', speakd($), '--doctor', '--socket', await sock($)], { timeoutMs: 60000 })
  return [(run.stdout || run.stderr || 'The doctor printed nothing.').trim(), '', await surfacesReport($)].join('\n')
}

/** Where this session draws, and what each surface has asked read-along to draw. */
async function surfacesReport($: $) {
  const surfaces = await $.session.surfaces()
  const lines = ['Surfaces (where this session is drawn):']
  for (const surface of new Set([...surfaces, ...Object.keys(drawn)])) {
    const asks = Object.entries(drawn[surface] ?? {}).map(([component, n]) => `${component} ${n}`)
    lines.push(`  ${surface}: ${asks.length ? asks.join(', ') : 'has asked for nothing yet'}`)
  }
  if (attached.size) lines.push(`  remote clients: ${[...attached].join(', ')}`)
  if (shows('band')) {
    lines.push(
      band.isHidden === undefined
        ? 'Player above the prompt: not checked yet (it is checked after each turn).'
        : band.isHidden
          ? 'Player above the prompt: hidden by another mod, so it shows under the prompt. A mod draws over every mod\'s row there; turn that mod off, move read-along above it in enabledPlugins (~/.claude/settings.json), or turn the player under the prompt on instead.'
          : 'Player above the prompt: shown.',
    )
  }
  return lines.join('\n')
}

async function restart($: $) {
  await $.process.run(['python3', '-I', speakd($), '--stop', '--socket', await sock($)], { timeoutMs: 15000 })
  isEnsured = false
  await update($, installed, () => null)
  await loadInfo($)
}

const SETUP_PROMPT =
  "Set up read-along for me: check this machine with /read-along doctor, then help me install the voices with the plugin's setup skill."

// ------------------------------------------------------------ text helpers

const clock = (seconds = 0) => {
  const s = Math.max(0, Math.round(seconds))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

const bar = (fraction: number, width: number) => {
  const filled = Math.round(Math.max(0, Math.min(1, fraction)) * width)
  return '━'.repeat(filled) + '─'.repeat(width - filled)
}

const KOKORO_ACCENTS: Record<string, string> = { a: 'US', b: 'UK', j: 'JP', z: 'ZH', e: 'ES', f: 'FR', h: 'HI', i: 'IT', p: 'PT' }
const ENGINE_NAMES: Record<string, string> = { kokoro: 'Kokoro', win: 'Windows', mac: 'macOS', espeak: 'eSpeak', pocket: 'Pocket TTS' }

/**
 * A voice's short name, for buttons and the player: kokoro:af_heart → heart,
 * win:Microsoft Aria Native → Aria, mac:Samantha → Samantha. `isLong` adds
 * the engine: heart (Kokoro US). Names from before engines were named (a bare
 * af_heart, a bare Windows name) still read right.
 */
export const voiceName = (voice = '', isLong = false): string => {
  if (!voice || voice === 'auto') return isLong ? 'auto (best installed)' : 'auto'
  const [, engine = '', name = ''] = voice.match(/^(kokoro|win|mac|espeak|pocket):(.*)$/) ?? ['', voice.includes(' ') ? 'win' : 'kokoro', voice]
  if (engine === 'kokoro') {
    const short = name.replace(/^[a-z]{2}_/, '')
    return isLong ? `${short} (Kokoro ${KOKORO_ACCENTS[name[0] ?? ''] ?? ''})`.replace(' )', ')') : short
  }
  const short = engine === 'win' ? name.replace(/^Microsoft /, '').replace(/ (Native|Desktop|Online)$/, '') : name
  return isLong ? `${short} (${ENGINE_NAMES[engine]})` : short
}

/** A voice's name in a list already headed by its engine: heart (US), Aria, alba. */
export const voiceLabel = (voice: string): string => {
  const engine = ENGINE_NAMES[voice.split(':')[0] ?? ''] ?? ''
  return voiceName(voice, true).replace(` (${engine})`, '').replace(`(${engine} `, '(')
}

/** Voices in rows, one per engine, the person's own Pocket TTS voices first. */
export const voiceRows = (voices: ReadAlongVoice[]): [string, ReadAlongVoice[]][] => {
  const rows = new Map<string, ReadAlongVoice[]>()
  for (const v of [...voices.filter(v => v.own), ...voices.filter(v => !v.own)]) {
    const label = v.own ? 'Your voices' : (ENGINE_NAMES[v.engine] ?? v.engine)
    rows.set(label, [...(rows.get(label) ?? []), v])
  }
  return [...rows]
}

const hash = (text: string) => {
  let h = 5381
  for (let i = 0; i < text.length; i++) h = ((h * 33) ^ text.charCodeAt(i)) >>> 0
  return h.toString(36)
}

/** The handle a message's row and its read share: who wrote it and its text. */
export const messageKey = (who: 'a' | 'u', text: string) => `${who}:${hash(text.trim())}`

/**
 * The service hears a sentence with the markdown taken out, so the mod finds
 * it again word by word: link targets and URLs are skipped, and so are the
 * words the service puts in for symbols (→ is "to", a URL is "link").
 */
const SPOKEN_ONLY = new Set(['to', 'from', 'link', 'code', 'block'])

const allWords = (text: string, skip: [number, number][] = []) =>
  [...text.matchAll(/[\p{L}\p{N}]+/gu)]
    .map(m => ({ word: m[0].toLowerCase(), start: m.index ?? 0, end: (m.index ?? 0) + m[0].length }))
    .filter(w => !skip.some(([a, b]) => w.start >= a && w.start < b))

const words = (text: string, skip: [number, number][] = []) => allWords(text, skip).filter(w => !SPOKEN_ONLY.has(w.word))

/**
 * Where a sentence sits in a message's markdown, and each of its words: `from`
 * and `to` in the sentence as heard, `start` and `end` in the markdown.
 */
export type Located = { start: number; end: number; words: { from: number; to: number; start: number; end: number }[] }

const locate = (raw: string, sentence: string): Located | undefined => {
  // Link targets, web addresses and a task's checkbox are never heard.
  const skip = [...raw.matchAll(/\]\([^)]*\)|https?:\/\/\S+|^[ \t]*(?:[-*+]|\d+[.)])[ \t]+\[[ xX]\]/gm)].map(m => [m.index ?? 0, (m.index ?? 0) + m[0].length] as [number, number])
  const rawWords = words(raw, skip)
  const heard = words(sentence)
  const target = heard.map(w => w.word)
  if (target.join('').length < 2) return undefined
  const first = rawWords.findIndex((_, i) => target.every((w, k) => rawWords[i + k]?.word === w))
  if (first < 0) return undefined
  const start = rawWords[first]?.start ?? 0
  let end = rawWords[first + target.length - 1]?.end ?? start
  while (end < raw.length && /[.!?。！？]/.test(raw[end] ?? '')) end++
  const found = heard.map((w, k) => ({ from: w.start, to: w.end, start: rawWords[first + k]?.start ?? start, end: rawWords[first + k]?.end ?? start }))
  // A "to" or "code" that the markdown itself carries, not one the service
  // put in: found between its neighbours, so the word's mark can stand on it.
  const extra: Located['words'] = []
  const said = allWords(sentence).filter(w => SPOKEN_ONLY.has(w.word))
  const written = allWords(raw, skip).filter(w => SPOKEN_ONLY.has(w.word))
  // Before the first word and after the last, only on their own line and in
  // their own sentence: the sentence beside may end or start with the same word.
  const firstAt = found[0]?.start ?? start
  const lastEnd = found[found.length - 1]?.end ?? end
  const before = Math.max(0, ...[...raw.slice(0, firstAt).matchAll(/[\n.!?。！？]/g)].map(m => (m.index ?? 0) + 1))
  const stop = raw.slice(lastEnd).search(/[\n.!?。！？]/)
  const after = stop < 0 ? raw.length : lastEnd + stop
  const bounds = [Math.max(rawWords[first - 1]?.end ?? 0, before), ...found.map(w => w.start), Math.min(rawWords[first + target.length]?.start ?? raw.length, after)]
  for (let gap = 0; gap <= found.length; gap++) {
    // Gap 0 is before the first word found, the last after the last.
    const lo = gap === 0 ? 0 : (heard[gap - 1]?.end ?? 0)
    const hi = gap === found.length ? sentence.length : (heard[gap]?.start ?? 0)
    const mine = said.filter(w => w.start >= lo && w.end <= hi)
    const theirs = written.filter(w => w.start >= (bounds[gap] ?? 0) && w.end <= (bounds[gap + 1] ?? raw.length))
    // Before the sentence's first word they are matched from its side, so a
    // word that ends the sentence before is not taken for one of this one's.
    const [a, b] = gap === 0 ? [mine.toReversed(), theirs.toReversed()] : [mine, theirs]
    let k = 0
    for (const w of a) {
      const at = gap === 0 || gap === found.length ? (b[k]?.word === w.word ? k : -1) : b.findIndex((r, n) => n >= k && r.word === w.word)
      if (at < 0) {
        if (gap === 0 || gap === found.length) break
        continue
      }
      const r = b[at]
      if (r) extra.push({ from: w.start, to: w.end, start: r.start, end: r.end })
      k = at + 1
    }
  }
  const all = [...found, ...extra].sort((x, y) => x.from - y.from)
  const last = all[all.length - 1]
  if (last && last.end > end) {
    end = last.end
    while (end < raw.length && /[.!?。！？]/.test(raw[end] ?? '')) end++
  }
  return { start: Math.min(start, all[0]?.start ?? start), end, words: all }
}

/**
 * Where the sentence being heard sits in the message's markdown, if it can be
 * found. The last answer is kept: a row redraws for every word heard, and
 * the sentence is the same for all of them.
 */
let located: { raw: string; sentence: string; at: Located | undefined } | undefined
export const findSentence = (raw: string, sentence: string): Located | undefined => {
  if (located?.raw !== raw || located.sentence !== sentence) located = { raw, sentence, at: locate(raw, sentence) }
  return located.at
}

/**
 * Where a word of the sentence sits in the markdown: `word` is its place in
 * the sentence as heard (what stands between two spaces, so `read-along,`
 * whole). A word the markdown doesn't carry (the service's "to" for an
 * arrow) leaves the mark on the word before it.
 */
export const findWord = (at: Located, word: { start: number; end: number }) => {
  const inside = at.words.filter(w => w.from < word.end && w.to > word.start)
  const found = inside.length ? inside : at.words.filter(w => w.from < word.start).slice(-1)
  const first = found[0]
  const last = found[found.length - 1]
  if (!first || !last) return undefined
  if (!inside.length) return { start: first.start, end: last.end }
  // A word heard is as long in the markdown, so a part of one (a script
  // written without spaces, where the voice names a few characters) keeps its place in it.
  const start = first.start + Math.max(0, word.start - first.from)
  const end = last.end - Math.max(0, last.to - word.end)
  return end > start ? { start, end } : { start: first.start, end: last.end }
}

/**
 * Fallback where the message can't be redrawn (a table, a code block): the
 * sentence bold. A table is Claude Code's own drawing, which takes no
 * background, so the row being read gets its cells in bold instead.
 */
export const markSentence = (raw: string, sentence: string) => {
  const at = findSentence(raw, sentence)
  if (!at) return undefined
  const lineStart = raw.lastIndexOf('\n', at.start - 1) + 1
  const lineEnd = raw.indexOf('\n', at.start) < 0 ? raw.length : raw.indexOf('\n', at.start)
  const line = raw.slice(lineStart, lineEnd)
  if (/^\s*\|/.test(line)) {
    if (/^\s*\|?[\s:|-]+$/.test(line)) return undefined // the separator row
    const row = line.replace(/(\|)([^|]*?)(?=\|)/g, (cell, bar: string, body: string) => {
      const text = body.trim()
      return text && !/^\*\*.*\*\*$/.test(text) ? `${bar}${body.replace(text, `**${text}**`)}` : cell
    })
    return `${raw.slice(0, lineStart)}${row}${raw.slice(lineEnd)}`
  }
  const span = raw.slice(at.start, at.end)
  if (/[\n`*_[\]|]/.test(span)) return undefined
  return `${raw.slice(0, at.start)}**${span}**${raw.slice(at.end)}`
}

/**
 * The line being read, with its inline markdown drawn as Claude Code's own
 * Markdown draws it: bold, italics and struck-through text keep their look,
 * inline code its colour without the backticks, a link its colour. Each piece
 * knows where it sits in the message, so the highlight covers just the
 * sentence heard.
 */
export type InlineStyle = { bold?: true; italic?: true; strikethrough?: true; code?: true; link?: true }
/**
 * A run's style as Text props, in the colours Claude Code's Markdown uses
 * (read off its drawing in 2.1.339): inline code in the theme's `permission`,
 * links in bright blue. `bold` is spelled `weight` now.
 */
const styleProps = ({ bold, code, link, ...rest }: InlineStyle) => ({
  ...rest,
  ...(bold ? { weight: 'bold' as const } : {}),
  ...(code ? { color: 'permission' } : link ? { color: 'blueBright' } : {}),
})
/** `href`: a bare web address, drawn as an explicit link (see drawRead). */
/** `isWord`: the word being heard, inside the sentence read. */
export type InlineRun = { text: string; style: InlineStyle; isRead: boolean; isWord?: true; href?: string }

export function inlineRuns(raw: string, from: number, to: number, read: { start: number; end: number }, word?: { start: number; end: number }): InlineRun[] {
  const cells: { ch: string; at: number; style: InlineStyle; href?: string }[] = []
  const put = (text: string, at: number, style: InlineStyle, href?: string) => {
    let k = 0
    for (const ch of text) {
      cells.push({ ch, at: at + k, style, ...(href ? { href } : {}) })
      k += ch.length // positions count UTF-16 units, as the sentence's do
    }
  }
  const walk = (src: string, base: number, style: InlineStyle) => {
    let i = 0
    while (i < src.length) {
      const rest = src.slice(i)
      const c = src[i] ?? ''
      let m: RegExpMatchArray | null
      if (c === '\\' && /[\\`*_[\]()~#>!-]/.test(src[i + 1] ?? '')) {
        put(src[i + 1] ?? '', base + i + 1, style)
        i += 2
      } else if ((m = rest.match(/^`([^`]+)`/))) {
        put(m[1] ?? '', base + i + 1, { ...style, code: true })
        i += m[0].length
      } else if ((m = rest.match(/^\[([^\]]+)\]\([^)\s]*(?:\s+"[^"]*")?\)/))) {
        walk(m[1] ?? '', base + i + 1, { ...style, link: true })
        i += m[0].length
      } else if ((m = rest.match(/^<(https?:\/\/[^>\s]+)>/))) {
        put(m[1] ?? '', base + i + 1, { ...style, link: true }, m[1])
        i += m[0].length
      } else if (!/[\p{L}\p{N}]/u.test(src[i - 1] ?? '') && (m = rest.match(/^https?:\/\/[^\s<>]*[^\s<>.,;:!?'")\]]/u))) {
        put(m[0], base + i, { ...style, link: true }, m[0])
        i += m[0].length
      } else if ((m = rest.match(/^\n[ \t]*(?:>[ \t]?)*/))) {
        // A line break inside the lines read stays one, as Claude Code keeps it;
        // the next line's indent and quote marks are the block's, not its text.
        put('\n', base + i, style)
        i += m[0].length
      } else if ((m = rest.match(/^(\*\*|__)(?=\S)([\s\S]*?\S)\1/))) {
        walk(m[2] ?? '', base + i + 2, { ...style, bold: true })
        i += m[0].length
      } else if ((m = rest.match(/^~~(?=\S)([\s\S]*?\S)~~/))) {
        walk(m[1] ?? '', base + i + 2, { ...style, strikethrough: true })
        i += m[0].length
      } else if ((m = rest.match(/^\*(?=\S)([\s\S]*?\S)\*/))) {
        walk(m[1] ?? '', base + i + 1, { ...style, italic: true })
        i += m[0].length
      } else if (c === '_' && !/[\p{L}\p{N}]/u.test(src[i - 1] ?? '') && (m = rest.match(/^_(?=\S)([\s\S]*?\S)_(?![\p{L}\p{N}])/u))) {
        walk(m[1] ?? '', base + i + 1, { ...style, italic: true })
        i += m[0].length
      } else {
        put(c, base + i, style)
        i += 1
      }
    }
  }
  walk(raw.slice(from, to), from, {})
  const runs: InlineRun[] = []
  for (const { ch, at, style, href } of cells) {
    const isRead = at >= read.start && at < read.end
    const isWord = isRead && !!word && at >= word.start && at < word.end
    const last = runs[runs.length - 1]
    if (last && last.isRead === isRead && !!last.isWord === isWord && last.href === href && JSON.stringify(last.style) === JSON.stringify(style)) last.text += ch
    else runs.push({ text: ch, style, isRead, ...(isWord ? { isWord: true as const } : {}), ...(href ? { href } : {}) })
  }
  return runs
}

/**
 * How a stretch of text is painted: Text props, or with `gradient` the
 * colours it runs through from its first character to its last, as its
 * background or (`isTextGradient`) as its text.
 */
export type Paint = {
  inverse?: true
  backgroundColor?: string
  color?: string
  underline?: true
  weight?: 'bold'
  gradient?: string[]
  isTextGradient?: true
  /** A background gradient whose ends want different text: each character takes the one that reads on its own colour. */
  hasTextPerColour?: true
  /** The word's block on a gradient: each character's colour a step from the sentence's (see `blockOn`). */
  lift?: Shade
}

/**
 * The ways the sentence heard is marked (the `highlight` setting):
 * `background`, on the colour; `underline` and `bold`, with the text in the
 * colour; `reverse`, the text and background colours swapped, which reads on
 * any theme and takes no colour; `none`, for those who want the word's mark
 * or the line's alone.
 */
export const STYLES = ['background', 'underline', 'bold', 'reverse', 'none'] as const
export type HighlightStyle = (typeof STYLES)[number]

/**
 * The colours by name (the `highlightColor` setting), each `colour/text`: the
 * colour itself, and the text that reads on it where it is a background. All
 * but `marker` are theme colours, so they follow a light or dark theme;
 * `plain` is the text's own colour. The last three are gradients, which need
 * a terminal drawing true colour to run smoothly.
 */
export const COLOURS: Record<string, string> = {
  accent: 'suggestion/inverseText',
  soft: 'subtle/text',
  marker: '#ffe066/#1a1a1a',
  orange: 'claude/inverseText',
  green: 'success/inverseText',
  red: 'error/inverseText',
  plain: 'text/inverseText',
  sunset: '#ff5f6d>#ffc371',
  ocean: '#1d4ed8>#0f766e',
  aurora: '#7c3aed>#2563eb>#047857',
}

/** The marks on the word being heard (the `highlightWord` setting). */
export const WORD_MARKS = ['off', 'underline', 'bold', 'block'] as const
export type WordMark = (typeof WORD_MARKS)[number]

const rgbOf = (color: string): [number, number, number] | undefined => {
  const m = color.trim().match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i)
  if (!m) return undefined
  const hex = (m[1] ?? '').length === 3 ? [...(m[1] ?? '')].map(c => c + c).join('') : (m[1] ?? '')
  return [0, 2, 4].map(k => parseInt(hex.slice(k, k + 2), 16)) as [number, number, number]
}
const hexOf = (rgb: number[]) => `#${rgb.map(v => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('')}`
/** A colour's relative luminance, 0 to 1, as WCAG defines it. */
const luminance = (rgb: number[]) => {
  const [r = 0, g = 0, b = 0] = rgb.map(v => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
const DARK_TEXT = '#1a1a1a'
const LIGHT_TEXT = '#ffffff'
/**
 * Dark or light text, whichever contrasts more with the colour by WCAG's
 * ratio. A cut-off on brightness alone gave white on mid-tones such as
 * #ff5f6d (3:1, where dark text is 5.9:1); the better of the two is never
 * under 4.1:1.
 */
const textFor = (rgb: number[]) => {
  const l = luminance(rgb)
  return (l + 0.05) / (luminance([26, 26, 26]) + 0.05) >= 1.05 / (l + 0.05) ? DARK_TEXT : LIGHT_TEXT
}

/** WCAG's contrast ratio between two colours, 1 to 21. */
const contrast = (a: number[], b: number[]) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number]
  return (hi + 0.05) / (lo + 0.05)
}

/** sRGB to OKLab (Ottosson's), where equal steps look equally far apart, and back. */
const toLab = (rgb: number[]): [number, number, number] => {
  const [r = 0, g = 0, b = 0] = rgb.map(v => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4))
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s]
}
const linearOf = ([L, a, b]: number[]): [number, number, number] => {
  const l = ((L ?? 0) + 0.3963377774 * (a ?? 0) + 0.2158037573 * (b ?? 0)) ** 3
  const m = ((L ?? 0) - 0.1055613458 * (a ?? 0) - 0.0638541728 * (b ?? 0)) ** 3
  const s = ((L ?? 0) - 0.0894841775 * (a ?? 0) - 1.291485548 * (b ?? 0)) ** 3
  return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s]
}
/** Back to sRGB; a colour no screen shows loses saturation until one does, its lightness and hue kept. */
const fromLab = ([L = 0, a = 0, b = 0]: number[]): [number, number, number] => {
  let lin = linearOf([L, a, b])
  for (let k = 0; k < 24 && lin.some(v => v < -0.0005 || v > 1.0005); k++) lin = linearOf([L, (a *= 0.9), (b *= 0.9)])
  return lin.map(v => {
    const c = Math.max(0, Math.min(1, v))
    return Math.round(255 * (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055))
  }) as [number, number, number]
}

/** How far the word's block steps from the sentence's colour, in OKLab lightness (0 to 1). */
const LIFT = 0.12
/** The least contrast between the block and the sentence around it, for the block to be seen. */
const SEEN = 1.3
/** The least contrast the text keeps on a block (WCAG AA). */
const READS = 4.5

/**
 * A background for the word being heard, worked out from the sentence's own:
 * the same hue a step of lightness away and a little more saturated, so the
 * word stands out of its sentence without the jump of swapped colours. The
 * step goes towards the text's lightness, which reads as the colour deepened
 * (a marker's yellow to amber, a dark red to a clearer red), unless the text
 * would then read worse than WCAG AA: then it goes the other way, where the
 * text only reads better. The text keeps its colour.
 */
export function liftColour(background: number[], text: number[]): [number, number, number] {
  const [L, a, b] = toLab(background)
  const towards = toLab(text)[0] >= L ? 1 : -1
  const step = (by: number) => fromLab([Math.max(0, Math.min(1, L + by)), a * 1.15, b * 1.15])
  const pick = (by: number) => {
    const near = step(towards * by)
    if (contrast(near, text) >= READS) return near
    const far = step(-towards * by)
    return contrast(far, text) >= contrast(near, text) ? far : near
  }
  // Near black a step of lightness shows less, so it grows until the block is seen.
  let block = pick(LIFT)
  for (const times of [1.5, 2, 3]) {
    if (contrast(block, background) >= SEEN) break
    block = pick(LIFT * times)
  }
  return block
}

/** Which way the word's block steps from the sentence's colour (the `highlightWordShade` setting). */
export const SHADES = ['auto', 'lighter', 'darker'] as const
export type Shade = (typeof SHADES)[number]

/** A block moved off its text's lightness, a little at a time, until the text reads on it. */
const fitUnder = (block: number[], text: number[]): [number, number, number] => {
  const [L, a, b] = toLab(block)
  const away = toLab(text)[0] >= L ? -1 : 1
  let fit = fromLab([L, a, b])
  for (let k = 1; k <= 12 && contrast(fit, text) < READS; k++) fit = fromLab([Math.max(0, Math.min(1, L + away * 0.02 * k)), a, b])
  return fit
}

/**
 * The word's block on a sentence's background, and the text on it. `auto`
 * works the direction out and keeps the text's colour (`liftColour`).
 * `lighter` and `darker` are the person's own choice, for a terminal or a
 * theme where what was worked out looks wrong: the step goes that way, and
 * the text changes to dark or light if it would no longer read. A colour
 * with no room that way (lighter than white) falls back to `auto`.
 */
export function blockOn(background: number[], text: number[], shade: Shade = 'auto'): { block: [number, number, number]; text: number[] } {
  if (shade === 'auto') return { block: liftColour(background, text), text }
  const [L, a, b] = toLab(background)
  const dir = shade === 'lighter' ? 1 : -1
  let block = background as [number, number, number]
  for (const times of [1, 1.5, 2, 3]) {
    block = fromLab([Math.max(0, Math.min(1, L + dir * LIFT * times)), a * 1.15, b * 1.15])
    if (contrast(block, background) >= SEEN) break
  }
  if (contrast(block, background) < SEEN) return { block: liftColour(background, text), text }
  const reads = contrast(block, text) >= READS ? text : (rgbOf(textFor(block)) ?? text)
  return { block: fitUnder(block, reads), text: reads }
}

/** A colour laid thinly over a ground: `share` of the colour, mixed in OKLab. */
const tintOver = (ground: number[], colour: number[], share: number) => {
  const g = toLab(ground)
  const c = toLab(colour)
  return fromLab(g.map((v, k) => v + ((c[k] ?? 0) - v) * share))
}

/**
 * The theme's colours as the terminal draws them, read off Claude Code
 * 2.1.353's drawing, and the ground they are drawn on: the terminal's own
 * background, which nothing reports, so a usual one. The mod can't ask for a
 * theme colour's value; these are for working out a colour near one. The
 * sentence itself is still painted with the theme's name.
 */
type Mode = 'dark' | 'light'
/** `unknown`: a theme whose colours aren't in the table (`auto`, the ANSI ones), so nothing is worked out from them. */
type ThemeMode = Mode | 'unknown'
const THEME: Record<Mode, Record<string, string>> = {
  dark: { suggestion: '#b1b9f9', permission: '#b1b9f9', subtle: '#505050', claude: '#d77757', success: '#4eba65', error: '#ff6b80', warning: '#ffc107', text: '#ffffff', inverseText: '#000000', ground: '#1e1e1e' },
  light: { suggestion: '#4c4cee', permission: '#4c4cee', subtle: '#afafaf', claude: '#b24c33', success: '#197a3b', error: '#ab003f', warning: '#804c00', text: '#000000', inverseText: '#ffffff', ground: '#ffffff' },
}
/** The terminal's sixteen by name, near enough to work a tint out from. */
const BASIC: Record<string, string> = { black: '#000000', red: '#cd3131', green: '#0dbc79', yellow: '#e5e510', blue: '#2472c8', magenta: '#bc3fbc', cyan: '#11a8cd', white: '#e5e5e5', gray: '#808080', grey: '#808080' }
/** A colour's value where it can be known: a hex colour, a theme colour in a theme of the table, one of the terminal's by name. */
const valueOf = (colour: string | undefined, mode: ThemeMode) => {
  const name = (colour ?? '').trim()
  const bare = name.toLowerCase().replace(/^ansi:/, '')
  const theme = mode === 'unknown' ? {} : THEME[mode]
  return rgbOf(name) ?? (hasOwn(theme, name) ? rgbOf(theme[name] ?? '') : undefined) ?? (hasOwn(BASIC, bare) ? rgbOf(BASIC[bare] ?? '') : undefined)
}
/** The theme in force as the table knows it; `dark` until the settings say (see `loadMode`). */
let themeMode: ThemeMode = 'dark'
/** Whether the theme's name says light, its colours in the table or not (`light-ansi`). */
let isLightTheme = false
/** What a drawing laid over text fills itself with, so the text under it doesn't show through. */
const overlayGround = () => (isLightTheme ? 'white' : 'black')

/**
 * A colour setting read: a name from COLOURS, or a colour of one's own, a
 * theme colour's name or a raw one (`#7d1010`, `yellow`), optionally with the
 * text colour for it after a slash (`#7d1010/#ffffff`). Hex colours joined by
 * `>` are a gradient (`#ff5f6d>#ffc371`); stops that can't be mixed (a
 * colour's name among them) leave the first alone. Nothing to paint with
 * (`/`, `>`) is the accent, since a drawing with an empty colour is refused
 * whole.
 */
export function parseColour(value: string): { stops: string[]; text?: string } {
  const key = value.trim().toLowerCase()
  const spec = hasOwn(COLOURS, key) ? (COLOURS[key] ?? '') : value.trim()
  const [colour = '', text = ''] = spec.split('/').map(part => part.trim())
  const stops = colour.split('>').map(stop => stop.trim()).filter(Boolean)
  if (!stops.length) return { stops: ['suggestion'], text: 'inverseText' }
  return { stops: stops.length > 1 && stops.every(rgbOf) ? stops : stops.slice(0, 1), ...(text ? { text } : {}) }
}

/** A colour as a background, with the text that reads on it: the one given, or for a hex colour dark or light, whichever reads better. */
const backgroundOf = ({ stops, text }: { stops: string[]; text?: string }): Paint => {
  if (stops.length > 1) {
    if (text) return { gradient: stops, color: text }
    const texts = [...new Set(stops.map(stop => textFor(rgbOf(stop) ?? [0, 0, 0])))]
    return texts.length === 1 && texts[0] ? { gradient: stops, color: texts[0] } : { gradient: stops, hasTextPerColour: true }
  }
  const first = stops[0] ?? 'suggestion'
  const rgb = rgbOf(first)
  return { backgroundColor: first, ...(text ? { color: text } : rgb ? { color: textFor(rgb) } : {}) }
}

/** A colour as the text's own. */
const textOf = ({ stops }: { stops: string[] }): Paint => (stops.length > 1 ? { gradient: stops, isTextGradient: true } : { color: stops[0] ?? 'suggestion' })

/** The sentence's paint: its style in its colour. */
export function sentencePaint(style: HighlightStyle, colour: string): Paint {
  const c = parseColour(colour)
  if (style === 'reverse') return { inverse: true }
  if (style === 'none') return {}
  if (style === 'underline') return { underline: true, ...textOf(c) }
  if (style === 'bold') return { weight: 'bold', ...textOf(c) }
  return backgroundOf(c)
}

/** How much of the colour a word's block holds where the sentence has no background of its own. */
const TINT = 0.38

/**
 * The paint of the word being heard, inside the sentence's: underlined or
 * bold on top of the sentence's own paint, or a `block`. A mark the sentence
 * carries already (an underline in an underlined sentence) would not show,
 * so the word is a block then.
 *
 * A block is worked out to be seen without pulling the eye from the line. In
 * a sentence on a colour it is that colour a step away (`liftColour`), the
 * text as it was. Elsewhere it is the colour laid thinly over what is behind
 * the sentence: the terminal's background, or with `reverse` the text's
 * colour, which is the background there. The text on it is dark or light,
 * whichever reads better. A colour whose value can't be known (a name the
 * terminal alone resolves) leaves the plain block: the colour as it is.
 */
export function wordPaint(mark: WordMark, style: HighlightStyle, colour: string, mode: ThemeMode = 'dark', shade: Shade = 'auto'): Paint | undefined {
  if (mark === 'off') return undefined
  const sentence = sentencePaint(style, colour)
  if (mark === 'underline' && style !== 'underline') return { ...sentence, underline: true }
  if (mark === 'bold' && style !== 'bold') return { ...sentence, weight: 'bold' }
  const c = parseColour(colour)
  if (style === 'background') {
    if (sentence.gradient) return { ...sentence, lift: shade }
    const ground = valueOf(sentence.backgroundColor, mode)
    // Unknown: the sentence's own colours, the word underlined and bold in them.
    if (!ground) return { ...sentence, underline: true, weight: 'bold' }
    const text = valueOf(sentence.color, mode) ?? rgbOf(textFor(ground)) ?? [0, 0, 0]
    const on = blockOn(ground, text, shade)
    return { backgroundColor: hexOf(on.block), color: hexOf(on.text) }
  }
  const { gradient: _g, isTextGradient: _t, color: _c, ...marks } = sentence // the sentence's underline or bold stays on the word
  const own = c.stops.length > 1 ? rgbOf(gradientAt(c.stops, 0.5)) : valueOf(c.stops[0], mode)
  const behind = mode === 'unknown' ? undefined : rgbOf(THEME[mode][style === 'reverse' ? 'text' : 'ground'] ?? '')
  const { inverse: _i, ...kept } = marks
  if (!own || !behind) return { ...kept, ...backgroundOf(c) }
  // Reversed, the sentence is on the terminal's own text colour, which may be greyer than the theme's: more of the colour there.
  const tint = toLab(tintOver(behind, own, style === 'reverse' ? 2 * TINT : TINT))
  const shaded = tint[0] + (shade === 'lighter' ? LIFT : shade === 'darker' ? -LIFT : 0)
  let block = fromLab([Math.max(0, Math.min(1, shaded)), tint[1], tint[2]])
  // A colour close to what is behind it (plain text, reversed) tints nothing: it steps away until it is seen.
  const away = toLab(behind)[0] >= 0.5 ? -1 : 1
  for (const times of [1, 1.5, 2, 3]) {
    if (contrast(block, behind) >= SEEN) break
    block = fromLab([Math.max(0, Math.min(1, shaded + away * LIFT * times)), tint[1], tint[2]])
  }
  // A mid-tone reads poorly under dark and light text alike: it moves off the text's lightness until the text reads.
  const text = rgbOf(textFor(block)) ?? [0, 0, 0]
  const fit = fitUnder(block, text)
  return { ...kept, backgroundColor: hexOf(fit), color: hexOf(text) }
}

/**
 * The style and colour in force. In 0.9.2 and before, `highlight` held
 * `reverse` or the background colour itself (`yellow`, `#f1fa8c/#282a36`):
 * such a value is still a background in that colour.
 */
export function highlightOf(highlight: string, colour: string): { style: HighlightStyle; colour: string } {
  const value = highlight.trim()
  const style = STYLES.find(name => name === value.toLowerCase())
  if (style) return { style, colour }
  return value ? { style: 'background', colour: value } : { style: 'reverse', colour }
}

/** A gradient's colour at `t`, 0 to 1, mixed between its nearest two stops. */
export function gradientAt(stops: string[], t: number): string {
  const rgbs = stops.map(rgbOf).filter((c): c is [number, number, number] => !!c)
  if (rgbs.length < 2) return stops[0] ?? ''
  const x = Math.max(0, Math.min(1, t)) * (rgbs.length - 1)
  const k = Math.min(rgbs.length - 2, Math.floor(x))
  const a = rgbs[k]!
  const b = rgbs[k + 1]!
  return hexOf(a.map((v, c) => v + ((b[c] ?? 0) - v) * (x - k)))
}

/** The Paint as Text props at `t` along the sentence, 0 to 1. */
export const paintAt = ({ gradient, hasTextPerColour, isTextGradient, lift, ...rest }: Paint, t: number, mode: ThemeMode = themeMode) => {
  if (!gradient) return rest
  const at = gradientAt(gradient, t)
  if (isTextGradient) return { ...rest, color: at }
  const rgb = rgbOf(at)
  if (lift && rgb) {
    const text = (hasTextPerColour ? undefined : valueOf(rest.color, mode)) ?? rgbOf(textFor(rgb)) ?? [0, 0, 0]
    const on = blockOn(rgb, text, lift)
    return { ...rest, backgroundColor: hexOf(on.block), color: hexOf(on.text) }
  }
  return { ...rest, backgroundColor: at, ...(hasTextPerColour && rgb ? { color: textFor(rgb) } : {}) }
}

/**
 * The look of a read in the message: the sentence's paint and, where the
 * word being heard is marked, the word's; `accent`, the colour itself, which
 * the marks beside the line take; what marks the line (`bar`, a bar in the
 * margin beside it; `box`, a frame around it); and whether the rest of the
 * message is dimmed while it is read.
 */
export type ReadLook = { paint: Paint; word?: Paint; accent: string; mark: 'none' | 'bar' | 'box'; dim: boolean }
const chosenHighlight = () => highlightOf(str('highlight', 'reverse'), str('highlightColor', 'accent'))
const wordMark = (): WordMark => WORD_MARKS.find(mark => mark === str('highlightWord', 'off')) ?? 'off'
const wordShade = (): Shade => SHADES.find(shade => shade === str('highlightWordShade', 'auto')) ?? 'auto'
const readLook = (): ReadLook => {
  const { style, colour } = chosenHighlight()
  const mark = str('highlightMark', 'none')
  const word = wordPaint(wordMark(), style, colour, themeMode, wordShade())
  return {
    paint: sentencePaint(style, colour),
    ...(word ? { word } : {}),
    accent: parseColour(colour).stops[0] ?? 'suggestion',
    mark: mark === 'bar' || mark === 'box' ? mark : 'none',
    dim: bool('dimRest', false),
  }
}

/**
 * The text after the line being read, cut so its indent survives. A markdown
 * block of its own starts every list at the left edge, so the indented lines
 * that follow (deeper items of the same list) come apart: each with the lines
 * under it, dedented, to be drawn at its indent. `rest` is the text from the
 * first unindented line on; each `gap` is 1 where a blank line came before.
 */
export function splitAfter(text: string): { parts: { indent: number; text: string; gap: number }[]; rest: string; restGap: number } {
  const lines = text.replace(/^\n/, '').split('\n')
  const blank = (l: string) => !/\S/.test(l)
  const indentOf = (l: string) => (l.match(/^[ \t]*/)?.[0] ?? '').replace(/\t/g, '    ').length
  const dedent = (l: string, n: number) => {
    let k = 0
    for (let col = 0; k < l.length && col < n && (l[k] === ' ' || l[k] === '\t'); k++) col += l[k] === '\t' ? 4 : 1
    return l.slice(k)
  }
  const parts: { indent: number; text: string; gap: number }[] = []
  const isCode = fencedLines(lines)
  let i = 0
  for (;;) {
    let blanks = 0
    while (i < lines.length && blank(lines[i] ?? '')) {
      i++
      blanks++
    }
    if (i >= lines.length) return { parts, rest: '', restGap: 0 }
    const indent = indentOf(lines[i] ?? '')
    if (indent === 0) return { parts, rest: lines.slice(i).join('\n'), restGap: blanks ? 1 : 0 }
    // The item and the lines under it: deeper ones, blank ones before deeper
    // ones, and every line of a code block begun under it, whatever its indent.
    let j = i + 1
    while (j < lines.length) {
      if (isCode[j] && isCode[j] === isCode[j - 1]) {
        j++
        continue
      }
      if (!blank(lines[j] ?? '')) {
        if (indentOf(lines[j] ?? '') <= indent) break
        j++
        continue
      }
      let k = j
      while (k < lines.length && blank(lines[k] ?? '')) k++
      if (k >= lines.length || indentOf(lines[k] ?? '') <= indent) break
      j = k
    }
    parts.push({ indent, text: lines.slice(i, j).map(l => dedent(l, indent)).join('\n'), gap: blanks ? 1 : 0 })
    i = j
  }
}

/**
 * For each line, the fenced code block it is in (the first is 1, the fences'
 * own lines included) or 0 outside one: backticks or tildes at any indent,
 * closed by a run of the same mark at least as long as the one that opened
 * it (so four backticks can hold three).
 */
export function fencedLines(lines: string[]): number[] {
  let open: { mark: string; length: number } | undefined
  let block = 0
  return lines.map(line => {
    const run = line.match(/^[ \t]*(`{3,}|~{3,})(.*)$/)
    if (!open) {
      if (!run?.[1]) return 0
      open = { mark: run[1].charAt(0), length: run[1].length }
      return ++block
    }
    if (run?.[1] && run[1].charAt(0) === open.mark && run[1].length >= open.length && !/\S/.test(run[2] ?? '')) open = undefined
    return block
  })
}

type Ui = Elements[RenderSurface]

/**
 * The frame around the line being read (`box`): its left side in the margin,
 * so the text stays where it was. It adds a row above and below the line.
 */
const boxFrame = (look: ReadLook) => (look.mark === 'box' ? { borderStyle: 'round', borderColor: look.accent, marginLeft: -1 } : {})

/**
 * Runs as Text pieces: each in its own style, those read on the paint (the
 * word being heard on its own; a gradient a character at a time, `t` giving
 * each one's place along it), the others dimmed where the look dims the rest. A web address is drawn as a
 * link holding its text: left as plain text, the terminal made it a link of
 * its own and dropped the background.
 */
function paintRuns({ Text, Link }: Ui, runs: InlineRun[], look: ReadLook, t: (k: number) => number): RenderElement[] {
  const hasGradient = !!(look.paint.gradient ?? look.word?.gradient)
  let k = 0
  return runs.map(r => {
    const own = { ...styleProps(r.style), ...(look.dim && !r.isRead ? { dimColor: true } : {}) }
    const paint = r.isWord && look.word ? look.word : look.paint
    const from = k
    if (r.isRead && hasGradient) k += graphemes(r.text).length
    const piece = !r.isRead ? (
      <Text {...own}>{r.text}</Text>
    ) : paint.gradient ? (
      <Text {...own}>
        {graphemes(r.text).map((ch, n) => (
          <Text {...paintAt(paint, t(from + n))}>{ch}</Text>
        ))}
      </Text>
    ) : (
      <Text {...own} {...paintAt(paint, 0)}>
        {r.text}
      </Text>
    )
    return r.href ? <Link href={r.href}>{piece}</Link> : piece
  })
}

/**
 * The mark beside the line being read (`bar`): a column of half blocks in the
 * message's left margin, as tall as the line, placed over the margin so
 * nothing moves. On a message's first row it covers the ● there.
 */
const markBar = ({ Box, Text }: Ui, look: ReadLook) =>
  look.mark === 'bar'
    ? [
        <Box position="absolute" top={0} left={-2} width={1} height="100%" overflow="hidden">
          <Text color={look.accent}>{Array.from({ length: 60 }, () => '▌').join('\n')}</Text>
        </Box>,
      ]
    : []

/**
 * The message while one of its sentences is heard, drawn by the mod: the
 * lines before and after stay markdown, and the lines being read are text
 * drawn as Claude Code's Markdown draws them (a heading's weight and
 * underline, a list's marker and checkbox, a quote's bar), with the sentence
 * on the highlight. Markdown has no background colour, so this is the one way
 * to paint one. Undefined where the line is in a code block, which only draws
 * right whole; a table has its own drawing.
 */
function drawRead($: $, e: MessageEvent, raw: string, at: { start: number; end: number }, lead: string, word?: { start: number; end: number }): RenderElement | undefined {
  const lineStart = raw.lastIndexOf('\n', at.start - 1) + 1
  const lineEnd = raw.indexOf('\n', at.end) < 0 ? raw.length : raw.indexOf('\n', at.end)
  const line = raw.slice(lineStart, lineEnd)
  const linesBefore = raw.slice(0, lineStart).split('\n').length - 1
  if (fencedLines(raw.split('\n'))[linesBefore]) return undefined
  if (/^\s*\|/.test(line)) return drawTable($, e, raw, at, lead, word)

  const ui = $.ui.resolve(e)
  const { Box, Text } = ui
  const look = readLook()
  const dim = look.dim ? { dimColor: true } : {}
  const room = (e.viewport?.columns ?? 100) - 4
  const before = raw.slice(0, lineStart).replace(/\s+$/, '')
  const after = splitAfter(raw.slice(lineEnd))
  const gapBefore = /\n\s*\n\s*$/.test(raw.slice(0, lineStart)) ? 1 : 0

  // The line's own markup, drawn as Claude Code draws it: a list marker (`-`
  // for any bullet) and a task's checkbox, a heading's weight (an h1 also
  // italic and underlined), a quote's dim bar and italics.
  const marker = line.match(/^(\s*)([-*+]|\d+[.)])\s+(\[[ xX]\]\s+)?/)
  const heading = marker ? null : line.match(/^(#{1,6})\s+/)
  const quote = marker || heading ? null : line.match(/^\s*>\s?/)
  const skipped = (marker?.[0] ?? heading?.[0] ?? quote?.[0] ?? '').length
  const depth = heading?.[1]?.length ?? 0
  const lineStyle = depth === 1 ? { weight: 'bold' as const, italic: true, underline: true } : depth > 1 ? { weight: 'bold' as const } : quote ? { italic: true } : {}
  const runs = inlineRuns(raw, lineStart + skipped, lineEnd, at, word)
  const readCount = runs.filter(r => r.isRead).reduce((n, r) => n + graphemes(r.text).length, 0)
  const pieces = paintRuns(ui, runs, look, k => (readCount > 1 ? k / (readCount - 1) : 0))

  // The marker in a column of its own, so a wrapped line hangs under the
  // text, not under the marker.
  const prefix = marker
    ? [
        <Box flexShrink={0}>
          <Text {...dim}>{`${marker[1]}${/\d/.test(marker[2] ?? '') ? marker[2] : '-'} ${marker[3] ? `${marker[3].trim()} ` : ''}`}</Text>
        </Box>,
      ]
    : quote
      ? [
          <Box flexShrink={0}>
            <Text dimColor>{'▎ '}</Text>
          </Box>,
        ]
      : []
  const frame = boxFrame(look)

  // marginTop: the engine draws each message with a blank row above it; without
  // it, a message being read sat flush against the one before until reading ended.
  return (
    <Box flexDirection="row" marginTop={1}>
      <Text>{lead}</Text>
      <Box flexDirection="column" flexGrow={1} flexShrink={1}>
        {before ? [markdownBlock(ui, before, look, room)] : []}
        <Box marginTop={before ? gapBefore : 0} {...frame}>
          {markBar(ui, look)}
          {prefix}
          <Box flexGrow={1} flexShrink={1}>
            <Text {...lineStyle}>{pieces}</Text>
          </Box>
        </Box>
        {after.parts.map(p => (
          <Box marginTop={p.gap} paddingLeft={p.indent}>
            {markdownBlock(ui, p.text, look, room - p.indent)}
          </Box>
        ))}
        {after.rest ? [<Box marginTop={after.restGap}>{markdownBlock(ui, after.rest, look, room)}</Box>] : []}
      </Box>
    </Box>
  )
}

const segmenter = typeof Intl !== 'undefined' && 'Segmenter' in Intl ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }) : undefined
/**
 * A string as the characters a person sees: a joined emoji (a family, a flag,
 * a skin tone) or a letter with its marks is one, never to be split.
 */
const graphemes = (text: string): string[] => (segmenter ? Array.from(segmenter.segment(text), g => g.segment) : [...text])

/**
 * Cells a string takes in the terminal. Wide CJK takes two; so does an emoji,
 * joined ones as one; a sign that draws as text (© ™ ▶ ⚠) takes one unless
 * its emoji form is asked for; marks, joiners and direction marks take none.
 */
const cellWidth = (text: string) => {
  let w = 0
  for (const g of graphemes(text)) {
    if (/\p{Emoji_Presentation}|\uFE0F/u.test(g)) {
      w += 2
      continue
    }
    for (const ch of g) {
      if (/[\p{M}\u200B-\u200F\u202A-\u202E\u2060-\u2069\uFE00-\uFE0E\uFEFF]/u.test(ch)) continue
      w += /[ᄀ-ᅟ⺀-꓏가-힣豈-﫿︰-﹏＀-｠￠-￦]/u.test(ch) ? 2 : 1
    }
  }
  return w
}

export type TableLayout = {
  widths: number[]
  aligns: ('left' | 'right' | 'center')[]
  /** Each row's cells as inline runs; the separator row is left out. */
  rows: { cells: InlineRun[][]; isHeader: boolean; isRead: boolean }[]
}

/**
 * A markdown table laid out to draw: its rows (header first), each cell's
 * inline runs, the columns' widths and alignments. `readLine` is the index,
 * among `lines`, of the row being read, and `word` where in that line the
 * word being heard is. Undefined if it isn't a table.
 */
export function layoutTable(lines: string[], readLine: number, word?: { start: number; end: number }): TableLayout | undefined {
  // A line's cells, each with where its text starts in the line.
  const cellsOf = (line: string) => {
    let body = line.trim()
    let at = line.length - line.trimStart().length
    if (body.startsWith('|')) {
      body = body.slice(1)
      at += 1
    }
    return body
      .replace(/(?<!\\)\|$/, '')
      .split(/(?<!\\)\|/)
      .map(part => {
        const cell = { text: part.trim().replace(/\\\|/g, '|'), at: at + part.length - part.trimStart().length, isEscaped: /\\\|/.test(part) }
        at += part.length + 1
        return cell
      })
  }
  const split = (line: string) => cellsOf(line).map(c => c.text)
  const sep = lines.findIndex(l => /^\s*\|?(\s*:?-+:?\s*\|)*\s*:?-+:?\s*\|?\s*$/.test(l))
  if (sep !== 1) return undefined
  const aligns = split(lines[1] ?? '').map(c => (c.startsWith(':') && c.endsWith(':') ? 'center' : c.endsWith(':') ? 'right' : 'left') as TableLayout['aligns'][number])
  const rows = lines
    .map((line, i) => ({ line, i }))
    .filter(({ i }) => i !== sep)
    .map(({ line, i }) => {
      const isRead = i === readLine
      const cells = cellsOf(line).map(({ text: c, at, isEscaped }) =>
        // The word in the cell's own places; a cell with an escaped pipe has lost count of them.
        inlineRuns(c, 0, c.length, isRead ? { start: 0, end: c.length } : { start: 0, end: 0 }, isRead && word && !isEscaped ? { start: word.start - at, end: word.end - at } : undefined),
      )
      return { cells, isHeader: i === 0, isRead }
    })
  const columns = Math.max(...rows.map(r => r.cells.length))
  const widths = Array.from({ length: columns }, (_, c) => Math.max(1, ...rows.map(r => cellWidth((r.cells[c] ?? []).map(x => x.text).join('')))))
  return { widths, aligns: Array.from({ length: columns }, (_, c) => aligns[c] ?? 'left'), rows }
}

/**
 * The columns' widths for a table to fit `room` cells, borders included, as
 * Claude Code fits its own: each column whole if all fit; else each at its
 * longest word, the rest shared by how much more each wants; else shrunk in
 * proportion, words broken. Undefined below two cells a column.
 */
export function fitColumns(table: TableLayout, room: number): number[] | undefined {
  const ideal = table.widths
  const n = ideal.length
  const avail = room - (3 * n + 1)
  const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0)
  if (sum(ideal) <= avail) return ideal
  if (avail < 2 * n) return undefined
  const longestWord = (c: number) => Math.max(1, ...table.rows.flatMap(r => (r.cells[c] ?? []).map(x => x.text).join('').split(/\s+/).map(cellWidth)))
  const least = ideal.map((w, c) => Math.min(w, longestWord(c)))
  // Hands out `extra` cells by `weights`, whole cells, the remainder to the largest shares.
  const share = (base: number[], extra: number, weights: number[]) => {
    const total = sum(weights) || 1
    const exact = weights.map(w => (extra * w) / total)
    const out = base.map((b, c) => b + Math.floor(exact[c] ?? 0))
    const order = exact.map((x, c) => [x - Math.floor(x), c] as const).sort((a, b) => b[0] - a[0])
    for (let k = 0, left = avail - sum(out); left > 0; k++, left--) out[order[k % n]![1]]!++
    return out
  }
  if (sum(least) <= avail) return share(least, avail - sum(least), ideal.map((w, c) => w - least[c]!))
  return share(least.map(() => 2), avail - 2 * n, least.map(w => Math.max(0, w - 2)))
}

/**
 * A cell's runs wrapped to `width` cells: lines of runs, broken between
 * words, and inside a word only where the word alone is wider. At least one line.
 */
export function wrapRuns(runs: InlineRun[], width: number): InlineRun[][] {
  type Ch = { ch: string; run: number; w: number }
  const words: { gap?: Ch; chars: Ch[] }[] = []
  let gap: Ch | undefined
  let word: Ch[] = []
  const flush = () => {
    if (word.length) words.push({ ...(gap ? { gap } : {}), chars: word })
    word = []
    gap = undefined
  }
  runs.forEach((r, run) => {
    for (const ch of graphemes(r.text)) {
      if (/^\s+$/.test(ch)) {
        if (word.length) flush()
        gap = { ch: ' ', run, w: 1 }
      } else word.push({ ch, run, w: cellWidth(ch) })
    }
  })
  flush()
  const lines: Ch[][] = [[]]
  const widthOf = (xs: Ch[]) => xs.reduce((a, x) => a + x.w, 0)
  for (const { gap: g, chars } of words) {
    let line = lines[lines.length - 1]!
    const fits = widthOf(line) + (line.length && g ? 1 : 0) + widthOf(chars) <= width
    if (fits) {
      if (line.length && g) line.push(g)
      line.push(...chars)
      continue
    }
    if (line.length) lines.push((line = []))
    for (const ch of chars) {
      if (line.length && widthOf(line) + ch.w > width) lines.push((line = []))
      line.push(ch)
    }
  }
  // Back to runs: neighbouring characters of one run join again.
  return lines.map(line => {
    const out: { run: number; text: string }[] = []
    for (const x of line) {
      const last = out[out.length - 1]
      if (last?.run === x.run) last.text += x.ch
      else out.push({ run: x.run, text: x.ch })
    }
    return out.map(({ run, text }) => ({ ...runs[run]!, text }))
  })
}

/**
 * A message whose sentence being heard is a table row, drawn by the mod: the
 * table in Claude Code's box-drawing style (a rule between every row), the row
 * being read on the highlight's background, the text around it markdown. Claude Code draws its
 * own tables, which take no background. A table wider than the conversation's
 * column wraps its cells' text inside narrower columns, as Claude Code's does.
 * Undefined where not even that fits, which leaves Claude Code's table with
 * the row in bold.
 */
function drawTable($: $, e: MessageEvent, raw: string, at: { start: number; end: number }, lead: string, word?: { start: number; end: number }): RenderElement | undefined {
  // The table: the run of `|` lines around the sentence.
  const starts = [0, ...[...raw.matchAll(/\n/g)].map(m => (m.index ?? 0) + 1)]
  const lineOf = (pos: number) => starts.findLastIndex(st => st <= pos)
  const lineText = (i: number) => raw.slice(starts[i] ?? raw.length, (starts[i + 1] ?? raw.length + 1) - 1)
  const isRow = (i: number) => i >= 0 && i < starts.length && /^\s*\|/.test(lineText(i))
  const at0 = lineOf(at.start)
  let first = at0
  let last = at0
  while (isRow(first - 1)) first--
  while (isRow(last + 1)) last++
  const lines = Array.from({ length: last - first + 1 }, (_, k) => lineText(first + k))
  const rowStart = starts[at0] ?? 0
  const table = layoutTable(lines, at0 - first, word && { start: word.start - rowStart, end: word.end - rowStart })
  if (!table) return undefined
  // The conversation's column (only that, beside a docked pane), less the
  // lead and a margin at the right.
  const widths = fitColumns(table, (e.viewport?.columns ?? 100) - 4)
  if (!widths) return undefined

  const ui = $.ui.resolve(e)
  const { Box, Text } = ui
  const look = readLook()
  const tableStart = starts[first] ?? 0
  const tableEnd = (starts[last + 1] ?? raw.length + 1) - 1
  const before = raw.slice(0, tableStart).replace(/\s+$/, '')
  const after = raw.slice(tableEnd).replace(/^\s+/, '')
  const room = (e.viewport?.columns ?? 100) - 4
  return (
    <Box flexDirection="row" marginTop={1}>
      <Text>{lead}</Text>
      <Box flexDirection="column" flexGrow={1} flexShrink={1}>
        {before ? [markdownBlock(ui, before, look, room)] : []}
        <Box flexDirection="column" marginTop={before ? 1 : 0}>
          {tableGrid(ui, table, widths, look)}
        </Box>
        {after ? [<Box marginTop={1}>{markdownBlock(ui, after, look, room)}</Box>] : []}
      </Box>
    </Box>
  )
}

/**
 * A table drawn by the mod in Claude Code's box-drawing style: a rule between
 * every row, the header's cells centred. The row being read is on the
 * highlight, a gradient running across the table; with `box`, the rules next
 * to it are in the highlight's colour, so it is framed without leaving the
 * grid; the other rows are dim where the look dims the rest.
 */
function tableGrid(ui: Ui, table: TableLayout, widths: number[], look: ReadLook): RenderElement[] {
  const { Box, Text } = ui
  const dim = look.dim ? { dimColor: true } : {}
  const accent = look.accent
  const isBoxed = look.mark === 'box'
  const rule = (l: string, m: string, r: string, isFrame = false) => (
    <Text {...(isFrame ? { color: accent } : dim)}>{l + widths.map(w => '─'.repeat(w + 2)).join(m) + r}</Text>
  )
  const inner = widths.reduce((a, w) => a + w + 3, 0) - 1 // a line's width inside its outer bars
  // A row is as many lines as its tallest cell wraps to; the row being read is
  // on the highlight in all of them.
  const row = (r: TableLayout['rows'][number]) => {
    const cells = widths.map((w, c) => wrapRuns(r.cells[c] ?? [], w))
    const height = Math.max(1, ...cells.map(l => l.length))
    const bar = <Text {...(r.isRead && isBoxed ? { color: accent } : r.isRead ? {} : dim)}>{'│'}</Text>
    const lines = Array.from({ length: height }, (_, k) => {
      let x = 0
      const at = (n: number) => {
        const from = x
        x += n
        return (i: number) => (inner > 1 ? (from + i) / (inner - 1) : 0)
      }
      // Padding is read text too: a row of spaces on the paint.
      const pad = (n: number) => paintRuns(ui, n > 0 ? [{ text: ' '.repeat(n), style: {}, isRead: r.isRead }] : [], look, at(n))
      return (
        <Text wrap="truncate-end">
          {bar}
          {widths.map((w, c) => {
            const runs = cells[c]?.[k] ?? []
            const gap = w - cellWidth(runs.map(u => u.text).join(''))
            // Claude Code centres the header's cells and draws them regular.
            const align = r.isHeader ? 'center' : (table.aligns[c] ?? 'left')
            const left = align === 'right' ? gap : align === 'center' ? Math.floor(gap / 2) : 0
            const front = pad(left + 1)
            const text = paintRuns(ui, runs, look, at(runs.reduce((n, u) => n + graphemes(u.text).length, 0)))
            const tail = pad(gap - left + 1)
            x += 1 // the bar after the cell
            return (
              <Text>
                {front}
                {text}
                {tail}
                {bar}
              </Text>
            )
          })}
        </Text>
      )
    })
    return r.isRead && look.mark === 'bar'
      ? [
          <Box flexDirection="column">
            {markBar(ui, look)}
            {lines}
          </Box>,
        ]
      : lines
  }
  const readAt = table.rows.findIndex(r => r.isRead)
  return [
    rule('┌', '┬', '┐', isBoxed && readAt === 0),
    ...table.rows.flatMap((r, i) => (i < table.rows.length - 1 ? [...row(r), rule('├', '┼', '┤', isBoxed && (readAt === i || readAt === i + 1))] : row(r))),
    rule('└', '┴', '┘', isBoxed && readAt === table.rows.length - 1),
  ]
}

/**
 * Markdown around the lines being read: Claude Code's own drawing, dim where
 * the look dims the rest. Its Markdown dims everything but a table, so then
 * each table in it is drawn by the mod, dim, to `room` cells.
 */
function markdownBlock(ui: Ui, text: string, look: ReadLook, room: number): RenderElement {
  const { Box, Markdown } = ui
  if (!look.dim) return <Markdown text={text} />
  // Split into runs of table lines and the rest, code blocks left whole.
  const blocks: { lines: string[]; isTable: boolean }[] = []
  const lines = text.split('\n')
  const isCode = fencedLines(lines)
  lines.forEach((line, k) => {
    const isTable = !isCode[k] && /^\s*\|/.test(line)
    const last = blocks[blocks.length - 1]
    if (last && last.isTable === isTable) last.lines.push(line)
    else blocks.push({ lines: [line], isTable })
  })
  const parts = blocks.flatMap(b => {
    const table = b.isTable ? layoutTable(b.lines, -1) : undefined
    const widths = table && fitColumns(table, room)
    if (table && widths) return [tableGrid(ui, table, widths, look)]
    const md = b.lines.join('\n').replace(/^\s+|\s+$/g, '')
    return md ? [[<Markdown text={md} dimColor />]] : []
  })
  return (
    <Box flexDirection="column" rowGap={1}>
      {parts.map(p => (
        <Box flexDirection="column">{p}</Box>
      ))}
    </Box>
  )
}

// ------------------------------------------------------------ drawing
//
// Symbols are text-only ones (‖ « » ▶ ■): ⏸ ⏮ ⏭ default to emoji and a
// terminal may draw them as colour icons.
//
// A child left out is an empty list, never `cond && <X/>`: the `false` that
// leaves behind still takes a row on the terminal.

/**
 * What a message carries besides its text: \`below\`, a row under it (the
 * buttons, and its progress while it's read, with \`buttons: always\`);
 * \`overlay\`, the buttons over its top-right corner while the pointer is on
 * it (\`buttons: hover\`); and \`gutter\`, the player's icon at its right,
 * which shows them while the pointer is on the icon alone (\`buttons: glyph\`).
 */
type MessageExtras = { below: RenderElement | null; gutter: RenderElement | null; overlay: RenderElement | null }

/** The speed's buttons, keyed after `prefix`, with its figure between them where one is given. */
function speedButtons($: $, { Box, Text, Button }: Ui, prefix: string, figure?: string): RenderElement[] {
  return [
    <Button key={`${prefix}slower`} label={btn('slower')} onPress={() => setSpeed($, { by: -SPEED_STEP })} />,
    ...(figure
      ? [
          <Box flexShrink={0}>
            <Text dimColor>{figure}</Text>
          </Box>,
        ]
      : []),
    <Button key={`${prefix}faster`} label={btn('faster')} onPress={() => setSpeed($, { by: SPEED_STEP })} />,
  ]
}

/** Cells a row of parts takes, one between each. */
const widthOf = (parts: number[]) => parts.reduce((sum, n) => sum + n, 0) + Math.max(0, parts.length - 1)
/** A button's cells: `[ label ]`. */
const buttonWidth = (label: string) => cellWidth(label) + 4

/** The main voice as heard: the one chosen, or what `auto` picks on this machine. */
async function mainVoice($: $, s: ReadAlongSettings) {
  const chosen = s.voices.main ?? 'auto'
  return chosen === 'auto' ? ((await read($, machine))?.auto ?? 'auto') : chosen
}

async function messageRow($: $, e: MessageEvent, text: string, key: string, label: string): Promise<MessageExtras> {
  const { Box, Text, Button } = $.ui.resolve(e)
  const s = await settings($)
  const at = await read($, cursor)
  const id = e.requestId
  const isThis = at !== null && at.key === key
  const status = isThis ? await read($, now) : null // only the message being read follows the clock
  const isPlaying = status !== null && (status.state === 'playing' || status.state === 'loading')
  const form = buttons(e.surface)
  const voice = voiceName(await mainVoice($, s))
  const figure = `${s.speed}×`
  const time = status !== null ? `${icon(stateOf(status))} ${clock(status.position)}/${clock(status.total)}` : ''

  // At the corner the buttons have no row of their own to wrap into: where
  // the column is short of room they give up the time, then the speed, then
  // the voice, so play and stop stay in sight. The phone's row has its own room.
  const isCorner = e.surface !== 'mobile'
  // The glyph's buttons sit left of its three-cell gutter; only the corner that stays carries the time.
  const room = (e.viewport?.columns ?? 80) - 2 - (form === 'glyph' ? 3 : 0)
  const core = [btn('play'), btn('restart'), ...(isThis ? [btn('stop')] : [])].map(buttonWidth)
  let hasTime = time !== '' && form === 'always'
  let hasSpeed = true
  let hasVoice = true
  const need = () => widthOf([...(hasTime ? [cellWidth(time)] : []), ...core, ...(hasSpeed ? [5, cellWidth(figure), 5] : []), ...(hasVoice ? [buttonWidth(voice)] : [])])
  if (isCorner) {
    if (need() > room) hasTime = false
    if (need() > room) hasSpeed = false
    if (need() > room) hasVoice = false
  }

  const controls = (
    <Box key={`${id}-controls`} columnGap={1} flexWrap="nowrap" flexShrink={0}>
      <Button key={`${id}-play`} label={isPlaying ? btn('pause') : btn('play')} onPress={() => (isThis ? control($, 'toggle') : speak($, text, key, label, 'now'))} />
      <Button key={`${id}-restart`} label={btn('restart')} onPress={() => (isThis ? control($, 'restart') : speak($, text, key, label, 'now'))} />
      {isThis ? [<Button key={`${id}-stop`} label={btn('stop')} onPress={() => control($, 'stop')} />] : []}
      {hasSpeed ? speedButtons($, $.ui.resolve(e), `${id}-`, figure) : []}
      {hasVoice ? [<Button key={`${id}-voice`} label={voice} onPress={() => nextVoice($)} />] : []}
    </Box>
  )

  // `always`: the buttons stay at the message's top-right corner, where
  // `hover` shows them, with the read's time on the message being read. A
  // reply starts with a blank line, which is where they sit. The phone lays
  // nothing over a message (its `buttons` is `always` or `off`), so there
  // they are a row under it.
  const isTop = form === 'always' && isCorner
  // On the message's first row in view: its top while that shows, else the window's.
  const top = e.props.onScreen?.first ?? 0
  const isUnder = !isCorner && (form === 'always' || status !== null)

  // `hover`: the buttons over that corner while the pointer is anywhere on
  // the message. They can flash as messages scroll under a resting pointer;
  // `glyph` avoids that by hovering an icon alone.
  const overlay =
    form === 'hover' ? (
      <Box position="absolute" top={top} right={0} display="none" hover={{ display: 'flex' }} backgroundColor={overlayGround()}>
        {controls}
      </Box>
    ) : isTop ? (
      <Box position="absolute" top={top} right={0} columnGap={1} flexWrap="nowrap" backgroundColor={overlayGround()}>
        {hasTime ? [<Text color="cyan">{time}</Text>] : []}
        {controls}
      </Box>
    ) : null
  // `glyph`: the player's own icon at the message's right, in colour so it is
  // found at a glance; the buttons show while the pointer is on it.
  const gutter =
    form === 'glyph' ? (
      <Box key={`ra-${id}-gutter`} width={3} flexShrink={0}>
        <Text color={isThis ? 'cyan' : 'magenta'} weight="bold">
          {` ${icon('idle')} `}
        </Text>
        <Box position="absolute" top={0} right={3} display="none" hover={{ display: 'flex' }} backgroundColor={overlayGround()}>
          {controls}
        </Box>
      </Box>
    ) : null

  if (status !== null && isUnder) {
    // The phone's row: the buttons keep their width; the bar takes what the
    // column leaves, and goes where that is under four cells, so the row never wraps.
    const taken = 13 + 6 * 6 + `${s.speed}×`.length + voice.length + 4
    const width = Math.min(24, (e.viewport?.columns ?? 80) - taken - 2)
    const fraction = status.total ? (status.position ?? 0) / status.total : 0
    const progress = (
      <Box columnGap={1} flexWrap="nowrap">
        <Text color="cyan" wrap="truncate-end">
          {icon(stateOf(status))} {clock(status.position)}
          {width >= 4 ? ` ${bar(fraction, width)} ` : '/'}
          {clock(status.total)}
        </Text>
        {controls}
      </Box>
    )
    return { below: progress, gutter, overlay }
  }
  return { below: form === 'always' && !isTop ? controls : null, gutter, overlay }
}

function wrap($: $, e: MessageEvent, inner: RenderElement, { below, gutter, overlay }: MessageExtras): RenderElement {
  if (below === null && gutter === null && overlay === null) return inner
  const { Box } = $.ui.resolve(e)
  if (overlay !== null) {
    // Keyed, so the whole message is the hover's scope.
    return (
      <Box key={`ra-${e.requestId}`} flexDirection="column">
        {inner}
        {below ? [below] : []}
        {overlay}
      </Box>
    )
  }
  return (
    <Box flexDirection="row">
      <Box flexDirection="column" flexGrow={1} flexShrink={1}>
        {inner}
        {below ? [below] : []}
      </Box>
      {gutter ? [gutter] : []}
    </Box>
  )
}

/**
 * A message as it draws while one of its sentences is heard: the mod's own
 * drawing with the sentence highlighted, else the engine's with it in bold.
 */
async function drawMessage($: $, e: MessageEvent, raw: string, key: string, lead: string, next: (e: MessageEvent) => Promise<RenderElement>) {
  const at = await read($, cursor)
  if (at === null || at.key !== key || !at.text) return next(e)
  const where = findSentence(raw, at.text)
  if (where) drawnKey = key
  // Only the row being read asks for the word, so only it redraws with each one.
  const heard = where && wordMark() !== 'off' ? await read($, heardWord) : null
  const word = where && heard && heard.key === key && heard.text === at.text ? findWord(where, heard) : undefined
  const own = where && drawRead($, e, raw, where, lead, word)
  if (own) return own
  const marked = markSentence(raw, at.text)
  return next(marked ? ({ ...e, props: { ...e.props, text: marked } } as MessageEvent) : e)
}

/**
 * The player's row above the prompt: idle, the voice, the speed and what
 * starts a read or opens the settings; while a read plays, its progress and
 * controls. Its buttons carry the hotkeys.
 */
// Indented one column with two spaces after the icon, as token-weather's line
// is, so the two rows' icons and first words line up.
async function playerRow($: $, e: RenderInput<'AbovePrompt'>, cols: number): Promise<RenderElement> {
  const ui = $.ui.resolve(e)
  const { Box, Text, Button } = ui
  const status = await read($, now)
  const s = await settings($)
  const figure = `${status?.speed ?? s.speed}×`

  if (status === null) {
    const voice = voiceName(await mainVoice($, s))
    const auto = s.autoReadReplies === 'off' && !s.autoReadMine ? 'auto-read off' : `auto-read ${[s.autoReadReplies !== 'off' ? `replies (${s.autoReadReplies})` : '', s.autoReadMine ? 'mine' : ''].filter(Boolean).join(' + ')}`
    // A row that wraps pushes the transcript: where it is short of room the
    // note on auto-read goes first, then the speed's figure, then its buttons.
    let hasNote = true
    let hasFigure = true
    let hasSpeed = true
    const need = () => 2 + widthOf([2, cellWidth(voice), ...(hasSpeed ? [5, ...(hasFigure ? [cellWidth(figure)] : []), 5] : []), ...(hasNote ? [cellWidth(auto)] : []), buttonWidth('▶ last reply'), buttonWidth('settings')])
    if (need() > cols) hasNote = false
    if (need() > cols) hasFigure = false
    if (need() > cols) hasSpeed = false
    return (
      <Box columnGap={1} flexWrap="nowrap" paddingX={1}>
        <Text color="magenta" weight="bold">
          {icon('idle')}
          {' '}
        </Text>
        <Button key="voice" plain label={voice} onPress={() => nextVoice($)}>
          <Text color="magenta" weight="bold" wrap="truncate-end">
            {voice}
          </Text>
        </Button>
        {hasSpeed ? speedButtons($, ui, '', hasFigure ? figure : undefined) : []}
        {hasNote ? [<Text dimColor wrap="truncate-end">{auto}</Text>] : []}
        <Button key="last" hotkey="r" label="▶ last reply" onPress={() => readLast($)} />
        <Button key="settings" hotkey="o" label="settings" onPress={() => openPane($)} />
      </Box>
    )
  }

  const isPaused = status.state === 'paused'
  const fraction = status.total ? (status.position ?? 0) / status.total : 0
  const where = status.sentences ? ` ${(status.sentence ?? 0) + 1}/${status.sentences}` : ''
  const queued = status.queue ? ` +${status.queue}` : ''
  const voice = voiceName(status.voice ?? (await mainVoice($, s)))
  // Laid out like token-weather's line: icon and voice name in bold colour
  // (where "Showers" sits), then the details. The name is the voice button.
  // Everything but the bar has a fixed width; the bar takes what is left, so the row never wraps.
  const full = 1 + 3 + cellWidth(voice) + 2 + 12 + where.length + queued.length + 6 * 6 + 2
  // A row that wraps pushes the transcript: where it is short of room the
  // speed's figure goes first, then its buttons, before the bar is squeezed.
  const hasSpeed = cols >= full + 4
  const base = hasSpeed ? full : full - 2 * 6
  const hasFigure = hasSpeed && cols >= base + figure.length + 1 + 8
  const fixed = base + (hasFigure ? figure.length + 1 : 0)
  const width = Math.max(4, Math.min(40, cols - fixed))
  return (
    <Box flexWrap="nowrap" paddingX={1}>
      <Text color="cyan" weight="bold">
        {icon(stateOf(status))}
        {'  '}
      </Text>
      <Button key="voice" plain label={voice} onPress={() => nextVoice($)}>
        <Text color="cyan" weight="bold">
          {voice}
        </Text>
      </Button>
      <Box columnGap={1} marginLeft={2} flexWrap="nowrap">
        <Text color="cyan" wrap="truncate-end">
          {clock(status.position)} {bar(fraction, width)} {clock(status.total)}
          <Text dimColor>
            {where}
            {queued}
          </Text>
        </Text>
        <Button key="toggle" hotkey="p" label={isPaused ? btn('play') : btn('pause')} onPress={() => control($, 'toggle')} />
        <Button key="stop" hotkey="s" label={btn('stop')} onPress={() => control($, 'stop')} />
        <Button key="back" hotkey="b" label={btn('back')} onPress={() => control($, 'back')} />
        <Button key="forward" hotkey="n" label={btn('forward')} onPress={() => control($, status.queue ? 'skip' : 'forward')} />
        {hasSpeed ? speedButtons($, ui, '', hasFigure ? figure : undefined) : []}
      </Box>
    </Box>
  )
}

/** Auto-read in a word or two: which replies, and `+me` with one's own messages. */
const autoNote = (s: ReadAlongSettings) => (s.autoReadReplies === 'off' ? (s.autoReadMine ? 'me' : 'off') : `${s.autoReadReplies}${s.autoReadMine ? '+me' : ''}`)
const AUTO_NEXT: Record<string, string> = { off: 'final', final: 'all', all: 'off' }
/** Takes the next of auto-read's off, final and all, worked out when the press lands. */
async function nextAuto($: $) {
  const base = defaults()
  await update($, current, s => ({ ...(s ?? {}), autoReadReplies: AUTO_NEXT[knownChoices(s, base).autoReadReplies ?? base.autoReadReplies] ?? 'off' }), { lasts: 'transcript' })
}
/** The settings' glyph: a cog. */
const COG = { nerd: '\u{F0493}', text: '⚙' } as const
/**
 * Cells of the conversation's column the hint line keeps for itself (its
 * hint and pills); the player at its end takes no more than the rest.
 */
const HINT_ROOM = 24

/**
 * The player at the right end of the line under the prompt, kept short:
 * the footer's own mode labels first (another mod's there too), then, idle,
 * the voice (a press takes the next), the speed, auto-read (a press takes
 * the next of off, final and all), play last reply and the settings; while
 * a read plays, its time and its controls. The line is shared with the hint
 * and its pills, so there is no bar and no word where a glyph will do, and
 * where it is short of room auto-read goes first, then the speed's figure,
 * then its buttons.
 */
async function compactPlayer($: $, e: RenderInput<'SessionMode'>, next: (e: RenderInput<'SessionMode'>) => Promise<RenderElement>): Promise<RenderElement> {
  const ui = $.ui.resolve(e)
  const { Box, Text, Button } = ui
  const status = await read($, now)
  const s = await settings($)
  const hasKeys = !shows('band') || hidesBand()
  const key = (hotkey: string) => (hasKeys ? { hotkey } : {})
  const labels = e.props.modes.join(' & ')
  const modes = [await next(e), ...(labels ? [<Text dimColor>·</Text>] : [])]
  const figure = `${status?.speed ?? s.speed}×`
  const voice = voiceName(await mainVoice($, s))
  const room = (e.viewport?.columns ?? 80) - HINT_ROOM
  const cog = <Button key="hint-settings" {...key('o')} label={COG[icons()]} onPress={() => openPane($)} />

  let hasAuto = status === null
  let hasFigure = true
  let hasSpeed = true
  const time = status !== null ? `${icon(stateOf(status))} ${clock(status.position)}/${clock(status.total)}` : ''
  const ahead = labels ? [cellWidth(labels) + 2] : []
  const need = () =>
    widthOf([
      ...ahead,
      ...(status === null ? [2 + cellWidth(voice)] : [cellWidth(time), 5, 5, 5, 5]),
      ...(hasSpeed ? [5, ...(hasFigure ? [cellWidth(figure)] : []), 5] : []),
      ...(hasAuto ? [2 + cellWidth(autoNote(s))] : []),
      ...(status === null ? [5] : []),
      5,
    ])
  if (need() > room) hasAuto = false
  if (need() > room) hasFigure = false
  if (need() > room) hasSpeed = false
  const speed = hasSpeed ? speedButtons($, ui, 'hint-', hasFigure ? figure : undefined) : []

  if (status === null) {
    return (
      <Box columnGap={1} flexWrap="nowrap">
        {modes}
        <Button key="hint-voice" plain label={voice} onPress={() => nextVoice($)}>
          <Text color="magenta" wrap="truncate-end">
            {icon('idle')} {voice}
          </Text>
        </Button>
        {speed}
        {hasAuto
          ? [
              <Button key="hint-auto" plain label={`auto-read ${autoNote(s)}`} onPress={() => nextAuto($)}>
                <Text dimColor>⟳ {autoNote(s)}</Text>
              </Button>,
            ]
          : []}
        <Button key="hint-last" {...key('r')} label={btn('play')} onPress={() => readLast($)} />
        {cog}
      </Box>
    )
  }
  return (
    <Box columnGap={1} flexWrap="nowrap">
      {modes}
      <Text color="cyan">{time}</Text>
      <Button key="hint-toggle" {...key('p')} label={status.state === 'paused' ? btn('play') : btn('pause')} onPress={() => control($, 'toggle')} />
      <Button key="hint-stop" {...key('s')} label={btn('stop')} onPress={() => control($, 'stop')} />
      <Button key="hint-back" {...key('b')} label={btn('back')} onPress={() => control($, 'back')} />
      <Button key="hint-forward" {...key('n')} label={btn('forward')} onPress={() => control($, status.queue ? 'skip' : 'forward')} />
      {speed}
      {cog}
    </Box>
  )
}

/** The installed voices a group can use: its languages', `main` taking the main language's. */
function voicesFor(all: ReadAlongVoice[], group: string, info: ReadAlongInfo | null) {
  const langs = group === 'main' ? [info?.mainLanguage ?? 'en'] : (info?.groupLangs?.[group] ?? [group])
  return all.filter(v => langs.includes(v.lang.toLowerCase().split(/[-_]/)[0] ?? ''))
}

const HELP = [
  '/read-along                 the settings',
  '/read-along read            read the last reply',
  '/read-along stop | pause',
  '/read-along speed 1.5',
  '/read-along voice NAME      the main voice; voice ja NAME for Japanese, and so on',
  '/read-along voices [GROUP]  list the installed voices',
  '/read-along auto replies off|final|all, auto mine on|off, auto thinking on|off',
  '/read-along words on|off    say numbers and symbols as words (asks Claude Haiku first)',
  '/read-along highlight STYLE [COLOUR]  background|underline|bold|reverse|none, and a colour: marker, #7d1010/#ffffff',
  "/read-along save            make this session's choices the defaults",
  "/read-along reset           this session's choices back to the saved defaults (asks first)",
  "/read-along reset defaults  the saved settings back to the plugin's own (asks first)",
  '/read-along doctor          what works on this machine, and what to install',
  '/read-along setup           ask Claude to install the voices',
  '/read-along restart         restart the speech service',
  '',
  'While something is read: ctrl+x p pauses and resumes, ctrl+x s stops.',
].join('\n')

export const register: Register = (on, options) => {
  opt = options as Options

  // ------------------------------------------------------------ events

  on('session.start', async ($, e, next) => {
    sessionFolder = e.cwd ?? ''
    await $.command.register({
      name: 'read-along',
      description: 'Read-along: open its settings, or read | stop | pause | speed N | voice NAME | voices | auto … | words on|off | highlight STYLE [COLOUR] | save | reset | doctor | setup | restart | help',
      argumentHint: '[read|stop|pause|speed N|voice NAME|voices|auto …|words on|off|highlight STYLE [COLOUR]|save|reset [defaults]|doctor|setup|restart|help]',
      immediate: true, // `/read-along stop` typed while Claude answers runs then, not after the turn
    })
    ticker?.cancel()
    ticker = $.clock.every(400, () => tick($))
    wordTicker?.cancel()
    wordTicker = $.clock.every(WORD_EVERY, () => wordTick($))
    void loadOwnColour($)
    void loadMode($)
    checkBandSoon()
    $.ui.status(undefined) // read-along pins no status line; clear one an older version left
    // Start the service and load the voices now, so the first read starts at once.
    void (async () => {
      try {
        const s = await settings($)
        await call($, '/warm', { voices: s.voices })
        await loadInfo($)
      } catch {
        // the first read reports it
      }
    })()
    return next(e)
  })

  on('prompt.submit', async ($, e, next) => {
    const entered = await next(e)
    const isTyped = (e.origin.kind === 'composer' || e.origin.kind === 'bridge') && e.command === undefined && !e.isMeta
    if (isTyped && (await settings($)).autoReadMine) {
      await speak($, e.text, messageKey('u', e.text), 'your message', 'now')
    }
    return entered
  }).catch(($, e, next) => next(e)) // reading never holds up a prompt

  on('turn.complete', async ($, e, next) => {
    const done = await next(e)
    if (e.agentId === undefined) checkBandSoon() // a turn can bring another mod's band (replay-theater's after edits)
    if (e.agentId === undefined && e.reason === 'answer' && (await settings($)).autoReadReplies === 'final') {
      await speak($, e.answer, messageKey('a', e.answer), 'reply', 'queue')
    }
    return done
  })

  // `all`: read each text block of a model step as soon as the block ends,
  // the short updates written just before a tool call included. Waiting for
  // the whole step read an update only once its tool call had streamed in,
  // which for a long command or file came a minute late, and never for a
  // step cut short. (Those updates never reach the transcript as their own
  // rows, so listening to session.append missed them.)
  //
  // With `readThinking`, the thinking blocks too: some setups show thinking as
  // short updates in the transcript, so a step can show only thinking before
  // its tool call. Off by default, as a mod can't tell whether it's shown.
  on('turn.step', async function* ($, e, next) {
    const s = await settings($)
    if (e.agentId !== undefined || s.autoReadReplies !== 'all') return yield* next(e)
    let block: number | undefined
    let text = ''
    const flush = async () => {
      if (text.trim()) await speak($, text, messageKey('a', text), 'reply', 'queue')
      block = undefined
      text = ''
    }
    for await (const chunk of next(e)) {
      if (chunk.kind === 'text' || (chunk.kind === 'thinking' && s.readThinking)) {
        if (block !== undefined && chunk.index !== block) await flush()
        block = chunk.index
        text += chunk.text
      } else if (chunk.kind === 'tool' || chunk.kind === 'stop' || chunk.kind === 'thinking') {
        await flush()
      }
      yield chunk
    }
    await flush()
  })

  on('command.run', { command: 'read-along' }, async ($, e) => {
    const [verb = ''] = e.args.trim().split(/\s+/).filter(Boolean)
    const answer = await runCommand($, e.args)
    // What the command says is for the person: it stays out of what the model
    // reads, but for the doctor's report and the setup, which Claude helps with.
    return verb === 'doctor' || verb === 'setup' ? answer : { ...answer, isTextDisplayOnly: true as const }
  }).catch(($, e, next) => ({ text: `Read-along: ${next.error.message || 'that failed'}. Try /read-along doctor.`, isTextDisplayOnly: true as const }))

  // ------------------------------------------------------------ drawing

  // Keys that work anywhere in the terminal, not only in the focused band:
  // ctrl+x p pauses or resumes, ctrl+x s stops. They're taken only while
  // something is read. A key waits on this hook (50 ms at most), so the
  // service is told after the key is taken, not before.
  on('ui.key', { key: ['ctrl+x p', 'ctrl+x s'], plugin: '*' }, async ($, e, next) => {
    if ((await read($, now)) === null) return next(e)
    void control($, e.key === 'ctrl+x p' ? 'toggle' : 'stop')
    return {}
  })

  // With sayWaiting on, a permission prompt or a question is said aloud, once
  // each time one opens, cutting into anything being read. Off by default:
  // another mod may alert for it already.
  on('session.state', async ($, e, next) => {
    const waitsFor = e.status === 'waiting' && (e.waitingFor === 'permission prompt' || e.waitingFor === 'input needed') ? e.waitingFor : ''
    const s = await settings($)
    // Answered: the prompt is over, so no later notice names it; a notice
    // still waiting, or queued behind another, is no longer true and is withdrawn.
    if (wasWaiting === 'permission prompt' && waitsFor !== wasWaiting && lastAsk) lastAsk.isUsed = true
    if (wasWaiting && waitsFor !== wasWaiting && waitingNotice) {
      const said = waitingNotice
      const key = waitingKey
      waitingNotice = undefined
      askWait?.drop()
      askWait = undefined
      void said.then(() => call($, '/control', { action: 'drop', key })).then(status => show($, status), () => undefined)
    }
    if (waitsFor && waitsFor !== wasWaiting && s.sayWaiting) {
      waitingKey = `${WAITING}:${++waitingCount}`
      const isQuestion = waitsFor === 'input needed'
      // A permission prompt's drawing says what it asks; it may come just
      // before or just after this, so the notice waits for it a moment.
      let isDue = true
      let go = () => {}
      const drawn = new Promise<void>(resolve => (go = resolve))
      const timer = isQuestion || (lastAsk && !lastAsk.isUsed) ? (go(), undefined) : $.clock.after(ASK_WAIT, () => go())
      askWait?.drop()
      askWait = { go, drop: () => ((isDue = false), timer?.cancel(), go()) }
      waitingNotice = (async () => {
        const [name] = await Promise.all([s.sayWaitingSession ? sessionName($) : '', drawn])
        timer?.cancel()
        if (!isDue) return
        const ask = !isQuestion && lastAsk && !lastAsk.isUsed ? lastAsk : undefined
        if (ask) ask.isUsed = true
        const text = isQuestion ? `${name || 'Claude'} has a question for you.` : waitingText(name, s.sayWaitingWhat ? ask : undefined)
        return speak($, text, waitingKey, 'notice', 'notice', s.sayWaitingChime)
      })()
    }
    wasWaiting = waitsFor
    return next(e)
  })

  on('session.attach', async ($, e, next) => {
    attached.add(`${e.clientId} (${e.surface})`)
    return next(e)
  })

  // A permission prompt's drawing says which tool it asks for: the notice names it.
  on('ui.render', { component: 'Ask' }, async ($, e, next) => {
    if (lastAsk?.id !== e.props.tool_use_id) {
      lastAsk = { id: e.props.tool_use_id, tool: e.props.tool, input: e.props.input, isUsed: false }
      askWait?.go()
    }
    return next(e)
  })

  on('ui.render', { component: 'AssistantMessage' }, async ($, e, next) => {
    saw(e)
    // A summary block (Claude's text between tool calls, summed up) is read and marked as shown.
    if (!e.props.text.trim()) return next(e)
    const key = messageKey('a', e.props.text)
    const inner = await drawMessage($, e, e.props.text, key, e.props.isFirstOfReply ? '● ' : '  ', ev => next(ev as typeof e))
    return wrap($, e, inner, await messageRow($, e, e.props.text, key, 'reply'))
  })

  on('ui.render', { component: 'UserMessage' }, async ($, e, next) => {
    saw(e)
    const kind = e.props.origin.kind
    if ((kind !== 'composer' && kind !== 'bridge') || !e.props.text.trim()) return next(e)
    const key = messageKey('u', e.props.text)
    const inner = await drawMessage($, e, e.props.text, key, '❯ ', ev => next(ev as typeof e))
    return wrap($, e, inner, await messageRow($, e, e.props.text, key, 'your message'))
  })

  // The player at the bottom: one row that is always there, idle or reading,
  // so it never pushes the transcript when a read starts or ends. With
  // `hint` in the `player` setting the same row is drawn under the prompt.
  // The band is a row per mod, so other mods' rows stay beside this one.
  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    saw(e)
    await read($, bandCheck) // so the band check redraws this, and only this and the hint line
    if (e.surface === 'terminal') band.sawBand = true
    if (e.props.hasSurvey || !shows('band')) return next(e)
    return playerRow($, e, e.props.bodyColumns ?? e.viewport?.columns ?? 80)
  }).catch(($, e, next) => next(e))

  on('ui.render', { component: 'PromptHint' }, async ($, e, next) => {
    saw(e)
    await read($, bandCheck)
    if (e.surface === 'terminal') band.sawHint = true
    return next(e)
  })

  // The player under the prompt: at the right end of the hint line, in the
  // place of the footer's mode labels, which is the one spot on that line
  // that takes buttons (the hint line itself fills its row, and a tree beside
  // it lands on a row of its own). There idle or reading, as the band is. It
  // also stands in while another mod hides the band.
  on('ui.render', { component: 'SessionMode' }, async ($, e, next) => {
    saw(e)
    await read($, bandCheck)
    if (!shows('hint') && !hidesBand()) return next(e)
    return compactPlayer($, e, next)
  }).catch(($, e, next) => next(e))

  // /read-along with no arguments: the settings, one place for all of them.
  on('ui.render', { component: 'Pane', requestId: PANE }, settingsPane)
}

/** What `/read-along <args>` does and answers. */
async function runCommand($: $, args: string): Promise<{ text: string }> {
  const [verb = '', ...rest] = args.trim().split(/\s+/).filter(Boolean)
  const arg = rest.join(' ')
  switch (verb) {
    case '':
    case 'settings': {
      const opened = await openPane($)
      return { text: opened.isPlaced ? 'Read-along settings opened.' : `The settings pane can't open here (${opened.reason}). The same settings are in /config, and as commands: /read-along help.` }
    }
    case 'help':
      return { text: HELP }
    case 'stop':
    case 'pause':
      await control($, verb === 'stop' ? 'stop' : 'toggle')
      return { text: verb === 'stop' ? 'Stopped.' : 'Paused or resumed.' }
    case 'read':
      return { text: (await readLast($)) ? 'Reading the last reply.' : 'No reply to read yet.' }
    case 'highlight': {
      // highlight STYLE [COLOUR], or highlight COLOUR: `highlight underline`, `highlight background #7d1010/#ffffff`, `highlight marker`.
      // The style first or last: `highlight underline marker`, `highlight marker underline`.
      const styleAt = [0, rest.length - 1].find(k => STYLES.some(name => name === (rest[k] ?? '').toLowerCase())) ?? -1
      const style = STYLES.find(name => name === (rest[styleAt] ?? '').toLowerCase())
      const colour = rest.filter((_, k) => k !== styleAt).join('')
      const usage = `Usage: /read-along highlight ${STYLES.join('|')} [COLOUR], where COLOUR is ${Object.keys(COLOURS).join(', ')} or your own, such as #7d1010/#ffffff`
      if (!style && !colour) return { text: usage }
      // A plain word may be a colour's name (`yellow`), but one a letter or two from a style is a slip.
      const meant = !style && !hasOwn(COLOURS, colour.toLowerCase()) ? STYLES.find(name => distance(name, colour.toLowerCase()) <= 2) : undefined
      if (meant) return { text: `"${colour}" is not a style or a colour: did you mean ${meant}? ${usage}` }
      if (colour && !isColour(colour)) return { text: `"${colour}" is not a style or a colour. ${usage}` }
      // The options are fixed while this runs, so the answer is what was asked for, not a second look at them.
      const chosen = await setHighlight($, { ...(style ? { style } : {}), ...(colour ? { colour } : {}) })
      if (chosen.style !== 'reverse' && chosen.style !== 'none') return { text: `Highlight: ${chosen.style}, ${chosen.colour}.` }
      return { text: `Highlight: ${chosen.style}.${colour ? ` It takes no colour: ${chosen.colour} is kept for the line's mark, the word's block, and for background, underline or bold.` : ''}` }
    }
    case 'speed': {
      const speed = Number(arg)
      if (!Number.isFinite(speed) || speed <= 0) return { text: 'Usage: /read-along speed 1.5' }
      await setSpeed($, speed)
      return { text: `Speed ${(await settings($)).speed}×.` }
    }
    case 'voice': {
      // voice NAME sets the main voice; voice ja NAME, voice he NAME set the others.
      const [first = '', ...more] = rest
      const group = hasOwn(GROUPS, first) ? first : 'main'
      const voice = (group === first ? more.join(' ') : arg).trim()
      if (!voice) return { text: 'Usage: /read-along voice kokoro:af_heart, or voice ja kokoro:jf_alpha. /read-along voices lists them.' }
      await setVoice($, group, voice)
      return { text: `${GROUPS[group]} voice: ${voiceName(voice, true)}.` }
    }
    case 'voices': {
      await loadVoices($)
      const all = (await read($, installed)) ?? []
      if (!all.length) return { text: 'No voices found. /read-along doctor says what to install.' }
      const info = await read($, machine)
      const groups = arg && hasOwn(GROUPS, arg) ? [arg] : Object.keys(GROUPS)
      const lines = groups.flatMap(g => {
        const list = voicesFor(all, g, info)
        return list.length ? [`${GROUPS[g]} (${g}): ${list.map(v => v.id).join(', ')}`] : []
      })
      return { text: lines.join('\n\n') }
    }
    case 'auto': {
      const [what = '', value = ''] = rest
      if (what === 'replies' && ['off', 'final', 'all'].includes(value)) {
        await setSettings($, { autoReadReplies: value })
        return { text: `Auto-read replies: ${value}.` }
      }
      if (what === 'mine' && ['on', 'off'].includes(value)) {
        await setSettings($, { autoReadMine: value === 'on' })
        return { text: `Auto-read my messages: ${value}.` }
      }
      if (what === 'thinking' && ['on', 'off'].includes(value)) {
        await setSettings($, { readThinking: value === 'on' })
        return { text: `Read thinking updates: ${value}${value === 'on' && (await settings($)).autoReadReplies !== 'all' ? ' (with auto-read replies set to all)' : ''}.` }
      }
      return { text: 'Usage: /read-along auto replies off|final|all, auto mine on|off, or auto thinking on|off' }
    }
    case 'words': {
      if (!['on', 'off'].includes(arg)) return { text: 'Usage: /read-along words on|off' }
      await setSettings($, { rewriteForSpeech: arg === 'on' })
      return {
        text: `Say numbers and symbols as words: ${arg}.${arg === 'on' ? ' Each message read goes to Claude Haiku once, through this session, before it is read.' : ''}`,
      }
    }
    case 'save':
      return { text: await saveDefaults($) }
    case 'reset': {
      const isDefaults = rest[0] === 'defaults'
      const isConfirmed = rest[isDefaults ? 1 : 0] === 'yes'
      if (isDefaults) return { text: await resetDefaults($, isConfirmed) }
      if (!isConfirmed) {
        return { text: "This puts this session's choices (voices, speed, volume, auto-read) back to your saved defaults.\nTo do it: /read-along reset yes" }
      }
      return { text: await resetSession($) }
    }
    case 'doctor':
      return { text: await doctor($) }
    case 'setup': {
      const { isFilled } = await $.prompt.fill({ text: SETUP_PROMPT })
      return { text: isFilled ? 'A request to set up read-along is in the prompt box: press Enter to send it.' : `Ask Claude: "${SETUP_PROMPT}"` }
    }
    case 'restart':
      await restart($)
      return { text: 'Speech service stopped; it starts again with the next read.' }
    default:
      return { text: `Unknown: ${verb}.\n${HELP}` }
  }
}

/** Saves one of the plugin's settings at once, and says so where that is refused (a setting an organization holds). True when it was saved. */
async function setOption($: $, key: string, value: string | boolean): Promise<boolean> {
  const { deny } = await $.config.set({ key: `read-along.${key}`, value })
  if (deny) $.ui.toast(`Read-along: ${key} not saved (${deny})`)
  return !deny
}

/**
 * Keeps a highlight colour of the person's own (any that isn't one of
 * COLOURS), for the settings pane to offer again once another is chosen: in
 * the plugin's store, so every session has it, and in state for the pane.
 */
async function rememberOwn($: $, colour: string) {
  const own = colour.trim()
  if (!own || hasOwn(COLOURS, own.toLowerCase()) || (await read($, ownColour)) === own) return
  await update($, ownColour, () => own)
  try {
    await $.store.set('ownColour', own)
  } catch {
    // kept for this session only
  }
}

/** The themes whose colours the table holds, near enough: the daltonized ones change a few accents, not the ground. */
const KNOWN_THEMES: Record<string, Mode> = { dark: 'dark', 'dark-daltonized': 'dark', light: 'light', 'light-daltonized': 'light' }

/**
 * Learns the theme, for the word's block: when the session starts and each
 * time the settings open. One the table doesn't hold (`auto`, which follows
 * the terminal, and the ANSI themes, which draw the terminal's own colours)
 * is `unknown`, and the block falls back to what needs no colour worked out.
 */
async function loadMode($: $) {
  try {
    const theme = (await $.config.list()).find(row => row.key === 'theme')
    const name = String(theme?.value ?? 'dark').toLowerCase()
    themeMode = hasOwn(KNOWN_THEMES, name) ? (KNOWN_THEMES[name] ?? 'dark') : 'unknown'
    isLightTheme = name.includes('light')
  } catch {
    // a dark theme is assumed
  }
}

async function loadOwnColour($: $) {
  try {
    const kept = await $.store.get('ownColour')
    if (typeof kept === 'string' && kept.trim() && (await read($, ownColour)) !== kept) await update($, ownColour, () => kept)
    await rememberOwn($, chosenHighlight().colour)
  } catch {
    // the pane offers the colours by name
  }
}

/** How many letters apart two words are (added, dropped or changed). */
export const distance = (a: string, b: string): number => {
  let row = Array.from({ length: b.length + 1 }, (_, k) => k)
  for (let i = 1; i <= a.length; i++) {
    const next = [i]
    for (let j = 1; j <= b.length; j++) next[j] = Math.min((row[j] ?? 0) + 1, (next[j - 1] ?? 0) + 1, (row[j - 1] ?? 0) + (a[i - 1] === b[j - 1] ? 0 : 1))
    row = next
  }
  return row[b.length] ?? 0
}

/**
 * What may be typed as a colour: a name from COLOURS or another colour's
 * name (`yellow`, a theme colour), a hex colour, hex colours joined by `>`,
 * each optionally with a text colour after a slash. Anything else (`#7d10`,
 * a sentence) is refused rather than kept.
 */
export const isColour = (value: string): boolean => {
  const part = String.raw`(?:#[0-9a-f]{3}|#[0-9a-f]{6}|(?:ansi:)?[a-z][a-z0-9]*|(?:rgb|ansi256)\([0-9, ]+\))`
  return new RegExp(`^${part}(?:\\s*>\\s*${part})*(?:\\s*/\\s*${part})?$`, 'i').test(value.trim())
}

/**
 * Sets the sentence's style, its colour or both, and answers what is now in
 * force. The options are read once, before the first write: they are fixed
 * for this run of the mod, and a write reloads it. A colour that `highlight`
 * itself held (0.9.2 and before) moves to its own setting first, so the
 * style takes its place without losing it; if that write is refused, the
 * colour stays where it was.
 */
async function setHighlight($: $, want: { style?: HighlightStyle; colour?: string }): Promise<{ style: HighlightStyle; colour: string }> {
  const now = chosenHighlight()
  const held = str('highlight', 'reverse').trim().toLowerCase()
  const isLegacy = held !== '' && !STYLES.some(name => name === held)
  const next = { style: want.style ?? now.style, colour: want.colour?.trim() || now.colour }
  const isKept = next.colour === str('highlightColor', 'accent') || (await setOption($, 'highlightColor', next.colour))
  if (want.colour && isKept) {
    await rememberOwn($, now.colour)
    await rememberOwn($, next.colour)
  }
  if (!isKept && isLegacy) return now
  const isStyled = held === next.style || (await setOption($, 'highlight', next.style))
  // A colour still held in `highlight` goes on winning over the one just kept.
  if (!isStyled && isLegacy) return now
  return { style: isStyled ? next.style : now.style, colour: isKept ? next.colour : now.colour }
}

const setStyle = ($: $, style: HighlightStyle) => setHighlight($, { style })

/** Sets the highlight's colour, by name or one's own, and keeps one's own to offer again. */
async function setColour($: $, value: string, isTyped = true) {
  const colour = value.trim()
  if (!colour) return
  if (isTyped && !isColour(colour)) {
    $.ui.toast(`Read-along: "${colour}" is not a colour. Try a name, #7d1010, or #7d1010/#ffffff`)
    return
  }
  await setHighlight($, { colour })
}

/** A sample read in the settings pane: its middle sentence is the one heard, `being` the word. */
const SAMPLE = 'The sentence before. The sentence being read, with **bold** and `code` in it. The next one waits.'

/** The settings pane's tabs: one group of settings shows at a time. */
const TABS = [
  ['voice', 'Voice'],
  ['auto', 'Auto-read'],
  ['look', 'Look'],
  ['player', 'Player'],
] as const

/** Shows a tab; a reset question asked on another tab is dropped. Each write only where the value changes. */
async function openTab($: $, id: (typeof TABS)[number][0]) {
  if ((await read($, paneTab)) !== id) await update($, paneTab, () => id)
  if (await read($, confirmReset)) await update($, confirmReset, () => false)
}

/** The player's places as the pane names them, and what turning each on says. */
const PLACE_NAMES: Record<Place, string> = { band: 'Above prompt', hint: 'Under prompt' }
const PLACE_SAYS: Record<Place, string> = {
  band: 'a row above the prompt, always there',
  hint: 'at the end of the line under the prompt, always there',
}

/**
 * Turns one of the player's places on or off, the other as it is. A setting
 * that still names `message` loses that word here, its buttons kept as the
 * message buttons' `always`.
 */
async function setPlace($: $, place: Place, isOn: boolean) {
  const next = PLACES.filter(p => (p === place ? isOn : shows(p)))
  // The buttons first: should that save be refused, `message` stays named and the buttons with it.
  if (hadMessagePlace() && !(await setOption($, 'buttons', 'always'))) return
  if (!(await setOption($, 'player', next.join('+') || 'none'))) return
  if (isOn) $.ui.toast(`Read-along player: ${PLACE_SAYS[place]}.`)
}

/** Sets the message buttons' form; a `player` setting that still names `message` would keep them a row, so it loses the word. */
async function setButtons($: $, form: string) {
  if (!(await setOption($, 'buttons', form))) return
  if (hadMessagePlace()) await setOption($, 'player', places().join('+') || 'none')
}

/** Opens the settings, the theme read again first: it may have changed since the session started. */
async function openPane($: $) {
  await loadMode($)
  return $.ui.open({ id: PANE, title: 'Read-along' })
}

/** What the pane's rows are built with: a label in its own column, the choices beside it, and help that shows on asking. */
function paneKit($: $, e: RenderInput<'Pane'>, labelWidth: number, isHelp: boolean) {
  const { Box, Text } = $.ui.resolve(e)
  return {
    pick: (isOn: boolean) => (isOn ? ('primary' as const) : undefined),
    row: (key: string, label: string, choices: RenderElement[]) => (
      <Box key={`row-${key}`}>
        <Box width={labelWidth} flexShrink={0}>
          <Text>{label}</Text>
        </Box>
        <Box columnGap={1} flexWrap="wrap" flexGrow={1} flexShrink={1}>
          {choices}
        </Box>
      </Box>
    ),
    help: (key: string, text: string): RenderElement[] =>
      isHelp
        ? [
            <Box key={`help-${key}`} paddingLeft={labelWidth}>
              <Text dimColor>{text}</Text>
            </Box>,
          ]
        : [],
  }
}

/**
 * The Look tab, each choice saved at once, under a sample drawn as a read
 * is: the sentence's style; the colour, by name or one's own (typed, and
 * offered again after another is chosen); the mark on the word being heard;
 * the mark beside the line; the dimming.
 */
async function lookTab($: $, e: RenderInput<'Pane'>, isHelp: boolean): Promise<RenderElement[]> {
  const ui = $.ui.resolve(e)
  const { Box, Text, Button, Input } = ui
  const { pick, row, help } = paneKit($, e, 14, isHelp)
  const look = readLook()
  const { style, colour } = chosenHighlight()
  const named = hasOwn(COLOURS, colour.trim().toLowerCase()) ? colour.trim().toLowerCase() : null
  const own = named === null ? colour.trim() : await read($, ownColour)
  const from = SAMPLE.indexOf('The sentence being')
  const to = SAMPLE.indexOf(' The next')
  const word = SAMPLE.indexOf('being')
  const runs = inlineRuns(SAMPLE, 0, SAMPLE.length, { start: from, end: to }, look.word ? { start: word, end: word + 'being'.length } : undefined)
  const count = runs.filter(r => r.isRead).reduce((n, r) => n + graphemes(r.text).length, 0)
  return [
    <Box key="sample" paddingLeft={2} marginBottom={1}>
      <Box flexGrow={1} flexShrink={1} {...boxFrame(look)}>
        {markBar(ui, look)}
        <Text>{paintRuns(ui, runs, look, k => (count > 1 ? k / (count - 1) : 0))}</Text>
      </Box>
    </Box>,
    row('style', 'Sentence', STYLES.map(v => <Button key={`style-${v}`} label={v} variant={pick(style === v)} onPress={() => setStyle($, v)} />)),
    ...help('style', 'How the sentence being heard is marked. reverse swaps the text and its background, and takes no colour.'),
    row('colour', 'Colour', [
      ...Object.keys(COLOURS).map(v => <Button key={`colour-${v}`} label={v} variant={pick(named === v)} onPress={() => setColour($, v)} />),
      ...(own ? [<Button key="colour-own" label={`yours: ${own}`} variant={pick(named === null)} onPress={() => setColour($, own, false)} />] : []),
    ]),
    ...help('colour', 'sunset, ocean and aurora are gradients. With reverse or none, the colour is still the bar, the box and the word block.'),
    <Box key="row-own" paddingLeft={14}>
      <Input key="colour-new" label="Your own" placeholder="#7d1010 or #7d1010/#ffffff" submitLabel="use" onSubmit={value => setColour($, value)} />
    </Box>,
    ...help('own', 'A hex colour; after a slash, the colour of the text on it.'),
    row('word', 'Word', WORD_MARKS.map(v => <Button key={`word-${v}`} label={v} variant={pick(wordMark() === v)} onPress={() => setOption($, 'highlightWord', v)} />)),
    ...help('word', "The word being heard. block is a shade of the sentence's colour, picked to show without glare."),
    // The block's shade matters only where the word is a block: chosen, or because the sentence carries the word's mark already.
    // A theme whose colours can't be known (auto, ANSI) takes the colour as it is: no shade to set.
    ...(themeMode !== 'unknown' && (wordMark() === 'block' || (wordMark() !== 'off' && wordMark() === style))
      ? [
          row('shade', 'Block shade', SHADES.map(v => <Button key={`shade-${v}`} label={v} variant={pick(wordShade() === v)} onPress={() => setOption($, 'highlightWordShade', v)} />)),
          ...help('shade', 'auto works the shade out from your colours and theme. If it looks wrong on your terminal, pick lighter or darker.'),
        ]
      : []),
    row('mark', 'Line', (['none', 'bar', 'box'] as const).map(v => <Button key={`mark-${v}`} label={v} variant={pick(look.mark === v)} onPress={() => setOption($, 'highlightMark', v)} />)),
    ...help('mark', 'A bar beside the line being read, or a box around it.'),
    row('dim', 'Dim the rest', (['off', 'on'] as const).map(v => <Button key={`dim-${v}`} label={v} variant={pick(look.dim === (v === 'on'))} onPress={() => setOption($, 'dimRest', v === 'on')} />)),
    ...help('look', 'These are saved as you choose.'),
  ]
}

/**
 * The Player tab: the player above the prompt and under it, each on or off
 * on its own, and the buttons a message carries. Saved at once.
 */
function playerTab($: $, e: RenderInput<'Pane'>, isHelp: boolean): RenderElement[] {
  const { Button } = $.ui.resolve(e)
  const { pick, row, help } = paneKit($, e, 16, isHelp)
  const form = buttons()
  return [
    ...PLACES.flatMap(place => [
      row(`place-${place}`, PLACE_NAMES[place], (['off', 'on'] as const).map(v => <Button key={`place-${place}-${v}`} label={v} variant={pick(shows(place) === (v === 'on'))} onPress={() => setPlace($, place, v === 'on')} />)),
      ...help(`place-${place}`, `${PLACE_SAYS[place][0]?.toUpperCase()}${PLACE_SAYS[place].slice(1)}.`),
    ]),
    row('buttons', 'On each message', ['off', 'hover', 'glyph', 'always'].map(v => <Button key={`buttons-${v}`} label={v} variant={pick(form === v)} onPress={() => setButtons($, v)} />)),
    ...help('buttons', "A message's own buttons. hover: over its corner while the pointer is on the message. glyph: while the pointer is on the icon at its right. always: they stay at that corner, with the time on the message being read."),
    ...help('player', 'These are saved as you choose. With every place off, the commands and the keys still work: /read-along help.'),
  ]
}

/** The Voice tab: a voice for each language in use, speed, volume, and other apps' volume. */
async function voiceTab($: $, e: RenderInput<'Pane'>, s: ReadAlongSettings, isHelp: boolean): Promise<RenderElement[]> {
  const { Box, Text, Button } = $.ui.resolve(e)
  const { pick, row, help } = paneKit($, e, 14, isHelp)
  const info = await read($, machine)
  const open = await read($, browsing)
  const all = (await read($, installed)) ?? []
  const lists = favourites()
  // Main, plus every group with a voice set; the rest are a click away.
  const shown = [...new Set(['main', ...Object.keys(lists), ...Object.keys(s.voices)])].filter(g => hasOwn(GROUPS, g))
  const others = Object.keys(GROUPS).filter(g => !shown.includes(g))
  const toggle = async (group: string) => {
    await loadVoices($)
    await update($, browsing, b => (b === group ? null : group))
  }
  return [
    ...shown.flatMap(group => {
      const chosen = s.voices[group] ?? 'auto'
      const options = [...new Set(['auto', ...(lists[group] ?? []), chosen])]
      const more = open === group ? voicesFor(all, group, info).filter(v => !options.includes(v.id)) : []
      return [
        row(`group-${group}`, group === 'main' ? 'Voice' : (GROUPS[group] ?? group), [
          ...options.map(v => <Button key={`${group}-${v}`} label={voiceName(v, true)} variant={pick(v === chosen)} onPress={() => setVoice($, group, v)} />),
          <Button key={`${group}-more`} label={open === group ? 'fewer' : 'more…'} onPress={() => toggle(group)} />,
        ]),
        ...voiceRows(more).map(([label, list]) => (
          <Box key={`${group}-list-${label}`} columnGap={1} flexWrap="wrap" paddingLeft={14}>
            <Text dimColor>{label}:</Text>
            {list.map(v => (
              <Button key={`${group}-all-${v.id}`} label={voiceLabel(v.id)} onPress={() => setVoice($, group, v.id)} />
            ))}
          </Box>
        )),
      ]
    }),
    ...help('voice', `auto is the best voice installed${info?.auto ? ` (here: ${voiceName(info.auto, true)})` : ''}. more… lists every voice for the language.`),
    ...(others.length ? [row('add', 'Add language', others.map(g => <Button key={`add-${g}`} label={GROUPS[g] ?? g} onPress={() => setVoice($, g, 'auto')} />))] : []),
    ...help('add', 'Text in that language is then read by a voice of its own.'),
    <Box key="row-speed-gap" marginTop={1}>
      {row('speed', 'Speed', [<Button key="slower" label="−" onPress={() => setSpeed($, { by: -SPEED_STEP })} />, <Text>{s.speed}×</Text>, <Button key="faster" label="+" onPress={() => setSpeed($, { by: SPEED_STEP })} />])}
    </Box>,
    row('volume', 'Volume', [<Button key="quieter" label="−" onPress={() => setVolume($, { by: -VOLUME_STEP })} />, <Text>{s.volume}%</Text>, <Button key="louder" label="+" onPress={() => setVolume($, { by: VOLUME_STEP })} />]),
    ...(info?.canDuck
      ? [
          row('duck', 'Other apps', DUCK_LEVELS.map(v => <Button key={`duck-${v}`} label={v === 'off' ? 'as they are' : `to ${v}`} variant={pick(s.duckOthers === v)} onPress={() => setDuck($, v)} />)),
          ...help('duck', "Other apps' volume while a read plays."),
        ]
      : []),
  ]
}

/** The Auto-read tab: what is read without asking, and how numbers are said. */
function autoTab($: $, e: RenderInput<'Pane'>, s: ReadAlongSettings, isHelp: boolean): RenderElement[] {
  const { Button } = $.ui.resolve(e)
  const { pick, row, help } = paneKit($, e, 18, isHelp)
  const onOff = (key: string, isOn: boolean, set: (isOn: boolean) => Promise<unknown>) =>
    (['off', 'on'] as const).map(v => <Button key={`${key}-${v}`} label={v} variant={pick(isOn === (v === 'on'))} onPress={() => set(v === 'on')} />)
  return [
    row('replies', "Claude's replies", ['off', 'final', 'all'].map(v => <Button key={`replies-${v}`} label={v} variant={pick(s.autoReadReplies === v)} onPress={() => setSettings($, { autoReadReplies: v })} />)),
    ...help('replies', "final: the last message of Claude's turn. all: each message as it comes."),
    row('thinking', 'Thinking updates', onOff('thinking', s.readThinking, isOn => setSettings($, { readThinking: isOn }))),
    ...help('thinking', 'Read too, when replies are on all.'),
    row('mine', 'My messages', onOff('mine', s.autoReadMine, isOn => setSettings($, { autoReadMine: isOn }))),
    row('waiting', 'Asks and questions', onOff('waiting', s.sayWaiting, isOn => setSettings($, { sayWaiting: isOn }))),
    ...help('waiting', 'Says aloud when Claude waits for your permission or has a question, cutting into anything being read, which then goes on.'),
    ...(s.sayWaiting
      ? [
          row('waiting-session', '  Which session', onOff('waiting-session', s.sayWaitingSession, isOn => setSettings($, { sayWaitingSession: isOn }))),
          ...help('waiting-session', 'Names the session, as claude agents does: "read-along updates is waiting for your permission". Off: "Claude is waiting…".'),
          row('waiting-what', '  What it asks', onOff('waiting-what', s.sayWaitingWhat, isOn => setSettings($, { sayWaitingWhat: isOn }))),
          ...help('waiting-what', 'Says what the prompt asks for: "…needs your permission to run a command: Delete the build output". It can say a file\'s name or a web site aloud.'),
          row('waiting-chime', '  Chime first', onOff('waiting-chime', s.sayWaitingChime, isOn => setSettings($, { sayWaitingChime: isOn }))),
          ...help('waiting-chime', 'A short two-note chime before the words, so the notice stands out from a read.'),
        ]
      : []),
    row('words', 'Numbers as words', onOff('words', s.rewriteForSpeech, isOn => setSettings($, { rewriteForSpeech: isOn }))),
    ...help('words', 'Claude Haiku is asked how to say each message\'s numbers, versions and symbols before it is read. That uses a little of your Claude usage and adds a second or two. The speech is still made on this machine.'),
  ]
}

/**
 * The settings pane: the read's state and the tabs on top, the chosen tab's
 * settings in the middle, which scroll where the pane is shorter, and the
 * buttons that act at the bottom. `?` shows a line of help under each row.
 */
async function settingsPane($: $, e: RenderInput<'Pane'>): Promise<RenderElement> {
  saw(e)
  const { Box, Text, Button } = $.ui.resolve(e)
  const s = await settings($)
  const status = await read($, now)
  const tab = await read($, paneTab)
  const isHelp = await read($, paneHelp)
  const isAsking = await read($, confirmReset)
  const isSavedAtOnce = tab === 'look' || tab === 'player'
  const rows = tab === 'look' ? await lookTab($, e, isHelp) : tab === 'player' ? playerTab($, e, isHelp) : tab === 'auto' ? autoTab($, e, s, isHelp) : await voiceTab($, e, s, isHelp)

  return (
    <Box flexDirection="column" rowGap={1}>
      <Box columnGap={1} flexWrap="wrap">
        {TABS.map(([id, label]) => (
          <Button key={`tab-${id}`} label={label} variant={tab === id ? 'primary' : undefined} onPress={() => openTab($, id)} />
        ))}
        <Button key="help" label={isHelp ? 'hide help' : '?'} onPress={() => update($, paneHelp, on => !on)} />
      </Box>
      <Box flexDirection="column" overflowY="scroll">
        {rows}
      </Box>
      <Text dimColor>{status ? `${status.state} · ${status.label ?? ''} · ${clock(status.position)} of ${clock(status.total)}` : 'Not reading.'}</Text>
      <Box columnGap={1} flexWrap="wrap">
        <Button key="read-last" label="▶ read last reply" onPress={() => readLast($)} />
        <Button key="stop" label="■ stop" onPress={() => control($, 'stop')} />
        {isSavedAtOnce
          ? []
          : [<Button key="save" variant="primary" label="save as defaults" onPress={async () => $.ui.toast(await saveDefaults($))} />, <Button key="reset" label="reset…" onPress={() => update($, confirmReset, () => true)} />]}
      </Box>
      {!isSavedAtOnce && isHelp ? [<Text key="help-save" dimColor>Voice and Auto-read choices last for this conversation; save as defaults keeps them. /read-along reset defaults goes back to the plugin's own.</Text>] : []}
      {isAsking && !isSavedAtOnce
        ? [
            <Box key="reset-ask" columnGap={1} flexWrap="wrap">
              <Text>Reset this session's choices to your saved defaults?</Text>
              <Button
                key="reset-yes"
                variant="primary"
                label="yes, reset"
                onPress={async () => {
                  await update($, confirmReset, () => false)
                  $.ui.toast(await resetSession($))
                }}
              />
              <Button key="reset-no" label="cancel" onPress={() => update($, confirmReset, () => false)} />
            </Box>,
          ]
        : []}
    </Box>
  )
}
