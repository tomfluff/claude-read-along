import type { Register } from 'claude-code'
import { expect, mock, test } from 'claude-code/testing'
import type { TestBody } from 'claude-code/testing'

import { askFor, COLOURS, distance, nameIn, waitingText, placesOf, factoryDefaults, isColour, findSentence, findWord, fitColumns, formatVoices, gradientAt, highlightOf, knownChoices, inlineRuns, layoutTable, markSentence, messageKey, paintAt, parseColour, parseSayPairs, parseVoices, sentencePaint, splitAfter, STYLES, voiceLabel, voiceName, voiceRows, WORD_MARKS, wordPaint, wrapRuns } from '../hooks/register'

const REPLY = { text: 'The tmux server survived the forced kill.', isFirstOfReply: true }

// The kit runs tests where timers exist; the mod's own types have none.
declare const setTimeout: (fn: () => void, ms: number) => unknown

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
  // The mod answers its own row of the band: one row, not a column of rows.
  const row = (await ui.drawn()) as { type?: string; props?: { flexDirection?: string; flexWrap?: string } }
  expect(row.type).toBe('Box')
  expect(row.props?.flexWrap).toBe('nowrap')
  expect(row.props?.flexDirection).toBeUndefined()
})

test('the player setting names any of its places, the old names and none included', async () => {
  expect(placesOf('band')).toEqual(['band'])
  expect(placesOf('band+hint')).toEqual(['band', 'hint'])
  expect(placesOf('band+message')).toEqual(['band']) // the row under the message is the message buttons' now
  expect(placesOf('message, hint')).toEqual(['hint'])
  expect(placesOf('Above + Under')).toEqual(['band', 'hint'])
  expect(placesOf('none')).toEqual([])
  expect(placesOf('')).toEqual([])
})

test('the player under the prompt is short, at the end of the hint line, with the controls, idle or reading', { options: { player: 'hint' } }, async ($, on) => {
  const sets: unknown[] = []
  on('state.set', { plugin: 'read-along', key: 'prefs' }, async ($, e, next) => {
    sets.push(e.value)
    return next(e)
  })
  on('ui.render', () => ({ type: 'engine', ref: 0 }))
  const above = await $.ui.mount({ plugin: 'read-along', surface: 'terminal', component: 'AbovePrompt', props: { hasSurvey: false, isWorking: false, maxRows: 10, bodyColumns: 120 } as never })
  expect(await above.find({ key: 'last' })).toBeUndefined()
  // The hint line itself is the engine's, untouched: its pills stay live.
  const hint = JSON.stringify(await (await $.ui.mount({ plugin: 'read-along', surface: 'terminal', component: 'PromptHint', props: { isDraft: false, isWorking: false, hint: '? for shortcuts' } as never })).drawn())
  expect(hint).not.toContain('hint-last')
  const ui = await $.ui.mount({ plugin: 'read-along', surface: 'terminal', component: 'SessionMode', props: { modes: ['focus'] } })
  for (const key of ['hint-last', 'hint-settings', 'hint-voice', 'hint-slower', 'hint-faster', 'hint-auto']) expect(await ui.find({ key })).toBeDefined()
  const drawn = JSON.stringify(await ui.drawn())
  expect(drawn).toContain('"type":"engine"') // the slot's own drawing is kept: the footer's labels, another mod's
  expect(drawn).toContain('"·"') // and set apart
  expect(drawn).toContain('"flexWrap":"nowrap"') // one line
  expect(drawn).not.toContain('last reply') // glyphs, not words
  expect(drawn).toContain('"hotkey":"r"') // the only player at the prompt, so the keys are its
  // A press on auto-read takes the next of off, final and all.
  await ui.press({ key: 'hint-auto' })
  expect(sets.at(-1)).toEqual({ autoReadReplies: 'final' })
})

test('buttons: always keeps the buttons at the corner of every message', { options: { buttons: 'always' } }, async ($, on) => {
  on('ui.render', () => ({ type: 'engine', ref: 0 }))
  const ui = await $.ui.mount({ plugin: 'read-along', surface: 'terminal', component: 'AssistantMessage', props: REPLY, requestId: 'm9' })
  const drawn = JSON.stringify(await ui.drawn())
  for (const key of ['m9-play', 'm9-restart', 'm9-faster', 'm9-voice']) expect(drawn.split(`"key":"${key}"`).length - 1).toBe(1)
  expect(drawn).not.toContain('"display":"none"') // there without a pointer
  expect(drawn).toContain('"position":"absolute","top":0,"right":0') // at the corner, where hover shows them
})

test('buttons: glyph shows the buttons from an icon in colour at the message\'s right', { options: { buttons: 'glyph' } }, async ($, on) => {
  on('ui.render', () => ({ type: 'engine', ref: 0 }))
  const ui = await $.ui.mount({ plugin: 'read-along', surface: 'terminal', component: 'AssistantMessage', props: REPLY, requestId: 'm7' })
  const drawn = JSON.stringify(await ui.drawn())
  expect(drawn).toContain('"color":"magenta","weight":"bold"},"children":[" ♫ "]')
  expect(drawn).toContain('"display":"none"')
  expect(await ui.find({ key: 'm7-play' })).toBeDefined()
})

test('a player setting that names message, from before, still gives the buttons that stay', { options: { player: 'band+message' } }, async ($, on) => {
  on('ui.render', () => ({ type: 'engine', ref: 0 }))
  const ui = await $.ui.mount({ plugin: 'read-along', surface: 'terminal', component: 'AssistantMessage', props: REPLY, requestId: 'm6' })
  const drawn = JSON.stringify(await ui.drawn())
  expect(drawn.split('"key":"m6-play"').length - 1).toBe(1)
  expect(drawn).not.toContain('"display":"none"')
})

test('a player setting of message alone, from before, with the buttons off, still shows the buttons', { options: { player: 'message', buttons: 'off' } }, async ($, on) => {
  on('ui.render', () => ({ type: 'engine', ref: 0 }))
  const ui = await $.ui.mount({ plugin: 'read-along', surface: 'terminal', component: 'AssistantMessage', props: REPLY, requestId: 'm8' })
  expect(await ui.find({ key: 'm8-play' })).toBeDefined() // 0.9.2 showed the read under the message; nothing else shows a player here
})

test('moving off message saves the buttons first, so a refused save leaves the player as it was', { options: { player: 'band+message' } }, async ($, on) => {
  const sets: { key: string; value: unknown }[] = []
  on('config.set', async ($, e) => {
    sets.push({ key: e.key, value: e.value })
    return e.key === 'read-along.buttons' ? { value: undefined, deny: 'held by policy' } : { value: e.value }
  })
  on('ui.toast', async () => ({ value: undefined }))
  const ui = await paneMount($, on, 'player')
  await ui.press({ key: 'place-hint-on' })
  await ui.press({ key: 'buttons-hover' })
  expect(sets.filter(s => s.key === 'read-along.player')).toEqual([]) // `message` stays named, so the buttons stay
})

test('two presses on auto-read or on the voice before a redraw both land', { options: { player: 'hint', voices: 'main=auto, kokoro:af_heart, kokoro:am_adam' } }, async ($, on) => {
  const writes: { autoReadReplies?: string; voices?: Record<string, string> }[] = []
  on('state.set', { plugin: 'read-along', key: 'prefs' }, async ($, e, next) => {
    writes.push(e.value as never)
    return next(e)
  })
  on('ui.render', () => ({ type: 'engine', ref: 0 }))
  const ui = await $.ui.mount({ plugin: 'read-along', surface: 'terminal', component: 'SessionMode', props: { modes: [] } })
  await Promise.all([ui.press({ key: 'hint-auto' }), ui.press({ key: 'hint-auto' })])
  expect(writes.at(-1)?.autoReadReplies).toBe('all') // off, then final, then all
  await Promise.all([ui.press({ key: 'hint-voice' }), ui.press({ key: 'hint-voice' })])
  expect(writes.at(-1)?.voices?.main).toBe('kokoro:am_adam')
})

test('while a read plays, the player under the prompt has its controls, and leaves the keys to the band', { options: { player: 'band+hint' } }, async ($, on) => {
  await mountReading($, on, 'One. Two.', 'One.', 'hp')
  const under = await $.ui.mount({ plugin: 'read-along', surface: 'terminal', component: 'SessionMode', props: { modes: [] } })
  for (const key of ['hint-toggle', 'hint-stop', 'hint-back', 'hint-forward', 'hint-settings']) expect(await under.find({ key })).toBeDefined()
  expect(await under.find({ key: 'hint-last' })).toBeUndefined()
  expect(JSON.stringify(await under.drawn())).not.toContain('"hotkey"')
})

test('in a narrow column the players give up auto-read and the speed before they wrap', { options: { player: 'band+hint' } }, async ($, on) => {
  on('ui.render', () => ({ type: 'engine', ref: 0 }))
  const above = async (columns: number) => JSON.stringify(await (await $.ui.mount({ plugin: 'read-along', surface: 'terminal', component: 'AbovePrompt', props: { hasSurvey: false, isWorking: false, maxRows: 10, bodyColumns: columns } as never })).drawn())
  expect(await above(120)).toContain('auto-read off')
  const narrow = await above(52)
  expect(narrow).not.toContain('auto-read off')
  expect(narrow).not.toContain('1.25×') // the speed's figure next,
  expect(narrow).toContain('"key":"faster"')
  const tight = await above(44)
  expect(tight).not.toContain('"key":"faster"') // then its buttons,
  for (const row of [narrow, tight]) for (const key of ['last', 'settings']) expect(row).toContain(`"key":"${key}"`) // never these
  const under = async (columns: number) => $.ui.mount({ plugin: 'read-along', surface: 'terminal', component: 'SessionMode', props: { modes: ['accept edits'] }, viewport: { columns, rows: 30, isFullscreen: true } } as never)
  expect(await (await under(120)).find({ key: 'hint-auto' })).toBeDefined()
  const short = await under(60)
  expect(await short.find({ key: 'hint-auto' })).toBeUndefined()
  expect(await short.find({ key: 'hint-last' })).toBeDefined()
})

test('without the player under the prompt, the footer is the engine\'s own', async ($, on) => {
  on('ui.render', () => ({ type: 'engine', ref: 0 }))
  const ui = await $.ui.mount({ plugin: 'read-along', surface: 'terminal', component: 'SessionMode', props: { modes: [] } })
  expect(JSON.stringify(await ui.drawn())).not.toContain('hint-')
})

test('with the player above and under the prompt, the keys go to one and no button is drawn twice', { options: { player: 'band+hint' } }, async ($, on) => {
  on('ui.render', () => ({ type: 'engine', ref: 0 }))
  const above = JSON.stringify(await (await $.ui.mount({ plugin: 'read-along', surface: 'terminal', component: 'AbovePrompt', props: { hasSurvey: false, isWorking: false, maxRows: 10, bodyColumns: 120 } as never })).drawn())
  const under = JSON.stringify(await (await $.ui.mount({ plugin: 'read-along', surface: 'terminal', component: 'SessionMode', props: { modes: [] } })).drawn())
  expect(above).toContain('"hotkey":"r"')
  expect(under).not.toContain('"hotkey"')
  for (const key of ['last', 'settings', 'voice', 'slower', 'faster']) {
    expect(above).toContain(`"key":"${key}"`)
    expect(under).toContain(`"key":"hint-${key}"`)
    expect(under).not.toContain(`"key":"${key}"`)
  }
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

/** The sentence's paint for a `highlight` and `highlightColor` setting, as the mod reads them. */
const paintOf = (highlight: string, colour = 'accent') => {
  const chosen = highlightOf(highlight, colour)
  return sentencePaint(chosen.style, chosen.colour)
}

test('the style and the colour are set apart: a style keeps the colour, a colour keeps the style', async () => {
  expect(paintOf('reverse')).toEqual({ inverse: true })
  expect(paintOf('reverse', '#7d1010/#ffffff')).toEqual({ inverse: true }) // reverse takes no colour
  expect(paintOf('none', 'marker')).toEqual({})
  // One colour of one's own, under each style.
  expect(paintOf('background', '#7d1010/#ffffff')).toEqual({ backgroundColor: '#7d1010', color: '#ffffff' })
  expect(paintOf('underline', '#7d1010/#ffffff')).toEqual({ underline: true, color: '#7d1010' })
  expect(paintOf('bold', '#7d1010/#ffffff')).toEqual({ weight: 'bold', color: '#7d1010' })
  // The colours by name; theme colours follow the theme.
  expect(paintOf('background', 'Accent')).toEqual({ backgroundColor: 'suggestion', color: 'inverseText' })
  expect(paintOf('underline', 'accent')).toEqual({ underline: true, color: 'suggestion' })
  expect(paintOf('bold', 'red')).toEqual({ weight: 'bold', color: 'error' })
  expect(paintOf('underline', 'plain')).toEqual({ underline: true, color: 'text' }) // underlined, in the text's own colour
  // A hex background alone gets the text colour that reads on it.
  expect(paintOf('background', '#ffe066')).toEqual({ backgroundColor: '#ffe066', color: '#1a1a1a' })
  expect(paintOf('background', '#202040')).toEqual({ backgroundColor: '#202040', color: '#ffffff' })
  expect(paintOf('background', 'yellow')).toEqual({ backgroundColor: 'yellow' })
  // Gradients: a background's, or the text's under the other styles; names no hex can mix leave the first.
  expect(paintOf('background', 'sunset')).toEqual({ gradient: ['#ff5f6d', '#ffc371'], color: '#1a1a1a' })
  expect(paintOf('background', '#000000>#ffffff>#000000/#ff0000')).toEqual({ gradient: ['#000000', '#ffffff', '#000000'], color: '#ff0000' })
  expect(paintAt(paintOf('underline', '#000000>#ffffff'), 1)).toEqual({ underline: true, color: '#ffffff' })
  expect(paintOf('background', 'red>blue')).toEqual({ backgroundColor: 'red' })
  for (const style of STYLES) for (const name of Object.keys(COLOURS)) expect(Object.keys(sentencePaint(style, name)).length > 0).toBe(style !== 'none')
})

test('a highlight from 0.9.2, which held the colour itself, is still a background in that colour', async () => {
  expect(highlightOf('#7d1010/#ffffff', 'accent')).toEqual({ style: 'background', colour: '#7d1010/#ffffff' })
  expect(paintOf('yellow')).toEqual({ backgroundColor: 'yellow' })
  expect(paintOf('#f1fa8c/#282a36')).toEqual({ backgroundColor: '#f1fa8c', color: '#282a36' })
  expect(paintOf('marker')).toEqual({ backgroundColor: '#ffe066', color: '#1a1a1a' })
  expect(highlightOf('', 'marker')).toEqual({ style: 'reverse', colour: 'marker' })
  expect(highlightOf(' Underline ', 'marker')).toEqual({ style: 'underline', colour: 'marker' })
})

test('a colour a person mistyped still draws, and a colour gets the text that reads best on it', async () => {
  for (const v of ['/', '/#ffffff', ' / ', '>', 'constructor', '__proto__']) {
    for (const style of STYLES) {
      const paint = sentencePaint(style, v)
      for (const colour of [paint.backgroundColor, paint.color]) expect(colour === undefined || /\S/.test(colour)).toBe(true)
      expect(paint.gradient).toBeUndefined()
    }
  }
  expect(paintOf('background', '/')).toEqual({ backgroundColor: 'suggestion', color: 'inverseText' }) // nothing to paint with: the accent
  expect(paintOf('background', 'constructor')).toEqual({ backgroundColor: 'constructor' }) // a colour's name as far as the mod knows
  // Mid-tones: dark text reads better than white on each of these (WCAG contrast).
  expect(paintOf('background', '#ff5f6d').color).toBe('#1a1a1a')
  expect(paintOf('background', '#f97316').color).toBe('#1a1a1a')
  expect(paintOf('background', '#1d4ed8').color).toBe('#ffffff')
  // A gradient whose ends want different text gets it per stop.
  expect(paintOf('background', '#1d4ed8>#ffe066').color).toBeUndefined()
  expect(paintAt(paintOf('background', '#1d4ed8>#ffe066'), 0).color).toBe('#ffffff')
  expect(paintAt(paintOf('background', '#1d4ed8>#ffe066'), 1).color).toBe('#1a1a1a')
})

test('the word being heard always shows inside its sentence', async () => {
  for (const style of STYLES) expect(wordPaint('off', style, 'marker')).toBeUndefined()
  // On top of the sentence's own paint.
  expect(wordPaint('underline', 'background', '#7d1010/#ffffff')).toEqual({ backgroundColor: '#7d1010', color: '#ffffff', underline: true })
  expect(wordPaint('bold', 'reverse', 'accent')).toEqual({ inverse: true, weight: 'bold' })
  expect(wordPaint('underline', 'none', 'accent')).toEqual({ underline: true })
  // A block in a sentence on a colour: that colour a step away, never the colours swapped, the text still reading.
  expect(wordPaint('block', 'background', '#7d1010/#ffffff')).toEqual({ backgroundColor: '#ad2f29', color: '#ffffff' })
  const ratio = (a: string, b: string) => {
    const lum = (hex: string) => {
      const [r = 0, g = 0, bl = 0] = [1, 3, 5].map(k => parseInt(hex.slice(k, k + 2), 16) / 255).map(v => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
      return 0.2126 * r + 0.7152 * g + 0.0722 * bl
    }
    const [hi = 0, lo = 0] = [lum(a), lum(b)].sort((x, y) => y - x)
    return (hi + 0.05) / (lo + 0.05)
  }
  for (const mode of ['dark', 'light'] as const)
    for (const style of STYLES)
      for (const colour of [...Object.keys(COLOURS), '#7d1010', '#7d1010/#ffffff', '#ff5f6d', '#808080', '#000000', '#ffffff', 'yellow']) {
        const sentence = sentencePaint(style, colour)
        const block = wordPaint('block', style, colour, mode)!
        expect(block.inverse).toBeUndefined()
        for (const t of [0, 0.5, 1]) {
          const at = paintAt(block, t, mode)
          expect(at).not.toEqual(paintAt(sentence, t, mode))
          expect(ratio(at.backgroundColor ?? '', at.color ?? '')).toBeGreaterThanOrEqual(4.5) // the word reads
          // Seen, without glare: off the sentence's colour, but nowhere near the black-on-white of swapped colours.
          const under = paintAt(sentence, t, mode).backgroundColor
          // Reversed, the sentence's background is the theme's text colour.
          if (style === 'reverse') expect(ratio(at.backgroundColor ?? '', mode === 'dark' ? '#ffffff' : '#000000')).toBeGreaterThan(1.15)
          if (under?.startsWith('#')) {
            expect(ratio(at.backgroundColor ?? '', under)).toBeGreaterThan(1.15)
            expect(ratio(at.backgroundColor ?? '', under)).toBeLessThan(3)
          }
        }
      }
  // The shade is the person's to set where what was worked out looks wrong: it steps their way, and the text still reads.
  const lightness = (hex: string) => [1, 3, 5].reduce((n, k) => n + parseInt(hex.slice(k, k + 2), 16), 0)
  for (const colour of ['#7d1010/#ffffff', 'marker', 'accent', 'soft', '#808080']) {
    const base = lightness(colour === '#7d1010/#ffffff' ? '#7d1010' : colour === 'marker' ? '#ffe066' : colour === 'accent' ? '#b1b9f9' : colour === 'soft' ? '#505050' : colour)
    for (const shade of ['lighter', 'darker'] as const) {
      const block = wordPaint('block', 'background', colour, 'dark', shade)!
      // A colour with no room that way (lighter than a marker's yellow) is as worked out instead.
      if (JSON.stringify(block) !== JSON.stringify(wordPaint('block', 'background', colour))) expect(lightness(block.backgroundColor ?? '') > base).toBe(shade === 'lighter')
      expect(ratio(block.backgroundColor ?? '', block.color ?? '')).toBeGreaterThanOrEqual(4.5)
    }
  }
  expect(wordPaint('block', 'background', '#7d1010/#ffffff', 'dark', 'darker')).not.toEqual(wordPaint('block', 'background', '#7d1010/#ffffff'))
  expect(wordPaint('block', 'background', '#ffffff', 'dark', 'lighter')).toEqual(wordPaint('block', 'background', '#ffffff')) // no room that way: as worked out
  for (const style of ['underline', 'reverse', 'none'] as const) {
    const [lighter, darker] = (['lighter', 'darker'] as const).map(shade => wordPaint('block', style, 'accent', 'dark', shade)!)
    expect(lightness(lighter?.backgroundColor ?? '')).toBeGreaterThan(lightness(darker?.backgroundColor ?? ''))
    for (const block of [lighter, darker]) expect(ratio(block?.backgroundColor ?? '', block?.color ?? '')).toBeGreaterThanOrEqual(4.5)
  }
  const along = wordPaint('block', 'background', 'sunset', 'dark', 'darker')!
  expect(lightness(paintAt(along, 0.5).backgroundColor ?? '')).toBeLessThan(lightness(paintAt(sentencePaint('background', 'sunset'), 0.5).backgroundColor ?? ''))
  // A theme colour is worked out from the theme in force: lighter text on a light theme's accent, darker on a dark one's.
  expect(wordPaint('block', 'background', 'accent', 'dark')).not.toEqual(wordPaint('block', 'background', 'accent', 'light'))
  // A colour only the terminal knows keeps the sentence's own, the word underlined and bold.
  expect(wordPaint('block', 'background', 'ansi256(12)')).toEqual({ backgroundColor: 'ansi256(12)', underline: true, weight: 'bold' })
  // A mark the sentence carries already would not show: a block instead, the mark kept.
  expect(wordPaint('underline', 'underline', 'marker')).toEqual(wordPaint('block', 'underline', 'marker'))
  expect(wordPaint('bold', 'bold', 'marker')?.backgroundColor).toMatch(/^#/)
  // No mark is the sentence's own paint, whatever the style.
  for (const style of STYLES) for (const mark of WORD_MARKS) if (mark !== 'off') expect(wordPaint(mark, style, 'accent')).not.toEqual(sentencePaint(style, 'accent'))
})

test('a word of the sentence heard is found in the markdown, markup and all', async () => {
  const raw = 'Intro.\n\n- [x] The **read-along** plugin, at `v0.9.1`, reads → replies.'
  const sentence = 'The read-along plugin, at v0.9.1, reads to replies.'
  const where = findSentence(raw, sentence)
  if (!where) throw new Error('the sentence was not found')
  const word = (text: string) => {
    const at = findWord(where, { start: sentence.indexOf(text), end: sentence.indexOf(text) + text.length })
    return at && raw.slice(at.start, at.end)
  }
  expect(word('The')).toBe('The')
  expect(word('read-along')).toBe('read-along') // a word between two spaces, whole
  expect(word('plugin,')).toBe('plugin')
  expect(word('v0.9.1,')).toBe('v0.9.1')
  expect(word('to')).toBe('reads') // the service's word for the arrow: the mark stays on the word before
  expect(word('replies.')).toBe('replies')
  // The runs carry the word inside the sentence.
  const at = findWord(where, { start: sentence.indexOf('plugin'), end: sentence.indexOf('plugin') + 7 })
  const runs = inlineRuns(raw, raw.indexOf('The'), raw.length, where, at)
  expect(runs.filter(r => r.isWord).map(r => r.text)).toEqual(['plugin'])
  expect(runs.every(r => r.isRead)).toBe(true)
})

test('a gradient mixes between its nearest stops', async () => {
  expect(gradientAt(['#000000', '#ffffff'], 0)).toBe('#000000')
  expect(gradientAt(['#000000', '#ffffff'], 1)).toBe('#ffffff')
  expect(gradientAt(['#000000', '#ffffff'], 0.5)).toBe('#808080')
  expect(gradientAt(['#000', '#f00', '#000'], 0.5)).toBe('#ff0000')
  expect(gradientAt(['#000000', '#ffffff'], 7)).toBe('#ffffff')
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
  // The player under the prompt stands in, the keys with it.
  const under = JSON.stringify(await (await $.ui.mount({ plugin: 'read-along', surface: 'terminal', component: 'SessionMode', props: { modes: [] } })).drawn())
  expect(under).toContain('"key":"hint-last"')
  expect(under).toContain('"hotkey":"r"')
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

test("the line being read keeps bold, italics, links, code and strikethrough, as Claude Code's Markdown draws them", async () => {
  const raw = 'Use **bold** and _it_ with [a link](https://x.y) and `code`, ~~gone~~. Next one 🎉 here.'
  const read = { start: 0, end: raw.indexOf('Next') - 1 }
  const runs = inlineRuns(raw, 0, raw.length, read)
  const text = runs.map(r => r.text).join('')
  expect(text).toBe('Use bold and it with a link and code, gone. Next one 🎉 here.')
  const styleOf = (t: string) => runs.find(r => r.text.includes(t))?.style
  expect(styleOf('bold')).toEqual({ bold: true })
  expect(styleOf('it ')).toBeUndefined() // "it" is its own run
  expect(runs.find(r => r.text === 'it')?.style).toEqual({ italic: true })
  expect(styleOf('a link')).toEqual({ link: true })
  expect(styleOf('gone')).toEqual({ strikethrough: true })
  expect(styleOf('code')).toEqual({ code: true }) // backticks gone, its colour kept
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

test('a line break inside the lines read stays one, without the next line\'s indent or quote mark', async () => {
  const raw = '> First half\n> second half.'
  expect(inlineRuns(raw, 2, raw.length, { start: 2, end: raw.length }).map(r => r.text).join('')).toBe('First half\nsecond half.')
})

/** A reply mounted while `sentence` of it is heard, under the test's options. */
const mountReading = async ($: Parameters<TestBody>[0], on: Parameters<TestBody>[1], reply: string, sentence: string, id: string, columns = 80, word?: [number, number]) => {
  const clock = mock.clock(on)
  mock.env(on, { USER: 'tester' })
  on('process.run', async () => ({ value: { exitCode: 0, stdout: 'ok', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }))
  on('http.fetch', async ($, e) => {
    const status = e.url.endsWith('/status') ? { state: 'playing', key: messageKey('a', reply), label: 'reply', text: sentence, word: word ?? null, sentence: 0, sentences: 2, queue: 0 } : { state: 'idle', queue: 0 }
    return { value: { status: 200, ok: true, headers: {}, text: JSON.stringify(status) } }
  })
  on('ui.render', () => ({ type: 'engine', ref: 0 }))
  on('session.start', async ($, e) => ({ cwd: e.cwd }))
  on('command.register', async ($, e) => ({ value: { command: e.name } }))
  on('ui.status', async () => ({ value: undefined }))
  await $.session.start({ cwd: '/tmp', surface: 'terminal', isInteractive: true })
  await clock.advance(3300)
  const ui = await $.ui.mount({ plugin: 'read-along', surface: 'terminal', component: 'AssistantMessage', props: { text: reply, isFirstOfReply: true }, viewport: { columns, rows: 44, isFullscreen: true }, requestId: id })
  return JSON.stringify(await ui.drawn())
}

for (const buttons of ['hover', 'always']) {
  test(`the ${buttons} buttons park on the message's first row in view`, { options: { buttons } }, async ($, on) => {
    mock.clock(on)
    mock.env(on, { USER: 'tester' })
    on('process.run', async () => ({ value: { exitCode: 0, stdout: 'ok', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }))
    on('http.fetch', async () => ({ value: { status: 200, ok: true, headers: {}, text: JSON.stringify({ state: 'idle', queue: 0 }) } }))
    on('ui.render', () => ({ type: 'engine', ref: 0 }))
    const draw = async (onScreen: { first: number; last: number; of: number } | null, id: string) =>
      JSON.stringify(await (await $.ui.mount({ plugin: 'read-along', surface: 'terminal', component: 'AssistantMessage', props: { text: 'One. Two.', isFirstOfReply: true, onScreen }, viewport: { columns: 80, rows: 44, isFullscreen: true }, requestId: id })).drawn())
    expect(await draw({ first: 7, last: 30, of: 40 }, 'scrolled')).toContain('"position":"absolute","top":7,"right":0') // the top scrolled away: the window's top
    expect(await draw({ first: 0, last: 20, of: 40 }, 'whole')).toContain('"position":"absolute","top":0,"right":0') // its top in view
    expect(await draw(null, 'away')).toContain('"position":"absolute","top":0,"right":0')
  })
}

test('a summary block, read as shown, is highlighted like any reply', async ($, on) => {
  const clock = mock.clock(on)
  mock.env(on, { USER: 'tester' })
  const summary = 'Checked the tests. All pass.'
  on('process.run', async () => ({ value: { exitCode: 0, stdout: 'ok', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }))
  on('http.fetch', async ($, e) => {
    const status = e.url.endsWith('/status') ? { state: 'playing', key: messageKey('a', summary), label: 'reply', text: 'All pass.', word: null, sentence: 1, sentences: 2, queue: 0 } : { state: 'idle', queue: 0 }
    return { value: { status: 200, ok: true, headers: {}, text: JSON.stringify(status) } }
  })
  on('ui.render', () => ({ type: 'engine', ref: 0 }))
  on('session.start', async ($, e) => ({ cwd: e.cwd }))
  on('command.register', async ($, e) => ({ value: { command: e.name } }))
  on('ui.status', async () => ({ value: undefined }))
  await $.session.start({ cwd: '/tmp', surface: 'terminal', isInteractive: true })
  await clock.advance(3300)
  const ui = await $.ui.mount({ plugin: 'read-along', surface: 'terminal', component: 'AssistantMessage', props: { text: summary, isFirstOfReply: true, isSummary: true }, viewport: { columns: 80, rows: 44, isFullscreen: true }, requestId: 'sum' })
  const drawn = JSON.stringify(await ui.drawn())
  expect(drawn).toContain('"inverse":true')
  expect(drawn).toContain('"key":"sum-stop"') // and it has the message's buttons
})

test('a heading being read keeps its look: an h1 bold, italic and underlined', async ($, on) => {
  const drawn = await mountReading($, on, '# Setting up\n\nKokoro runs here.', 'Setting up', 'h1')
  expect(drawn).toContain('"weight":"bold","italic":true,"underline":true')
  expect(drawn).toContain('"inverse":true')
})

test("a task's checkbox stays in the marker, and the highlight starts after it", async ($, on) => {
  const drawn = await mountReading($, on, '- [x] Read a table.\n- [ ] Try Japanese.', 'Read a table.', 'task')
  expect(drawn).toContain('"- [x] "')
  expect(drawn).toContain('"inverse":true},"children":["Read a table."]')
})

test('a quote being read keeps its dim bar and italics', async ($, on) => {
  const drawn = await mountReading($, on, 'Before.\n\n> Note: it takes longer.', 'Note: it takes longer.', 'quote')
  expect(drawn).toContain('"▎ "')
  expect(drawn).toContain('"italic":true')
})

test('looks: the word being heard is marked inside the sentence, in a line and in a table', { options: { highlight: 'background', highlightColor: '#7d1010/#ffffff', highlightWord: 'block' } }, async ($, on) => {
  const drawn = await mountReading($, on, 'Intro line.\n\n- First **item** here. Second sentence.', 'First item here.', 'word', 80, [6, 10])
  expect(drawn).toContain('"backgroundColor":"#7d1010","color":"#ffffff"},"children":["First "]')
  expect(drawn).toContain('"weight":"bold","backgroundColor":"#ad2f29","color":"#ffffff"},"children":["item"]') // the word: the colour a step lighter, its bold kept
  expect(drawn).toContain('"backgroundColor":"#7d1010","color":"#ffffff"},"children":[" here."]')
})

test('looks: the block shade chosen reaches the word being heard', { options: { highlight: 'background', highlightColor: '#7d1010/#ffffff', highlightWord: 'block', highlightWordShade: 'darker' } }, async ($, on) => {
  const drawn = await mountReading($, on, 'Intro line.\n\n- First **item** here. Second sentence.', 'First item here.', 'shade', 80, [6, 10])
  const darker = wordPaint('block', 'background', '#7d1010/#ffffff', 'dark', 'darker')!
  expect(darker.backgroundColor).not.toBe('#ad2f29')
  expect(drawn).toContain(`"backgroundColor":"${darker.backgroundColor}","color":"${darker.color}"},"children":["item"]`)
})

test('looks: on a light theme the word is worked out from its colours, and the buttons that stay sit on its ground', { options: { highlight: 'background', highlightColor: 'accent', highlightWord: 'block', buttons: 'always' } }, async ($, on) => {
  on('config.list', async () => ({ value: [{ key: 'theme', value: 'light' }] as never }))
  const drawn = await mountReading($, on, 'Intro line.\n\n- First **item** here. Second sentence.', 'First item here.', 'light', 80, [6, 10])
  const light = wordPaint('block', 'background', 'accent', 'light')!
  expect(light).not.toEqual(wordPaint('block', 'background', 'accent', 'dark'))
  expect(drawn).toContain(`"backgroundColor":"${light.backgroundColor}","color":"${light.color}"},"children":["item"]`)
  expect(drawn).toContain('"position":"absolute","top":0,"right":0,"columnGap":1,"flexWrap":"nowrap","backgroundColor":"white"')
})

test('on a theme the table does not hold, a word block is the colour as it is, the sentence\'s marks kept, and a light one lays the buttons on white', { options: { buttons: 'always' } }, async ($, on) => {
  expect(wordPaint('block', 'underline', '#7d1010', 'unknown')).toEqual({ underline: true, backgroundColor: '#7d1010', color: '#ffffff' })
  on('config.list', async () => ({ value: [{ key: 'theme', value: 'light-ansi' }] as never }))
  const drawn = await mountReading($, on, 'One. Two.', 'One.', 'la')
  expect(drawn).toContain('"position":"absolute","top":0,"right":0,"columnGap":1,"flexWrap":"nowrap","backgroundColor":"white"')
})

test('looks: on a theme the table does not hold, the word keeps the sentence\'s colours, underlined and bold', { options: { highlight: 'background', highlightColor: 'accent', highlightWord: 'block' } }, async ($, on) => {
  on('config.list', async () => ({ value: [{ key: 'theme', value: 'dark-ansi' }] as never }))
  const drawn = await mountReading($, on, 'Intro line.\n\n- First **item** here. Second sentence.', 'First item here.', 'ansi', 80, [6, 10])
  expect(drawn).toMatch(/"underline":true,[^}]*"weight":"bold"[^}]*\},"children":\["item"\]|"weight":"bold"[^}]*"underline":true[^}]*\},"children":\["item"\]/)
})

test('looks: in a table the word is marked in its own cell', { options: { highlight: 'underline', highlightColor: 'marker', highlightWord: 'bold' } }, async ($, on) => {
  const drawn = await mountReading($, on, '| A | B |\n|---|---|\n| one fine | two |\n| three | four |', 'one fine, two.', 'wordcell', 80, [4, 9])
  expect(drawn).toContain('"underline":true,"color":"#ffe066","weight":"bold"},"children":["fine"]')
  expect(drawn).toContain('"underline":true,"color":"#ffe066"},"children":["one "]')
  expect(drawn).toContain('"underline":true,"color":"#ffe066"},"children":["two"]')
})

test('looks: with the word unmarked, no word is kept, so no row redraws for one', async ($, on) => {
  const words: unknown[] = []
  on('state.set', { plugin: 'read-along', key: 'word' }, async ($, e, next) => {
    words.push(e.value)
    return next(e)
  })
  const drawn = await mountReading($, on, 'First item here. Second.', 'First item here.', 'noword', 80, [6, 10])
  expect(drawn).toContain('"inverse":true},"children":["First item here."]')
  expect(words).toEqual([])
})

/** A read of `reply` playing, its row on screen: what the clocks ask and the words they write. */
const wordClock = async ($: Parameters<TestBody>[0], on: Parameters<TestBody>[1], isOnScreen = true) => {
  const clock = mock.clock(on)
  mock.env(on, { USER: 'tester' })
  const reply = 'First item here. Second.'
  const seen = { asked: 0, state: 'playing', word: [0, 5] as [number, number] | null, words: [] as unknown[], key: messageKey('a', reply), clock }
  on('process.run', async () => ({ value: { exitCode: 0, stdout: 'ok', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }))
  on('http.fetch', async ($, e) => {
    if (e.url.endsWith('/status')) seen.asked += 1
    const status = e.url.endsWith('/status') ? { state: seen.state, key: seen.key, label: 'reply', text: 'First item here.', word: seen.state === 'playing' ? seen.word : null, sentence: 0, sentences: 2, queue: 0 } : { state: 'idle', queue: 0 }
    return { value: { status: 200, ok: true, headers: {}, text: JSON.stringify(status) } }
  })
  on('state.set', { plugin: 'read-along', key: 'word' }, async ($, e, next) => {
    seen.words.push(e.value)
    return next(e)
  })
  on('ui.render', () => ({ type: 'engine', ref: 0 }))
  on('session.start', async ($, e) => ({ cwd: e.cwd }))
  on('command.register', async ($, e) => ({ value: { command: e.name } }))
  on('ui.status', async () => ({ value: undefined }))
  await $.session.start({ cwd: '/tmp', surface: 'terminal', isInteractive: true })
  await clock.advance(3300) // the slow clock finds the read
  if (isOnScreen) await $.ui.mount({ plugin: 'read-along', surface: 'terminal', component: 'AssistantMessage', props: { text: reply, isFirstOfReply: true }, viewport: { columns: 80, rows: 44, isFullscreen: true }, requestId: 'clock' })
  return seen
}

test('looks: the word is asked for several times a second, only while it is marked, and written only when it changes', { options: { highlightWord: 'underline' } }, async ($, on) => {
  const seen = await wordClock($, on)
  const before = seen.asked
  await seen.clock.advance(1400)
  expect(seen.asked - before).toBeGreaterThan(8) // every 140 ms, where the slow clock alone asks every 400
  expect(seen.words).toEqual([{ key: seen.key, text: 'First item here.', start: 0, end: 5 }]) // the same word: one write
  seen.word = [6, 10]
  await seen.clock.advance(200)
  expect(seen.words.at(-1)).toEqual({ key: seen.key, text: 'First item here.', start: 6, end: 10 })
  expect(seen.words.length).toBe(2)
})

test('looks: with the word unmarked the fast clock asks nothing', async ($, on) => {
  const seen = await wordClock($, on)
  const before = seen.asked
  await seen.clock.advance(1400)
  expect(seen.asked - before).toBeLessThan(6) // the 400 ms clock alone
  expect(seen.words).toEqual([])
})

test('looks: a paused read clears the word and stops the fast clock', { options: { highlightWord: 'underline' } }, async ($, on) => {
  const seen = await wordClock($, on)
  await seen.clock.advance(600)
  seen.state = 'paused'
  await seen.clock.advance(900)
  expect(seen.words.at(-1)).toBe(null)
  const before = seen.asked
  await seen.clock.advance(1400)
  expect(seen.asked - before).toBeLessThan(6)
})

test("looks: a read whose message is not on this session's screen is not asked about several times a second", { options: { highlightWord: 'underline' } }, async ($, on) => {
  const seen = await wordClock($, on, false)
  const before = seen.asked
  await seen.clock.advance(1400)
  expect(seen.asked - before).toBeLessThan(6)
})

test('looks: the word is found past characters that take two UTF-16 units', { options: { highlight: 'background', highlightColor: '#7d1010/#ffffff', highlightWord: 'underline' } }, async ($, on) => {
  const drawn = await mountReading($, on, 'The 𝒳𝒴𝒵 value here. Second.', 'The 𝒳𝒴𝒵 value here.', 'astral', 80, [8, 13]) // code points, as the service counts
  expect(drawn).toContain('"underline":true},"children":["value"]')
})

test('a word the service may put in ("to", "code") is found when the markdown itself carries it', async () => {
  const raw = 'Earlier text to.\n\nTo run the `code` block, go **to** the page. Next one.'
  const sentence = 'To run the code block, go to the page.'
  const where = findSentence(raw, sentence)
  if (!where) throw new Error('not found')
  expect(raw.slice(where.start, where.end)).toBe('To run the `code` block, go **to** the page.')
  const at = (text: string, from = 0) => {
    const start = sentence.indexOf(text, from)
    const found = findWord(where, { start, end: start + text.length })
    return found && raw.slice(found.start, found.end)
  }
  expect(at('To')).toBe('To')
  expect(at('code')).toBe('code')
  expect(at('block,')).toBe('block')
  expect(at('to', 5)).toBe('to')
  // An arrow the service says as "to" is not in the markdown: the mark stays on the word before.
  const arrow = findSentence('Go from A → B now.', 'Go from A to B now.')
  if (!arrow) throw new Error('not found')
  const b = findWord(arrow, { start: 10, end: 12 })
  expect(b && 'Go from A → B now.'.slice(b.start, b.end)).toBe('A')
  // A word the service put in at a sentence's edge is not taken from the line or the sentence beside it.
  for (const [text, heard, want] of [
    ['Here is the link:\n\nhttps://example.com/x is the page.', 'link is the page.', 'is the page.'],
    ['Go from A →\n\nTo the page we go.', 'Go from A to', 'Go from A'],
    ['Move it. To B → and on.', 'To B to and on.', 'To B → and on.'],
  ] as const) {
    const found = findSentence(text, heard)
    expect(found && text.slice(found.start, found.end)).toBe(want)
  }
})

test('a part of a word written without spaces keeps its place in the markdown', async () => {
  const raw = '次に、これは日本語の文です。**次の文。**'
  const sentence = 'これは日本語の文です。'
  const where = findSentence(raw, sentence)
  if (!where) throw new Error('not found')
  const at = findWord(where, { start: 3, end: 6 })
  expect(at && raw.slice(at.start, at.end)).toBe('日本語')
})

test('what may be typed as a colour', async () => {
  for (const ok of ['marker', 'yellow', '#7d1010', '#abc', '#7d1010/#ffffff', '#ff5f6d>#ffc371', '#ff5f6d > #ffc371 / #1a1a1a', 'suggestion/inverseText', 'rgb(1,2,3)']) expect(isColour(ok)).toBe(true)
  for (const bad of ['', '#7d10', 'two words', '/', '>', '#12345g', 'a/b/c', 'no!']) expect(isColour(bad)).toBe(false)
  expect(isColour('ansi:red')).toBe(true)
  // The command takes a word a letter or two from a style for a slip, not a colour.
  expect(distance('underline', 'undrline')).toBe(1)
  expect(distance('bold', 'blod')).toBe(2)
  expect(distance('reverse', 'yellow')).toBeGreaterThan(2)
  for (const name of Object.keys(COLOURS)) for (const style of STYLES) expect(distance(style, name)).toBeGreaterThan(2)
})

test('looks: a gradient runs along the sentence, a bar marks the line, the rest dims', { options: { highlight: 'background', highlightColor: 'sunset', highlightMark: 'bar', dimRest: true } }, async ($, on) => {
  const drawn = await mountReading($, on, 'Intro line.\n\n- First item. Second sentence.\n- Third item.', 'First item.', 'look')
  expect(drawn).toContain('"backgroundColor":"#ff5f6d"') // its first character
  expect(drawn).toContain('"backgroundColor":"#ffc371"') // its last
  expect(drawn).toContain('{"color":"#ff5f6d"},"children":["▌') // the bar, in the gradient's first colour
  expect(drawn).toContain('{"dimColor":true},"children":[" Second sentence."]') // the line's other sentence
  expect(drawn).toContain('"text":"Intro line.","dimColor":true') // the lines around it
  expect(drawn).toContain('"text":"- Third item.","dimColor":true')
})

test('looks: in a table the gradient runs across the row, the bar marks it, the other rows dim', { options: { highlight: 'sunset', highlightMark: 'bar', dimRest: true } }, async ($, on) => {
  const drawn = await mountReading($, on, '| A | B |\n|---|---|\n| one | two |\n| three | four |', 'one, two.', 'g1')
  expect(drawn).toContain('"backgroundColor":"#ff5f6d"},"children":[" "]') // the row's first cell of padding
  expect(drawn).toContain('"backgroundColor":"#ffc371"},"children":[" "]') // its last
  expect(drawn).toContain('{"color":"#ff5f6d"},"children":["▌')
  expect(drawn).toContain('{"dimColor":true},"children":["three"]')
  expect(drawn).not.toContain('{"dimColor":true},"children":["one"]')
})

test("looks: with the rest dimmed, a table elsewhere in the message is drawn dim too (Claude Code's Markdown won't dim one)", { options: { dimRest: true } }, async ($, on) => {
  const drawn = await mountReading($, on, 'First. Second.\n\n| A | B |\n|---|---|\n| one | two |', 'First.', 'dimtable')
  expect(drawn).toContain('"dimColor":true},"children":["┌')
  expect(drawn).not.toContain('| one | two |')
})

test('looks: the bar and the box take the colour under every style', { options: { highlight: 'reverse', highlightColor: 'marker', highlightMark: 'bar' } }, async ($, on) => {
  const drawn = await mountReading($, on, 'One. Two.', 'One.', 'bar1')
  expect(drawn).toContain('{"color":"#ffe066"},"children":["▌')
  expect(drawn).toContain('"inverse":true},"children":["One."]')
})

test('looks: a box frames the line being read', { options: { highlight: 'marker', highlightMark: 'box' } }, async ($, on) => {
  const drawn = await mountReading($, on, 'One. Two.', 'One.', 'box1')
  expect(drawn).toContain('"borderStyle":"round","borderColor":"#ffe066"')
})

test('looks: in a table, a box colours the rules around the row being read', { options: { highlight: 'marker', highlightMark: 'box' } }, async ($, on) => {
  const table = '| A | B |\n|---|---|\n| one | two |\n| three | four |'
  const inTable = await mountReading($, on, table, 'one, two.', 'box2')
  const rule = '{"color":"#ffe066"},"children":["├───────┼──────┤"]'
  expect(inTable.split(rule).length - 1).toBe(2) // the rule above the row and the one below
  expect(inTable).toContain('{"type":"Text","children":["┌───────┬──────┐"]}') // not next to the row: plain
})

test('looks: a box around a table\'s last row colours the table\'s bottom rule', { options: { highlight: 'marker', highlightMark: 'box' } }, async ($, on) => {
  const last = await mountReading($, on, '| A | B |\n|---|---|\n| one | two |\n| three | four |', 'three, four.', 'box3')
  expect(last).toContain('{"color":"#ffe066"},"children":["└───────┴──────┘"]')
  expect(last.split('{"color":"#ffe066"},"children":["├───────┼──────┤"]').length - 1).toBe(1)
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
const paneMount = async ($: Parameters<TestBody>[0], on: Parameters<TestBody>[1], tab?: 'auto' | 'look' | 'player') => {
  mock.env(on, { USER: 'tester' })
  on('process.run', async () => ({ value: { exitCode: 0, stdout: 'ok', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }))
  on('http.fetch', async () => ({ value: { status: 200, ok: true, headers: {}, text: JSON.stringify({ state: 'idle', queue: 0 }) } }))
  on('session.start', async ($, e) => ({ cwd: e.cwd }))
  on('command.register', async ($, e) => ({ value: { command: e.name } }))
  on('ui.status', async () => ({ value: undefined }))
  await $.session.start({ cwd: '/tmp', surface: 'terminal', isInteractive: true })
  const ui = await $.ui.mount({ plugin: 'read-along', surface: 'terminal', component: 'Pane', props: { title: 'Read-along', isFocused: true, bodyColumns: 100, placement: 'dock', scroll: { offset: 0, bodyRows: 40 }, view: {} }, requestId: 'read-along' })
  if (tab) await ui.press({ key: `tab-${tab}` }) // the pane opens on Voice
  return ui
}

test('by default the settings show the main voice alone, the other languages a click away', async ($, on) => {
  const drawn = await paneSetup($, on)
  expect(drawn).not.toContain('"key":"row-group-ja"')
  expect(drawn).toContain('"key":"add-ja","label":"Japanese"') // under Add language
  expect(drawn).toContain('"label":"Hebrew"')
  // The actions sit under the settings: read and stop, then save and reset.
  const at = (label: string) => drawn.indexOf(`"label":"${label}"`)
  expect(at('more…')).toBeLessThan(at('▶ read last reply'))
  expect(at('■ stop')).toBeLessThan(at('save as defaults'))
  expect(at('save as defaults')).toBeLessThan(at('reset…'))
  // The settings scroll between the tabs and the buttons that act, which stay put.
  expect(at('Look')).toBeLessThan(drawn.indexOf('"overflowY":"scroll"'))
  expect(drawn.indexOf('"overflowY":"scroll"')).toBeLessThan(at('more…'))
})

test('a reset question asked on one tab is dropped on going to another', async ($, on) => {
  const ui = await paneMount($, on)
  await ui.press({ key: 'reset' })
  expect(await ui.find({ key: 'reset-yes' })).toBeDefined()
  await ui.press({ key: 'tab-auto' })
  await ui.press({ key: 'tab-voice' })
  expect(await ui.find({ key: 'reset-yes' })).toBeUndefined()
})

test('the settings show one tab at a time, and help only on asking', async ($, on) => {
  on('config.set', async ($, e) => ({ value: e.value }))
  const toasts: string[] = []
  on('ui.toast', async ($, e) => {
    toasts.push(e.text)
    return { value: undefined }
  })
  const ui = await paneMount($, on)
  const voice = JSON.stringify(await ui.drawn())
  expect(voice).toContain('"key":"tab-voice","label":"Voice","variant":"primary"')
  for (const key of ['replies-all', 'style-underline', 'place-band-on']) expect(voice).not.toContain(`"key":"${key}"`)
  await ui.press({ key: 'tab-auto' })
  const auto = JSON.stringify(await ui.drawn())
  for (const key of ['replies-all', 'thinking-on', 'mine-on', 'waiting-on', 'words-on']) expect(auto).toContain(`"key":"${key}"`)
  expect(auto).not.toContain('"key":"faster"')
  expect(auto).not.toContain('Claude Haiku') // the explanations wait behind ?
  await ui.press({ key: 'help' })
  expect(JSON.stringify(await ui.drawn())).toContain('Claude Haiku')
  await ui.press({ key: 'help' })
  await ui.press({ key: 'tab-look' })
  const look = JSON.stringify(await ui.drawn())
  expect(look).not.toContain('"key":"save"') // what is saved at once needs no save button
  // The block's shade is offered only where the word is a block.
  expect(look).not.toContain('"key":"shade-auto"')
})

test("the player's places are each on or off on their own", { options: { player: 'band+message' } }, async ($, on) => {
  const sets: { key: string; value: unknown }[] = []
  on('config.set', async ($, e) => {
    sets.push({ key: e.key, value: e.value })
    return { value: e.value }
  })
  const toasts: string[] = []
  on('ui.toast', async ($, e) => {
    toasts.push(e.text)
    return { value: undefined }
  })
  const ui = await paneMount($, on, 'player')
  const drawn = JSON.stringify(await ui.drawn())
  for (const [place, isOn] of [['band', true], ['hint', false]] as const) expect(drawn).toContain(`"key":"place-${place}-${isOn ? 'on' : 'off'}","label":"${isOn ? 'on' : 'off'}","variant":"primary"`)
  expect(drawn).toContain('"key":"buttons-always","label":"always","variant":"primary"') // what `message` in the setting means now
  expect(drawn).not.toContain('place-message')
  expect(drawn).not.toContain('"key":"save"')
  // This drawing's options are the test's own, so each press starts from band+message.
  await ui.press({ key: 'place-hint-on' })
  await ui.press({ key: 'place-band-off' })
  await ui.press({ key: 'buttons-off' })
  expect(sets).toEqual([
    { key: 'read-along.buttons', value: 'always' }, // what `message` stood for, kept as the buttons' always,
    { key: 'read-along.player', value: 'band+hint' }, // and then the word leaves the setting
    { key: 'read-along.buttons', value: 'always' },
    { key: 'read-along.player', value: 'none' },
    { key: 'read-along.buttons', value: 'off' },
    { key: 'read-along.player', value: 'band' },
  ])
  expect(toasts).toEqual(['Read-along player: at the end of the line under the prompt, always there.']) // said on turning one on
})

test('the settings show the styles, colours and marks, each saved at once, over a sample', async ($, on) => {
  const sets: { key: string; value: unknown }[] = []
  on('config.set', async ($, e) => {
    sets.push({ key: e.key, value: e.value })
    return { value: e.value }
  })
  const ui = await paneMount($, on, 'look')
  const drawn = JSON.stringify(await ui.drawn())
  for (const name of STYLES) expect(drawn).toContain(`"key":"style-${name}"`)
  for (const name of Object.keys(COLOURS)) expect(drawn).toContain(`"key":"colour-${name}"`)
  for (const name of WORD_MARKS) expect(drawn).toContain(`"key":"word-${name}"`)
  expect(drawn).toContain('The sentence ')
  await ui.press({ key: 'style-underline' })
  await ui.press({ key: 'colour-aurora' })
  await ui.press({ key: 'word-block' })
  await ui.press({ key: 'mark-bar' })
  await ui.press({ key: 'dim-on' })
  expect(sets).toEqual([
    { key: 'read-along.highlight', value: 'underline' },
    { key: 'read-along.highlightColor', value: 'aurora' },
    { key: 'read-along.highlightWord', value: 'block' },
    { key: 'read-along.highlightMark', value: 'bar' },
    { key: 'read-along.dimRest', value: true },
  ])
})

test("a colour of one's own is typed in the settings, and stays on offer after another is chosen", { options: { highlight: 'underline', highlightColor: '#7d1010/#ffffff' } }, async ($, on) => {
  const sets: { key: string; value: unknown }[] = []
  const kept: unknown[] = []
  const toasts: string[] = []
  on('ui.toast', async ($, e) => {
    toasts.push(e.text)
    return { value: undefined }
  })
  on('config.set', async ($, e) => {
    sets.push({ key: e.key, value: e.value })
    return { value: e.value }
  })
  on('store.set', async ($, e, next) => {
    if (e.key === 'ownColour') kept.push(e.value)
    return next(e)
  })
  const ui = await paneMount($, on, 'look')
  expect(JSON.stringify(await ui.drawn())).toContain('"label":"yours: #7d1010/#ffffff","variant":"primary"')
  await ui.press({ key: 'colour-marker' })
  expect(sets).toEqual([{ key: 'read-along.highlightColor', value: 'marker' }])
  expect(kept).toEqual(['#7d1010/#ffffff']) // kept across sessions, to offer again
  await ui.input({ key: 'colour-new', text: ' #224466 ', kind: 'submit' })
  expect(sets.at(-1)).toEqual({ key: 'read-along.highlightColor', value: '#224466' })
  expect(kept.at(-1)).toBe('#224466')
  expect(JSON.stringify(await ui.drawn())).toContain('"label":"yours: #7d1010/#ffffff"') // this drawing's options are the test's own, unchanged
  await ui.input({ key: 'colour-new', text: '   ', kind: 'submit' }) // nothing typed: nothing set
  expect(sets.length).toBe(2)
  await ui.input({ key: 'colour-new', text: '#7d10', kind: 'submit' }) // not a colour: said, not kept
  expect(sets.length).toBe(2)
  expect(kept.length).toBe(2)
  expect(toasts.some(t => t.includes('"#7d10" is not a colour'))).toBe(true)
})

test('a 0.9.2 colour stays in the highlight setting when its move to the colour setting is refused', { options: { highlight: '#7d1010/#ffffff' } }, async ($, on) => {
  const sets: { key: string; value: unknown }[] = []
  on('config.set', async ($, e) => {
    if (e.key === 'read-along.highlightColor') return { deny: 'held by your organization' }
    sets.push({ key: e.key, value: e.value })
    return { value: e.value }
  })
  on('ui.toast', async () => ({ value: undefined }))
  const ui = await paneMount($, on, 'look')
  await ui.press({ key: 'style-underline' })
  await ui.press({ key: 'colour-marker' })
  expect(sets).toEqual([]) // `highlight` still holds the colour
  await ui.press({ key: 'colour-own' }) // the colour in force is offered as it is, whatever its form
  expect(sets).toEqual([])
})

test('a style chosen over a colour that 0.9.2 kept in the highlight setting keeps that colour', { options: { highlight: '#7d1010/#ffffff' } }, async ($, on) => {
  const sets: { key: string; value: unknown }[] = []
  on('config.set', async ($, e) => {
    sets.push({ key: e.key, value: e.value })
    return { value: e.value }
  })
  const ui = await paneMount($, on, 'look')
  const drawn = JSON.stringify(await ui.drawn())
  expect(drawn).toContain('"key":"style-background","label":"background","variant":"primary"')
  expect(drawn).toContain('"label":"yours: #7d1010/#ffffff","variant":"primary"')
  await ui.press({ key: 'style-underline' })
  expect(sets).toEqual([
    { key: 'read-along.highlightColor', value: '#7d1010/#ffffff' },
    { key: 'read-along.highlight', value: 'underline' },
  ])
  sets.length = 0
  await ui.press({ key: 'colour-marker' }) // the colour moves out of `highlight`, which would win over it
  expect(sets).toEqual([
    { key: 'read-along.highlightColor', value: 'marker' },
    { key: 'read-along.highlight', value: 'background' },
  ])
})

test('saved voices for a language keep it shown in the settings', { options: { voices: 'main=auto; ja=kokoro:jf_alpha; he=win:Microsoft Hila Native' } }, async ($, on) => {
  const drawn = await paneSetup($, on)
  expect(drawn).toContain('"key":"row-group-ja"')
  expect(drawn).toContain('"key":"row-group-he"')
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
  expect(drawn).toContain('┌────────┬───────────────┬────────────────┬──────────────────┐') // 62 cells: the 66 columns less 4
  expect(drawn).toContain('"backgroundColor":"#7d1010","color":"#ffffff"},"children":["Kokoro ONNX"]')
  expect(drawn).toContain('"backgroundColor":"#7d1010","color":"#ffffff"},"children":["on the CPU"]') // the cell's second line, on the highlight too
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
  const ui = await paneMount($, on, 'auto')
  await ui.press({ key: 'mine-on' })
  expect(writes).toEqual([{ key: 'prefs', value: { autoReadMine: true }, lasts: 'transcript' }])
})

test('choices brought back from the transcript keep only known settings of the right type', async () => {
  const base = { voices: { main: 'auto' }, speed: 1.25, volume: 100, duckOthers: 'off', autoReadReplies: 'off', autoReadMine: false, readThinking: false, rewriteForSpeech: false, sayWaiting: false, sayWaitingSession: true, sayWaitingWhat: true, sayWaitingChime: true }
  expect(knownChoices({ speed: 1.5, volume: 'loud', voices: { main: 'kokoro:af_heart' }, evil: true }, base)).toEqual({ speed: 1.5, voices: { main: 'kokoro:af_heart' } })
  expect(knownChoices({ voices: { main: 3 } }, base)).toEqual({})
  expect(knownChoices(null, base)).toEqual({})
  expect(knownChoices('x', base)).toEqual({})
})

test('choices brought back from the transcript are in range, of the settings\' own values, and only for known voice groups', async () => {
  const base = { voices: { main: 'auto' }, speed: 1.25, volume: 100, duckOthers: 'off', autoReadReplies: 'off', autoReadMine: false, readThinking: false, rewriteForSpeech: false, sayWaiting: false, sayWaitingSession: true, sayWaitingWhat: true, sayWaitingChime: true }
  const edited = JSON.parse('{"speed":-3,"volume":5000,"duckOthers":"loud","autoReadReplies":"ALL","voices":["a"],"__proto__":{"x":1},"constructor":"y"}') as unknown
  expect(knownChoices(edited, base)).toEqual({})
  expect(knownChoices({ speed: 1e999 }, base)).toEqual({})
  expect(knownChoices({ speed: 4, volume: 200, duckOthers: '40%', autoReadReplies: 'all' }, base)).toEqual({ speed: 4, volume: 200, duckOthers: '40%', autoReadReplies: 'all' })
  // A voice is kept for a known group alone, as a short name.
  expect(knownChoices({ voices: { constructor: 'x', ja: 'kokoro:jf_alpha', main: 'x'.repeat(300) } }, base)).toEqual({ voices: { ja: 'kokoro:jf_alpha' } })
})

test('a kept choice of the wrong type never reaches the settings', async ($, on) => {
  on('state.set', { plugin: 'read-along', key: 'prefs' }, async ($, e, next) => next({ ...e, value: { speed: 'fast', evil: true } as never }))
  mock.clock(on)
  const ui = await paneMount($, on, 'auto')
  await ui.press({ key: 'mine-on' }) // the write the hook above tampers with
  await ui.press({ key: 'tab-voice' }) // where the speed shows
  expect(await ui.find({ text: '1.25×' })).toBeDefined()
})

test('a voice choice keeps only its own group with the conversation', { options: { voices: 'main=auto, kokoro:af_heart; ja=kokoro:jf_alpha' } }, async ($, on) => {
  const writes: unknown[] = []
  on('state.set', { plugin: 'read-along', key: 'prefs' }, async ($, e, next) => {
    writes.push(e.value)
    return next(e)
  })
  mock.clock(on)
  const ui = await paneMount($, on)
  await ui.press({ key: 'main-kokoro:af_heart' })
  expect(writes).toEqual([{ voices: { main: 'kokoro:af_heart' } }])
})

test('two presses on faster before a redraw both land', async ($, on) => {
  const writes: unknown[] = []
  on('state.set', { plugin: 'read-along', key: 'prefs' }, async ($, e, next) => {
    writes.push(e.value)
    return next(e)
  })
  mock.clock(on)
  const ui = await paneMount($, on)
  await Promise.all([ui.press({ key: 'faster' }), ui.press({ key: 'faster' })])
  expect(writes.at(-1)).toEqual({ speed: 1.75 }) // the second press steps from the first's 1.5, not from the 1.25 both were drawn with
  expect(await ui.find({ text: '1.75×' })).toBeDefined()
})

test('reset: cancel keeps this session\'s choices, yes clears them', async ($, on) => {
  const writes: unknown[] = []
  on('state.set', { plugin: 'read-along', key: 'prefs' }, async ($, e, next) => {
    writes.push([e.value, e.lasts])
    return next(e)
  })
  on('ui.toast', async () => ({ value: undefined }))
  mock.clock(on)
  const ui = await paneMount($, on)
  for (const key of ['faster', 'reset', 'reset-no']) await ui.press({ key })
  expect(writes).toEqual([[{ speed: 1.5 }, 'transcript']])
  for (const key of ['reset', 'reset-yes']) await ui.press({ key })
  expect(writes.at(-1)).toEqual([null, 'transcript'])
  expect(await ui.find({ text: '1.25×' })).toBeDefined()
})

test('save as defaults saves every choice, sayWaiting too, and then lets go of the session\'s own', async ($, on) => {
  const sets: Record<string, unknown> = {}
  const writes: unknown[] = []
  on('config.set', async ($, e) => {
    sets[e.key] = e.value
    return { value: e.value }
  })
  on('state.set', { plugin: 'read-along', key: 'prefs' }, async ($, e, next) => {
    writes.push(e.value)
    return next(e)
  })
  on('ui.toast', async () => ({ value: undefined }))
  mock.clock(on)
  const ui = await paneMount($, on, 'auto')
  expect(await ui.find({ key: 'waiting-what-off' })).toBeUndefined() // its parts show once the notice is on
  await ui.press({ key: 'waiting-on' })
  await ui.press({ key: 'waiting-what-off' })
  await ui.press({ key: 'save' })
  expect(sets['read-along.sayWaiting']).toBe(true)
  expect(sets['read-along.sayWaitingSession']).toBe(true)
  expect(sets['read-along.sayWaitingWhat']).toBe(false)
  expect(writes.at(-1)).toBe(null) // saved: the defaults now say it, so the session keeps nothing
})

test('the mod runs the service from service/, and its command runs at once during a turn', async ($, on) => {
  const ran: string[][] = []
  const registered: { immediate?: boolean }[] = []
  mock.env(on, { USER: 'tester' })
  mock.clock(on)
  on('process.run', async ($, e) => {
    ran.push([...e.argv])
    return { value: { exitCode: 0, stdout: 'ok', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
  })
  on('http.fetch', async () => ({ value: { status: 200, ok: true, headers: {}, text: JSON.stringify({ state: 'idle', queue: 0 }) } }))
  on('session.start', async ($, e) => ({ cwd: e.cwd }))
  on('command.register', async ($, e) => {
    registered.push(e)
    return { value: { command: e.name } }
  })
  on('ui.status', async () => ({ value: undefined }))
  on('session.messages', async () => ({ value: [{ role: 'assistant', text: 'A reply.' }] as never }))
  await $.session.start({ cwd: '/tmp', surface: 'terminal', isInteractive: true })
  const ui = await $.ui.mount({ plugin: 'read-along', surface: 'terminal', component: 'Pane', props: { title: 'Read-along', isFocused: true, bodyColumns: 100, placement: 'dock', scroll: { offset: 0, bodyRows: 40 }, view: {} }, requestId: 'read-along' })
  await ui.press({ key: 'read-last' })
  expect(ran.length).toBeGreaterThan(0)
  for (const argv of ran) expect(argv.join(' ')).toMatch(/\/service\/speakd\.py /)
  expect(registered.map(r => r.immediate)).toEqual([true]) // `/read-along stop` works while Claude is answering
})

/** A session that says permission prompts aloud: what it sends the service, a clock, and a prompt to draw. */
async function waitingSession($: Parameters<TestBody>[0], on: Parameters<TestBody>[1]) {
  const clock = mock.clock(on)
  mock.env(on, { USER: 'tester' })
  const sent: [string, Record<string, unknown>][] = []
  on('process.run', async () => ({ value: { exitCode: 0, stdout: 'ok', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }))
  on('http.fetch', async ($, e) => {
    const path = e.url.slice(e.url.lastIndexOf('/') + 1)
    if (path === 'speak' || path === 'control') sent.push([path, JSON.parse(String(e.init?.body)) as Record<string, unknown>])
    return { value: { status: 200, ok: true, headers: {}, text: JSON.stringify({ state: 'idle', queue: 0 }) } }
  })
  on('session.start', async ($, e) => ({ cwd: e.cwd }))
  on('session.state', async ($, e) => ({ status: e.status }))
  on('command.register', async ($, e) => ({ value: { command: e.name } }))
  on('ui.status', async () => ({ value: undefined }))
  on('ui.render', () => ({ type: 'engine', ref: 0 }))
  await $.session.start({ cwd: '/home/me/my-project', surface: 'terminal', isInteractive: true })
  const said = () => sent.filter(([path]) => path === 'speak').map(([, body]) => body.text)
  const ask = (id: string, tool: string, input: unknown) => $.ui.mount({ plugin: 'read-along', surface: 'terminal', component: 'Ask', props: { tool, input, tool_use_id: id }, requestId: `ask-${id}` })
  return { clock, sent, said, ask, wait: () => clock.advance(500) }
}

for (const sayWaiting of [true, false]) {
  test(`a permission prompt is said aloud once it opens, only with sayWaiting (${sayWaiting ? 'on' : 'off'})`, { options: { sayWaiting } }, async ($, on) => {
    const { said, wait } = await waitingSession($, on)
    await $.session.state({ status: 'busy' })
    await $.session.state({ status: 'waiting', waitingFor: 'permission prompt' })
    await $.session.state({ status: 'waiting', waitingFor: 'permission prompt' }) // the same wait, told again
    await wait()
    await $.session.state({ status: 'busy' })
    await $.session.state({ status: 'waiting', waitingFor: 'dialog open' })
    await $.session.state({ status: 'waiting', waitingFor: 'permission prompt' })
    await wait()
    // No prompt drawn (as in a session drawn elsewhere): the session is named, by its folder where it has no name.
    expect(said()).toEqual(sayWaiting ? ['my-project is waiting for your permission.', 'my-project is waiting for your permission.'] : [])
  })
}

test('the notice says which session asks, and for what, whether the prompt is drawn before or after it opens', { options: { sayWaiting: true } }, async ($, on) => {
  const { said, ask, wait } = await waitingSession($, on)
  await $.session.state({ status: 'waiting', waitingFor: 'permission prompt' })
  await ask('t1', 'Bash', { command: 'rm -r dist', description: 'Delete the build output' }) // drawn a moment after
  await wait()
  await $.session.state({ status: 'busy' })
  await ask('t2', 'Edit', { file_path: '/home/me/my-project/src/app.ts' }) // drawn just before
  await $.session.state({ status: 'waiting', waitingFor: 'permission prompt' })
  await wait()
  await $.session.state({ status: 'busy' })
  await $.session.state({ status: 'waiting', waitingFor: 'permission prompt' }) // no prompt drawn this time: the last one is not named again
  await wait()
  expect(said()).toEqual([
    'my-project needs your permission to run a command: Delete the build output.',
    'my-project needs your permission to edit app.ts.',
    'my-project is waiting for your permission.',
  ])
})

for (const [session, what, heard] of [
  [true, true, 'my-project needs your permission to edit app.ts.'],
  [false, true, 'Claude needs your permission to edit app.ts.'],
  [true, false, 'my-project is waiting for your permission.'],
  [false, false, 'Claude is waiting for your permission.'],
] as const) {
  test(`the notice names the session (${session ? 'on' : 'off'}) and what it asks (${what ? 'on' : 'off'}) as set`, { options: { sayWaiting: true, sayWaitingSession: session, sayWaitingWhat: what } }, async ($, on) => {
    const { said, ask, wait } = await waitingSession($, on)
    await ask('t1', 'Edit', { file_path: '/home/me/my-project/app.ts' })
    await $.session.state({ status: 'waiting', waitingFor: 'permission prompt' })
    await wait()
    expect(said()).toEqual([heard])
  })
}

for (const chime of [true, false]) {
  test(`the notice asks the service for a chime first, only with the chime ${chime ? 'on' : 'off'}`, { options: { sayWaiting: true, sayWaitingChime: chime } }, async ($, on) => {
    const { sent, wait } = await waitingSession($, on)
    await $.session.state({ status: 'waiting', waitingFor: 'permission prompt' })
    await wait()
    expect(sent.filter(([path]) => path === 'speak').map(([, body]) => body.chime)).toEqual([chime])
  })
}

test('a permission prompt is said as a notice, and is withdrawn once the prompt is answered', { options: { sayWaiting: true } }, async ($, on) => {
  const { sent, wait } = await waitingSession($, on)
  await $.session.state({ status: 'waiting', waitingFor: 'dialog open' })
  await wait()
  await $.session.state({ status: 'busy' })
  await wait()
  expect(sent).toEqual([]) // another kind of wait: nothing said, nothing to withdraw
  await $.session.state({ status: 'waiting', waitingFor: 'permission prompt' })
  await wait()
  expect(sent.map(([path, body]) => [path, body.text, body.mode])).toEqual([['speak', 'my-project is waiting for your permission.', 'notice']])
  const key = String(sent[0]?.[1].key)
  expect(key).toMatch(/^notice:waiting:\w+:1$/) // its own key: the service is shared by every session
  await $.session.state({ status: 'busy' })
  await wait()
  expect(sent.at(-1)).toEqual(['control', { action: 'drop', key }])
  // The next prompt's notice has another key, so withdrawing one never takes the other.
  await $.session.state({ status: 'waiting', waitingFor: 'permission prompt' })
  await wait()
  expect(String(sent.at(-1)?.[1].key)).toMatch(/^notice:waiting:\w+:2$/)
})

test('a question is said too, with its own notice, withdrawn once answered', { options: { sayWaiting: true } }, async ($, on) => {
  const { sent, ask, wait } = await waitingSession($, on)
  await $.session.state({ status: 'waiting', waitingFor: 'input needed' })
  await wait()
  expect(sent.map(([path, body]) => [path, body.text, body.mode, body.chime])).toEqual([['speak', 'my-project has a question for you.', 'notice', true]])
  const key = sent[0]?.[1].key
  // A permission prompt straight after it is a new wait: the question's notice goes, the prompt's comes.
  await ask('t1', 'Bash', { command: 'ls', description: 'List files' })
  await $.session.state({ status: 'waiting', waitingFor: 'permission prompt' })
  await wait()
  expect(sent.slice(1).map(([path, body]) => [path, body.key === key ? 'question' : body.text])).toEqual([
    ['control', 'question'],
    ['speak', 'my-project needs your permission to run a command: List files.'],
  ])
})

test('a prompt answered before its notice is said is never said',{ options: { sayWaiting: true } }, async ($, on) => {
  const { said, wait } = await waitingSession($, on)
  await $.session.state({ status: 'waiting', waitingFor: 'permission prompt' })
  await $.session.state({ status: 'busy' }) // answered inside the wait for its drawing
  await wait()
  expect(said()).toEqual([])
})

test('the session is named as /rename named it, else as Claude Code did', () => {
  const row = (type: string, field: string, name: string) => JSON.stringify({ type, [field]: name, sessionId: 's' })
  const ai = row('ai-title', 'aiTitle', 'Fix the "login" bug')
  const custom = row('custom-title', 'customTitle', 'read-along updates')
  const agent = row('agent-name', 'agentName', 'read-along updates')
  expect(nameIn([ai, '{"type":"user","message":"x"}'].join('\n'))).toBe('Fix the "login" bug')
  expect(nameIn([ai, custom, agent].join('\n'))).toBe('read-along updates')
  expect(nameIn([custom, row('custom-title', 'customTitle', 'renamed')].join('\n'))).toBe('renamed') // the last rename
  expect(nameIn('{"type":"user","message":"no name here"}')).toBe('')
  expect(waitingText('', { tool: 'WebSearch', input: {} })).toBe('Claude needs your permission to search the web.')
})

test('what a permission prompt asks for, in a few words', () => {
  expect(askFor('Bash', { command: 'ls' })).toBe('run a command')
  expect(askFor('Write', { file_path: 'C:\\work\\notes.md' })).toBe('write notes.md')
  expect(askFor('WebFetch', { url: 'https://example.com/a?b=1' })).toBe('fetch a page from example.com')
  expect(askFor('mcp__claude_ai_Gmail__send_message', {})).toBe('use send message from claude ai Gmail')
  expect(askFor('Agent', null)).toBe('use Agent')
})

test('with the buttons that stay, each button is drawn once on the message being read', { options: { buttons: 'always' } }, async ($, on) => {
  const drawn = await mountReading($, on, 'One. Two.', 'One.', 'dup')
  expect(drawn.split('"key":"dup-play"').length - 1).toBe(1)
  expect(drawn.split('"key":"dup-stop"').length - 1).toBe(1)
})

test('the buttons that stay carry the time at the corner, and give up the time and then the speed in a narrow column', { options: { buttons: 'always' } }, async ($, on) => {
  const corner = (drawn: string) => drawn.slice(drawn.indexOf('"position":"absolute","top":0,"right":0'))
  const wide = corner(await mountReading($, on, 'One. Two.', 'One.', 'wide', 80))
  expect(wide).toContain('"key":"wide-stop"')
  expect(wide).toContain('0:00')
  expect(wide).toContain('"key":"wide-faster"')
  const narrow = corner(JSON.stringify(await (await $.ui.mount({ plugin: 'read-along', surface: 'terminal', component: 'AssistantMessage', props: { text: 'One. Two.', isFirstOfReply: true }, viewport: { columns: 36, rows: 44, isFullscreen: true }, requestId: 'narrow' })).drawn()))
  expect(narrow).toContain('"key":"narrow-play"')
  expect(narrow).toContain('"key":"narrow-stop"')
  expect(narrow).not.toContain('0:00')
  expect(narrow).not.toContain('"key":"narrow-faster"')
})

test('a code block under the list item being read stays one block', async () => {
  const t = splitAfter('\n\n   ```bash\n   # install deps\n   npm install\n   ```\n\n2. Done.')
  expect(t.parts).toEqual([{ indent: 3, text: '```bash\n# install deps\nnpm install\n```', gap: 1 }])
  expect(t.rest).toBe('2. Done.')
  // Tildes fence code too, and a longer fence holds a shorter one.
  expect(splitAfter('\n  ~~~\n  a\n\n  b\n  ~~~\nrest').parts).toEqual([{ indent: 2, text: '~~~\na\n\nb\n~~~', gap: 0 }])
  expect(splitAfter('\n  ````md\n  ```\n  x\n  ```\n  ````\nrest').parts.length).toBe(1)
  // A block under a deeper item stays with it, even where its code starts at the margin.
  const nested = splitAfter('\n  - inner\n    ```\ncol0 code\n    ```\n- next')
  expect(nested.parts).toEqual([{ indent: 2, text: '- inner\n  ```\ncol0 code\n  ```', gap: 0 }])
  expect(nested.rest).toBe('- next')
})

test('looks: a gradient paints a joined emoji as one character', { options: { highlight: 'sunset' } }, async ($, on) => {
  const drawn = await mountReading($, on, 'A family 👨‍👩‍👧 here. Next.', 'A family 👨‍👩‍👧 here.', 'zwj')
  expect(drawn).toContain('"children":["👨‍👩‍👧"]')
})

test('looks: with the rest dimmed, a line of pipes inside a code block stays code', { options: { dimRest: true } }, async ($, on) => {
  const table = (word: string) => `| ${word} | b |\n|---|---|\n| c | d |`
  const drawn = await mountReading($, on, `First. Second.\n\n~~~\n${table('tildes')}\n~~~\n\n\`\`\`\`md\n\`\`\`\n${table('nested')}\n\`\`\`\n\`\`\`\``, 'First.', 'fences')
  expect(drawn).not.toContain('┌')
  expect(drawn).toContain('| tildes | b |')
  expect(drawn).toContain('| nested | b |')
})

test('a sentence inside a tilde fence is left to Claude Code, as one in a backtick fence is', async ($, on) => {
  const drawn = await mountReading($, on, 'Before.\n\n~~~\ncode in tildes\n~~~\n\nAfter.', 'code in tildes', 'tilde')
  expect(drawn).not.toContain('"inverse":true')
})

test('a cell wraps between whole characters: a joined emoji stays one, and takes two cells', async () => {
  const family = '👨‍👩‍👧'
  const text = `${family}${family}${family}`
  expect(wrapRuns(inlineRuns(text, 0, text.length, { start: 0, end: 0 }), 4).map(l => l.map(r => r.text).join(''))).toEqual([`${family}${family}`, family])
  // Signs that draw one cell wide are measured as one: seven cells fit on a line of seven.
  const signs = '© ™ ▶ ⚠'
  expect(wrapRuns(inlineRuns(signs, 0, signs.length, { start: 0, end: 0 }), 7).length).toBe(1)
  // A zero-width joiner or space takes no room.
  const joined = 'ab\u200bcd'
  expect(wrapRuns(inlineRuns(joined, 0, joined.length, { start: 0, end: 0 }), 4).length).toBe(1)
})

test('auto-read of my messages skips a slash command and a prompt I did not type', { options: { autoReadMine: true } }, async ($, on) => {
  const spoken: string[] = []
  mock.env(on, { USER: 'tester' })
  on('process.run', async () => ({ value: { exitCode: 0, stdout: 'ok', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }))
  on('http.fetch', async ($, e) => {
    if (e.url.endsWith('/speak')) spoken.push((JSON.parse(String(e.init?.body)) as { text: string }).text)
    return { value: { status: 200, ok: true, headers: {}, text: JSON.stringify({ state: 'idle', queue: 0 }) } }
  })
  on('prompt.submit', async ($, e) => ({ text: e.text }))
  await $.prompt.submit({ text: '/compact keep the plan', command: { name: 'compact', args: 'keep the plan' }, wait: false, origin: { kind: 'composer' } } as never)
  await $.prompt.submit({ text: 'A note the engine added.', isMeta: true, wait: false, origin: { kind: 'composer' } } as never)
  await $.prompt.submit({ text: 'Read this one.', wait: false, origin: { kind: 'composer' } } as never)
  expect(spoken).toEqual(['Read this one.'])
})
