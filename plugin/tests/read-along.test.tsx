import type { Register } from 'claude-code'
import { expect, mock, test } from 'claude-code/testing'
import type { TestBody } from 'claude-code/testing'

import { factoryDefaults, fitColumns, formatVoices, knownChoices, highlightProps, inlineRuns, layoutTable, markSentence, messageKey, parseSayPairs, parseVoices, splitAfter, voiceLabel, voiceName, voiceRows, wrapRuns } from '../hooks/register'

const REPLY = { text: 'The tmux server survived the forced kill.', isFirstOfReply: true }

test('a reply carries play, speed and voice buttons on every surface', async ($, on) => {
  on('ui.render', () => ({ type: 'engine', ref: 0 })) // the engine's own drawing, beneath the plugin
  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({ plugin: 'read-along', surface, component: 'AssistantMessage', props: REPLY, requestId: 'm1' })
    expect(await ui.find({ key: 'm1-play' })).toBeDefined()
    expect(await ui.find({ key: 'm1-faster' })).toBeDefined()
    expect((await ui.find({ key: 'm1-voice' }))?.text).toContain('auto')
  }
})

test('on the phone the buttons show without a pointer to hover with', async ($, on) => {
  on('ui.render', () => ({ type: 'engine', ref: 0 }))
  const hidden = async (surface: 'terminal' | 'mobile', id: string) => {
    const ui = await $.ui.mount({ plugin: 'read-along', surface, component: 'AssistantMessage', props: REPLY, requestId: id })
    expect(await ui.find({ key: `${id}-play` })).toBeDefined()
    return JSON.stringify(await ui.drawn()).includes('"display":"none"')
  }
  expect(await hidden('terminal', 'm5')).toBe(true)
  expect(await hidden('mobile', 'm6')).toBe(false)
})

test('the voice button names the chosen main voice', { options: { voices: 'main=kokoro:af_heart, win:Microsoft Aria Native; ja=kokoro:jf_alpha' } }, async ($, on) => {
  on('ui.render', () => ({ type: 'engine', ref: 0 }))
  const ui = await $.ui.mount({ plugin: 'read-along', surface: 'terminal', component: 'AssistantMessage', props: REPLY, requestId: 'm4' })
  expect((await ui.find({ key: 'm4-voice' }))?.text).toContain('heart')
})

test('the faster button raises the speed by a quarter', async ($, on) => {
  on('ui.render', () => ({ type: 'engine', ref: 0 }))
  const ui = await $.ui.mount({ plugin: 'read-along', surface: 'terminal', component: 'AssistantMessage', props: REPLY, requestId: 'm2' })
  expect(await ui.find({ text: '1.25×' })).toBeDefined()
  await ui.press({ key: 'm2-faster' })
  expect(await ui.find({ text: '1.5×' })).toBeDefined()
})

test('the band carries no playback controls while nothing is read', async ($, on) => {
  on('ui.render', () => ({ type: 'engine', ref: 0 }))
  const ui = await $.ui.mount({ plugin: 'read-along', surface: 'terminal', component: 'AbovePrompt', props: { hasSurvey: false } as never })
  expect(await ui.find({ key: 'stop' })).toBeUndefined()
})

test('a left-out child leaves no row behind', async ($, on) => {
  on('ui.render', () => ({ type: 'engine', ref: 0 }))
  const ui = await $.ui.mount({ plugin: 'read-along', surface: 'terminal', component: 'AssistantMessage', props: REPLY, requestId: 'm3' })
  expect(JSON.stringify(await ui.drawn())).not.toContain('false')
})

test('the bottom player is one row even while idle, so nothing jumps', async ($, on) => {
  on('ui.render', () => ({ type: 'engine', ref: 0 }))
  const props = { hasSurvey: false, isWorking: false, maxRows: 10, bodyColumns: 120 } as never
  const ui = await $.ui.mount({ plugin: 'read-along', surface: 'terminal', component: 'AbovePrompt', props })
  expect(await ui.find({ key: 'last' })).toBeDefined()
  expect(await ui.find({ key: 'settings' })).toBeDefined()
  // The player, then other mods' band: the player is one row.
  const tree = (await ui.drawn()) as { children?: { props?: { flexDirection?: string } }[] }
  const player = tree.children?.[0]
  expect(player?.props?.flexDirection).toBeUndefined()
})

test('player: message leaves the prompt band to the engine', { options: { player: 'message' } }, async ($, on) => {
  on('ui.render', () => ({ type: 'engine', ref: 0 }))
  const props = { hasSurvey: false, isWorking: false, maxRows: 10, bodyColumns: 120 } as never
  const ui = await $.ui.mount({ plugin: 'read-along', surface: 'terminal', component: 'AbovePrompt', props })
  expect(await ui.find({ key: 'last' })).toBeUndefined()
})

test('the settings pane hides lowering other apps where the machine cannot', async ($, on) => {
  on('ui.render', () => ({ type: 'engine', ref: 0 }))
  const ui = await $.ui.mount({ plugin: 'read-along', surface: 'terminal', component: 'Pane', props: {} as never, requestId: 'read-along' })
  expect(await ui.find({ key: 'main-auto' })).toBeDefined()
  expect(await ui.find({ key: 'duck-off' })).toBeUndefined()
  expect(await ui.find({ key: 'add-ja' })).toBeDefined()
})

test('the voices setting reads per group, main by default', async () => {
  expect(parseVoices('auto')).toEqual({ main: ['auto'] })
  expect(parseVoices('kokoro:af_heart, mac:Samantha')).toEqual({ main: ['kokoro:af_heart', 'mac:Samantha'] })
  const lists = parseVoices('main=kokoro:af_heart, win:Microsoft Aria Native; ja = kokoro:jf_alpha')
  expect(lists).toEqual({ main: ['kokoro:af_heart', 'win:Microsoft Aria Native'], ja: ['kokoro:jf_alpha'] })
  expect(parseVoices(formatVoices(lists))).toEqual(lists)
  expect(parseVoices('ja=kokoro:jf_alpha')).toEqual({ ja: ['kokoro:jf_alpha'], main: ['auto'] })
})

test('voice names are short, with the engine when long', async () => {
  expect(voiceName('kokoro:af_heart')).toBe('heart')
  expect(voiceName('kokoro:bf_emma', true)).toBe('emma (Kokoro UK)')
  expect(voiceName('win:Microsoft Aria Native')).toBe('Aria')
  expect(voiceName('win:Microsoft Zira Desktop', true)).toBe('Zira (Windows)')
  expect(voiceName('mac:Samantha', true)).toBe('Samantha (macOS)')
  expect(voiceName('espeak:en-us', true)).toBe('en-us (eSpeak)')
  expect(voiceName('pocket:self-warm_conversational', true)).toBe('self-warm_conversational (Pocket TTS)')
  expect(voiceName('auto')).toBe('auto')
  // Names from before engines were named.
  expect(voiceName('af_heart')).toBe('heart')
  expect(voiceName('Microsoft Hila Native')).toBe('Hila')
})

test('the highlight is reverse video unless a colour is given', async () => {
  expect(highlightProps('reverse')).toEqual({ inverse: true })
  expect(highlightProps('')).toEqual({ inverse: true })
  expect(highlightProps('yellow')).toEqual({ backgroundColor: 'yellow' })
  expect(highlightProps('#7d1010/#ffffff')).toEqual({ backgroundColor: '#7d1010', color: '#ffffff' })
})

test('auto-read reads a step\'s text when its block ends, before the tool call has streamed', { options: { autoReadReplies: 'all' } }, async ($, on) => {
  const spoken: string[] = []
  const toasts: string[] = []
  let toolStreamed = false
  on('ui.toast', async ($, e) => {
    toasts.push(e.text)
    return { value: undefined }
  })
  mock.env(on, { USER: 'tester' })
  on('process.run', async () => ({ value: { exitCode: 0, stdout: 'ok', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }))
  on('http.fetch', async ($, e) => {
    if (e.url.endsWith('/speak')) spoken.push(`${JSON.parse(String(e.init?.body)).text}${toolStreamed ? ' (late)' : ''}`)
    return { value: { status: 200, ok: true, headers: {}, text: JSON.stringify({ state: 'idle', queue: 0 }) } }
  })
  on('turn.step', async function* () {
    yield { kind: 'text', index: 0, text: 'Checking the logs ' }
    yield { kind: 'text', index: 0, text: 'first.' }
    yield { kind: 'tool', index: 1, id: 't1', name: 'Bash' }
    toolStreamed = true
    yield { kind: 'input', index: 1, json: '{"command":"ls"}' }
    yield { kind: 'stop', stopReason: 'tool_use', usage: null }
    return { turnId: 'turn', index: 0, answer: 'Checking the logs first.', toolUses: [], stopReason: 'tool_use', usage: null }
  })
  for await (const _ of $.turn.step({ turnId: 'turn', index: 0, model: 'm', messageCount: 1 })) {
    // drain the stream as the engine does
  }
  expect(toasts).toEqual([])
  expect(spoken).toEqual(['Checking the logs first.'])
})

// A mod listed before read-along that draws its own band and stops there.
const bandHog = {
  name: 'band-hog',
  tier: 'prepend' as const,
  register: ((on) => {
    // Since the band became a row per mod, only a hook naming every plugin takes read-along's away.
    on('ui.render', { component: 'AbovePrompt', plugin: '*' }, async ($, e) => {
      const { Text } = $.ui.resolve(e)
      return <Text>hog</Text>
    })
  }) satisfies Register,
}

test('a mod that hides the band is noticed, once a session', { plugins: [bandHog] }, async ($, on) => {
  const clock = mock.clock(on)
  mock.env(on, { USER: 'tester' })
  const toasts: string[] = []
  on('ui.toast', async ($, e) => {
    toasts.push(e.text)
    return { value: undefined }
  })
  on('process.run', async () => ({ value: { exitCode: 0, stdout: 'doctor ok', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }))
  on('http.fetch', async () => ({ value: { status: 200, ok: true, headers: {}, text: JSON.stringify({ state: 'idle', queue: 0 }) } }))
  on('ui.render', () => ({ type: 'engine', ref: 0 }))
  on('session.start', async ($, e) => ({ cwd: e.cwd }))
  on('command.register', async ($, e) => ({ value: { command: e.name } }))
  on('ui.status', async () => ({ value: undefined }))
  await $.session.start({ cwd: '/tmp', surface: 'terminal', isInteractive: true })
  await $.ui.mount({ plugin: 'read-along', surface: 'terminal', component: 'AbovePrompt', props: { hasSurvey: false, isWorking: false, maxRows: 10, bodyColumns: 120 } as never })
  await $.ui.mount({ plugin: 'read-along', surface: 'terminal', component: 'PromptHint', props: { isDraft: false, isWorking: false, hint: '? for shortcuts' } as never })
  await clock.advance(3500)
  await clock.advance(2000)
  expect(toasts.filter(t => t.includes('another mod draws over the player')).length).toBe(1)
})

test('a band passed on is not reported, and the check redraws no message', async ($, on) => {
  const clock = mock.clock(on)
  mock.env(on, { USER: 'tester' })
  const toasts: string[] = []
  on('ui.toast', async ($, e) => {
    toasts.push(e.text)
    return { value: undefined }
  })
  on('process.run', async () => ({ value: { exitCode: 0, stdout: 'ok', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }))
  on('http.fetch', async () => ({ value: { status: 200, ok: true, headers: {}, text: JSON.stringify({ state: 'idle', queue: 0 }) } }))
  let messageDraws = 0
  on('ui.render', (_, e) => {
    if (e.component === 'AssistantMessage') messageDraws += 1
    return { type: 'engine', ref: 0 }
  })
  on('session.start', async ($, e) => ({ cwd: e.cwd }))
  on('command.register', async ($, e) => ({ value: { command: e.name } }))
  on('ui.status', async () => ({ value: undefined }))
  await $.session.start({ cwd: '/tmp', surface: 'terminal', isInteractive: true })
  await $.ui.mount({ plugin: 'read-along', surface: 'terminal', component: 'AbovePrompt', props: { hasSurvey: false, isWorking: false, maxRows: 10, bodyColumns: 120 } as never })
  await $.ui.mount({ plugin: 'read-along', surface: 'terminal', component: 'PromptHint', props: { isDraft: false, isWorking: false, hint: '? for shortcuts' } as never })
  await $.ui.mount({ plugin: 'read-along', surface: 'terminal', component: 'AssistantMessage', props: REPLY, requestId: 'm9' })
  const before = messageDraws
  await clock.advance(3500)
  await clock.advance(2000)
  expect(toasts).toEqual([])
  expect(messageDraws).toBe(before)
})

for (const readThinking of [true, false]) {
  test(`thinking shown as an update is read only with readThinking (${readThinking ? 'on' : 'off'})`, { options: { autoReadReplies: 'all', readThinking } }, async ($, on) => {
    const spoken: string[] = []
    mock.env(on, { USER: 'tester' })
    on('process.run', async () => ({ value: { exitCode: 0, stdout: 'ok', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }))
    on('http.fetch', async ($, e) => {
      if (e.url.endsWith('/speak')) spoken.push(JSON.parse(String(e.init?.body)).text)
      return { value: { status: 200, ok: true, headers: {}, text: JSON.stringify({ state: 'idle', queue: 0 }) } }
    })
    on('turn.step', async function* () {
      yield { kind: 'thinking', index: 0, text: "I'll check the reference links " }
      yield { kind: 'thinking', index: 0, text: 'first.' }
      yield { kind: 'tool', index: 1, id: 't1', name: 'Bash' }
      yield { kind: 'stop', stopReason: 'tool_use', usage: null }
      return { turnId: 'turn', index: 0, answer: '', toolUses: [], stopReason: 'tool_use', usage: null }
    })
    for await (const _ of $.turn.step({ turnId: 'turn', index: 0, model: 'm', messageCount: 1 })) {
      // drain the stream as the engine does
    }
    expect(spoken).toEqual(readThinking ? ["I'll check the reference links first."] : [])
  })
}

test('the line being read keeps bold, italics, links and strikethrough, in one colour', async () => {
  const raw = 'Use **bold** and _it_ with [a link](https://x.y) and `code`, ~~gone~~. Next one 🎉 here.'
  const read = { start: 0, end: raw.indexOf('Next') - 1 }
  const runs = inlineRuns(raw, 0, raw.length, read)
  const text = runs.map(r => r.text).join('')
  expect(text).toBe('Use bold and it with a link and code, gone. Next one 🎉 here.')
  const styleOf = (t: string) => runs.find(r => r.text.includes(t))?.style
  expect(styleOf('bold')).toEqual({ bold: true })
  expect(styleOf('it ')).toBeUndefined() // "it" is its own run
  expect(runs.find(r => r.text === 'it')?.style).toEqual({ italic: true })
  expect(styleOf('a link')).toEqual({ underline: true })
  expect(styleOf('gone')).toEqual({ strikethrough: true })
  expect(styleOf('code')).toEqual({}) // inline code: backticks gone, no colour
  // The highlight covers the first sentence only.
  expect(runs.filter(r => r.isRead).map(r => r.text).join('')).toBe('Use bold and it with a link and code, gone.')
  expect(runs.filter(r => !r.isRead).map(r => r.text).join('')).toBe(' Next one 🎉 here.')
  // snake_case stays as written; a sentence after an emoji is still found.
  expect(inlineRuns('call read_along_now', 0, 19, { start: 0, end: 0 }).map(r => r.text).join('')).toBe('call read_along_now')
  const emoji = '🎉 Done. Then more.'
  const after = inlineRuns(emoji, 0, emoji.length, { start: emoji.indexOf('Then'), end: emoji.length })
  expect(after.filter(r => r.isRead).map(r => r.text).join('')).toBe('Then more.')
})

test('a bare web address becomes its own link run, without trailing punctuation', async () => {
  const raw = 'See https://sechayk.com/claude-read-along/. Then <https://x.y/z> too.'
  const runs = inlineRuns(raw, 0, raw.length, { start: 0, end: raw.length })
  expect(runs.filter(r => r.href).map(r => [r.text, r.href])).toEqual([
    ['https://sechayk.com/claude-read-along/', 'https://sechayk.com/claude-read-along/'],
    ['https://x.y/z', 'https://x.y/z'],
  ])
  expect(runs.map(r => r.text).join('')).toBe('See https://sechayk.com/claude-read-along/. Then https://x.y/z too.')
})

test('a table row being read gets its cells in bold', async () => {
  const raw = 'Voices:\n\n| Voice | Language |\n|---|---|\n| heart | English |\n| alpha | Japanese |'
  expect(markSentence(raw, 'heart, English.')).toBe('Voices:\n\n| Voice | Language |\n|---|---|\n| **heart** | **English** |\n| alpha | Japanese |')
  expect(markSentence(raw, 'Voice, Language.')).toContain('| **Voice** | **Language** |')
})

test('a table lays out with its widths, alignments and the row being read', async () => {
  const lines = ['| Voice | Language | Speed |', '|:--|:-:|--:|', '| **heart** | English | 1.5 |', '| alpha | 日本語 | 2 |']
  const t = layoutTable(lines, 3)
  expect(t?.widths).toEqual([5, 8, 5]) // 日本語 takes six cells
  expect(t?.aligns).toEqual(['left', 'center', 'right'])
  expect(t?.rows.map(r => [r.isHeader, r.isRead])).toEqual([[true, false], [false, false], [false, true]])
  expect(t?.rows[1]?.cells[0]).toEqual([{ text: 'heart', style: { bold: true }, isRead: false }])
  expect(layoutTable(['| a | b |', '| c | d |'], 1)).toBeUndefined() // no separator row: not a table
})

test('a table row being read is drawn as a whole table, a rule between rows, the row on the highlight', { options: { highlight: '#7d1010/#ffffff' } }, async ($, on) => {
  const clock = mock.clock(on)
  mock.env(on, { USER: 'tester' })
  const reply = 'The voices:\n\n| Voice | Language |\n|---|---|\n| heart | English |\n| alpha | Japanese |\n\nThat is all.'
  on('process.run', async () => ({ value: { exitCode: 0, stdout: 'ok', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }))
  on('http.fetch', async ($, e) => {
    const status = e.url.endsWith('/status') ? { state: 'playing', key: messageKey('a', reply), label: 'reply', text: 'heart, English.', sentence: 1, sentences: 3, queue: 0 } : { state: 'idle', queue: 0 }
    return { value: { status: 200, ok: true, headers: {}, text: JSON.stringify(status) } }
  })
  on('ui.render', () => ({ type: 'engine', ref: 0 }))
  on('session.start', async ($, e) => ({ cwd: e.cwd }))
  on('command.register', async ($, e) => ({ value: { command: e.name } }))
  on('ui.status', async () => ({ value: undefined }))
  await $.session.start({ cwd: '/tmp', surface: 'terminal', isInteractive: true })
  await clock.advance(3300) // the clock's idle check asks the service, which is reading the row
  const ui = await $.ui.mount({ plugin: 'read-along', surface: 'terminal', component: 'AssistantMessage', props: { text: reply, isFirstOfReply: true }, requestId: 't1' })
  const drawn = JSON.stringify(await ui.drawn())
  expect(drawn).toContain('┌───────┬──────────┐')
  expect(drawn).toContain('├───────┼──────────┤')
  expect(drawn).toContain('{"backgroundColor":"#7d1010","color":"#ffffff"},"children":["heart"]') // the background, not bold
  expect(drawn.split('├───────┼──────────┤').length - 1).toBe(2) // under the header and between the two rows
  expect(drawn).toContain('That is all.')
})

test('the lines after the one being read keep their indent', async () => {
  // Reading "b": "c" sits deeper, "d" back at b's level, "e" at the edge.
  const t = splitAfter('\n    - c\n      more of c\n  - d\n\n- e\n- f')
  expect(t.parts).toEqual([
    { indent: 4, text: '- c\n  more of c', gap: 0 },
    { indent: 2, text: '- d', gap: 0 },
  ])
  expect(t.rest).toBe('- e\n- f')
  expect(t.restGap).toBe(1)
  expect(splitAfter('\n\nNext paragraph.')).toEqual({ parts: [], rest: 'Next paragraph.', restGap: 1 })
  expect(splitAfter('')).toEqual({ parts: [], rest: '', restGap: 0 })
  // A blank line inside an item stays with it when deeper lines follow.
  expect(splitAfter('\n  - x\n\n    still x\n- y').parts).toEqual([{ indent: 2, text: '- x\n\n  still x', gap: 0 }])
})

test('a nested list item being read leaves the deeper item under it indented', async ($, on) => {
  const clock = mock.clock(on)
  mock.env(on, { USER: 'tester' })
  const reply = '- a\n  - b is read.\n    - c stays deeper.\n- d'
  on('process.run', async () => ({ value: { exitCode: 0, stdout: 'ok', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }))
  on('http.fetch', async ($, e) => {
    const status = e.url.endsWith('/status') ? { state: 'playing', key: messageKey('a', reply), label: 'reply', text: 'b is read.', sentence: 1, sentences: 4, queue: 0 } : { state: 'idle', queue: 0 }
    return { value: { status: 200, ok: true, headers: {}, text: JSON.stringify(status) } }
  })
  on('ui.render', () => ({ type: 'engine', ref: 0 }))
  on('session.start', async ($, e) => ({ cwd: e.cwd }))
  on('command.register', async ($, e) => ({ value: { command: e.name } }))
  on('ui.status', async () => ({ value: undefined }))
  await $.session.start({ cwd: '/tmp', surface: 'terminal', isInteractive: true })
  await clock.advance(3300)
  const ui = await $.ui.mount({ plugin: 'read-along', surface: 'terminal', component: 'AssistantMessage', props: { text: reply, isFirstOfReply: true }, requestId: 't1' })
  const drawn = JSON.stringify(await ui.drawn())
  expect(drawn).toContain('"paddingLeft":4')
  expect(drawn).toContain('- c stays deeper.')
  expect(drawn).toContain('"text":"- d"')
})

test('the settings list voices in rows by engine, your own Pocket TTS voices first', async () => {
  expect(voiceLabel('kokoro:bf_emma')).toBe('emma (UK)')
  expect(voiceLabel('pocket:alba')).toBe('alba')
  expect(voiceLabel('win:Microsoft Zira Desktop')).toBe('Zira')
  const v = (id: string, engine: string, own?: boolean) => ({ id, name: id, lang: 'en', engine, ...(own ? { own } : {}) })
  const rows = voiceRows([v('kokoro:af_heart', 'kokoro'), v('pocket:alba', 'pocket'), v('pocket:me', 'pocket', true), v('kokoro:bf_emma', 'kokoro')])
  expect(rows.map(([label, list]) => [label, list.map(x => x.id)])).toEqual([
    ['Your voices', ['pocket:me']],
    ['Kokoro', ['kokoro:af_heart', 'kokoro:bf_emma']],
    ['Pocket TTS', ['pocket:alba']],
  ])
})

test("the plugin's own defaults come from its manifest's userConfig", async () => {
  const manifest = JSON.stringify({
    name: 'read-along',
    userConfig: { speed: { type: 'number', default: 1.25 }, readCode: { type: 'boolean', default: false }, voices: { type: 'string', default: 'auto' }, other: { type: 'string' } },
  })
  expect(factoryDefaults(manifest)).toEqual([
    ['speed', 1.25],
    ['readCode', false],
    ['voices', 'auto'],
  ])
  expect(factoryDefaults('{}')).toEqual([])
})

const paneSetup = async ($: Parameters<TestBody>[0], on: Parameters<TestBody>[1]) => JSON.stringify(await (await paneMount($, on)).drawn())
const paneMount = async ($: Parameters<TestBody>[0], on: Parameters<TestBody>[1]) => {
  mock.env(on, { USER: 'tester' })
  on('process.run', async () => ({ value: { exitCode: 0, stdout: 'ok', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }))
  on('http.fetch', async () => ({ value: { status: 200, ok: true, headers: {}, text: JSON.stringify({ state: 'idle', queue: 0 }) } }))
  on('session.start', async ($, e) => ({ cwd: e.cwd }))
  on('command.register', async ($, e) => ({ value: { command: e.name } }))
  on('ui.status', async () => ({ value: undefined }))
  await $.session.start({ cwd: '/tmp', surface: 'terminal', isInteractive: true })
  return $.ui.mount({ plugin: 'read-along', surface: 'terminal', component: 'Pane', props: { title: 'Read-along', isFocused: true, bodyColumns: 100, placement: 'dock', scroll: { offset: 0, bodyRows: 40 }, view: {} }, requestId: 'read-along' })
}

test('by default the settings show the main voice alone, the other languages a click away', async ($, on) => {
  const drawn = await paneSetup($, on)
  expect(drawn).not.toContain('Japanese voice')
  expect(drawn).toContain('"label":"Japanese"') // under Other languages
  expect(drawn).toContain('"label":"Hebrew"')
  // The actions sit under the player choice: read and stop, then save and reset.
  const at = (label: string) => drawn.indexOf(`"label":"${label}"`)
  expect(at('band+message')).toBeLessThan(at('▶ read last reply'))
  expect(at('■ stop')).toBeLessThan(at('save as defaults'))
  expect(at('save as defaults')).toBeLessThan(at('reset…'))
  // The settings scroll between the read's state and the buttons that act, which stay put.
  expect(drawn).toContain('"overflowY":"scroll"')
  expect(drawn.indexOf('"overflowY":"scroll"')).toBeLessThan(at('band+message'))
})

test('saved voices for a language keep it shown in the settings', { options: { voices: 'main=auto; ja=kokoro:jf_alpha; he=win:Microsoft Hila Native' } }, async ($, on) => {
  const drawn = await paneSetup($, on)
  expect(drawn).toContain('Japanese voice')
  expect(drawn).toContain('Hebrew voice')
})

test("Haiku's answer becomes pairs of written and spoken forms found in the text", async () => {
  const text = 'Update to `v0.9.1`: it is 2.5x faster.'
  const answer = 'Here: [["`v0.9.1`", "version zero point nine point one"], ["2.5x", "two and a half times"], ["missing", "x"], ["bad"]]'
  expect(parseSayPairs(answer, text)).toEqual([
    ['v0.9.1', 'version zero point nine point one'],
    ['2.5x', 'two and a half times'],
  ])
  expect(parseSayPairs('no JSON here', text)).toEqual([])
})

test('with words on, the read carries the spoken forms Haiku gave', { options: { rewriteForSpeech: true } }, async ($, on) => {
  mock.env(on, { USER: 'tester' })
  const sent: unknown[] = []
  let asked = 0
  on('process.run', async () => ({ value: { exitCode: 0, stdout: 'ok', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }))
  on('http.fetch', async ($, e) => {
    if (e.url.endsWith('/speak')) sent.push(JSON.parse(String(e.init?.body ?? '{}')))
    return { value: { status: 200, ok: true, headers: {}, text: JSON.stringify({ state: 'idle', queue: 0 }) } }
  })
  on('model.complete', async ($, e) => {
    asked++
    expect(e.model).toBe('haiku')
    return { value: { isAnswered: true, text: '[["v0.9.1", "version zero point nine point one"]]', usage: { input_tokens: 1, output_tokens: 1, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 } } }
  })
  on('session.start', async ($, e) => ({ cwd: e.cwd }))
  on('command.register', async ($, e) => ({ value: { command: e.name } }))
  on('ui.status', async () => ({ value: undefined }))
  const toasts: string[] = []
  on('ui.toast', async ($, e) => {
    toasts.push(String(e.text))
    return { value: undefined }
  })
  let last = 'Plain words only.'
  on('session.messages', async () => ({ value: [{ role: 'assistant' as const, text: last, toolUses: [] }] }))
  await $.session.start({ cwd: '/tmp', surface: 'terminal', isInteractive: true })
  const ui = await $.ui.mount({ plugin: 'read-along', surface: 'terminal', component: 'Pane', props: { title: 'Read-along', isFocused: true, bodyColumns: 100, placement: 'dock', scroll: { offset: 0, bodyRows: 40 }, view: {} }, requestId: 'read-along' })
  await ui.press({ key: 'read-last' })
  expect(asked).toBe(0) // no numbers or symbols: Haiku isn't asked
  expect((sent[0] as { say: unknown[] }).say).toEqual([])
  last = 'Released v0.9.1 today.'
  await ui.press({ key: 'read-last' })
  await ui.press({ key: 'read-last' })
  expect(toasts).toEqual([])
  expect(asked).toBe(1) // asked once per message
  expect((sent[2] as { say: unknown[] }).say).toEqual([['v0.9.1', 'version zero point nine point one']])
})

test('a table wider than a narrow conversation column (a pane docked) still gets the background', { options: { highlight: '#7d1010/#ffffff' } }, async ($, on) => {
  const clock = mock.clock(on)
  mock.env(on, { USER: 'tester' })
  const reply = '| Engine | Runs on | Languages | Notes |\n|---|---|---|---|\n| kokoro | Kokoro ONNX on the CPU | English and Japanese | fast and natural sounding |\n| espeak | eSpeak NG | many | robotic but always there |'
  on('process.run', async () => ({ value: { exitCode: 0, stdout: 'ok', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }))
  on('http.fetch', async ($, e) => {
    const status = e.url.endsWith('/status') ? { state: 'playing', key: messageKey('a', reply), label: 'reply', text: 'kokoro, Kokoro ONNX on the CPU, English and Japanese, fast and natural sounding.', sentence: 0, sentences: 2, queue: 0 } : { state: 'idle', queue: 0 }
    return { value: { status: 200, ok: true, headers: {}, text: JSON.stringify(status) } }
  })
  on('ui.render', () => ({ type: 'engine', ref: 0 }))
  on('session.start', async ($, e) => ({ cwd: e.cwd }))
  on('command.register', async ($, e) => ({ value: { command: e.name } }))
  on('ui.status', async () => ({ value: undefined }))
  await $.session.start({ cwd: '/tmp', surface: 'terminal', isInteractive: true })
  await clock.advance(3300)
  const ui = await $.ui.mount({ plugin: 'read-along', surface: 'terminal', component: 'AssistantMessage', props: { text: reply, isFirstOfReply: true }, viewport: { columns: 66, rows: 44, isFullscreen: true }, requestId: 't1' })
  const drawn = JSON.stringify(await ui.drawn())
  expect(drawn).toContain('"backgroundColor":"#7d1010"')
})

test('a table too wide for the column gets narrower columns, as Claude Code fits its own', async () => {
  const lines = ['| Engine | Notes |', '|---|---|', '| kokoro | fast and natural sounding |', '| espeak | robotic but always there |']
  const t = layoutTable(lines, 2)!
  expect(t.widths).toEqual([6, 25])
  expect(fitColumns(t, 38)).toEqual([6, 25]) // fits whole: 6 + 25 + 7 for the borders
  expect(fitColumns(t, 30)).toEqual([6, 17]) // each column its longest word, the rest to the one that wants more
  expect(fitColumns(t, 20)).toEqual([6, 7]) // not even the words fit: shrunk, words broken
  expect(fitColumns(t, 10)).toBeUndefined() // under two cells a column
})

test('a cell wraps between words, keeps its styles, and breaks a word only when it alone is too wide', async () => {
  const runs = inlineRuns('fast **and natural** sounding', 0, 29, { start: 0, end: 29 })
  const lines = wrapRuns(runs, 9)
  expect(lines.map(l => l.map(r => r.text).join(''))).toEqual(['fast and', 'natural', 'sounding'])
  expect(lines[0]).toEqual([
    { text: 'fast ', style: {}, isRead: true },
    { text: 'and', style: { bold: true }, isRead: true },
  ])
  expect(lines[1]).toEqual([{ text: 'natural', style: { bold: true }, isRead: true }])
  expect(wrapRuns(inlineRuns('unbelievable', 0, 12, { start: 0, end: 0 }), 5).map(l => l.map(r => r.text).join(''))).toEqual(['unbel', 'ievab', 'le'])
  expect(wrapRuns(inlineRuns('日本語です', 0, 5, { start: 0, end: 0 }), 5).map(l => l.map(r => r.text).join(''))).toEqual(['日本', '語で', 'す'])
  expect(wrapRuns([], 4)).toEqual([[]])
})

test('this session\'s choices last with the conversation, only what changed', async ($, on) => {
  const writes: { key: string; value: unknown; lasts?: string }[] = []
  on('state.set', { plugin: 'read-along', key: 'prefs' }, async ($, e, next) => {
    writes.push({ key: e.key, value: e.value, ...(e.lasts ? { lasts: e.lasts } : {}) })
    return next(e)
  })
  mock.clock(on)
  const ui = await paneMount($, on)
  await ui.press({ key: 'mine-on' })
  expect(writes).toEqual([{ key: 'prefs', value: { autoReadMine: true }, lasts: 'transcript' }])
})

test('choices brought back from the transcript keep only known settings of the right type', async () => {
  const base = { voices: { main: 'auto' }, speed: 1.25, volume: 100, duckOthers: 'off', autoReadReplies: 'off', autoReadMine: false, readThinking: false, rewriteForSpeech: false, sayWaiting: false }
  expect(knownChoices({ speed: 1.5, volume: 'loud', voices: { main: 'kokoro:af_heart' }, evil: true }, base)).toEqual({ speed: 1.5, voices: { main: 'kokoro:af_heart' } })
  expect(knownChoices({ voices: { main: 3 } }, base)).toEqual({})
  expect(knownChoices(null, base)).toEqual({})
  expect(knownChoices('x', base)).toEqual({})
})

for (const sayWaiting of [true, false]) {
  test(`a permission prompt is said aloud once it opens, only with sayWaiting (${sayWaiting ? 'on' : 'off'})`, { options: { sayWaiting } }, async ($, on) => {
    mock.clock(on)
    mock.env(on, { USER: 'tester' })
    const said: string[] = []
    on('process.run', async () => ({ value: { exitCode: 0, stdout: 'ok', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }))
    on('http.fetch', async ($, e) => {
      if (e.url.endsWith('/speak')) said.push((JSON.parse(String(e.init?.body)) as { text: string }).text)
      return { value: { status: 200, ok: true, headers: {}, text: JSON.stringify({ state: 'idle', queue: 0 }) } }
    })
    on('session.start', async ($, e) => ({ cwd: e.cwd }))
    on('session.state', async ($, e) => ({ status: e.status }))
    on('command.register', async ($, e) => ({ value: { command: e.name } }))
    on('ui.status', async () => ({ value: undefined }))
    await $.session.start({ cwd: '/tmp', surface: 'terminal', isInteractive: true })
    await $.session.state({ status: 'busy' })
    await $.session.state({ status: 'waiting', waitingFor: 'permission prompt' })
    await $.session.state({ status: 'waiting', waitingFor: 'permission prompt' }) // the same wait, told again
    await $.session.state({ status: 'busy' })
    await $.session.state({ status: 'waiting', waitingFor: 'input needed' })
    await $.session.state({ status: 'waiting', waitingFor: 'permission prompt' })
    expect(said).toEqual(sayWaiting ? ['Claude is waiting for your permission.', 'Claude is waiting for your permission.'] : [])
  })
}
