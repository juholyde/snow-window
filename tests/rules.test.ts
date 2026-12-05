import { describe, expect, it } from 'vitest'
import { cleanName, cleanVerdictLine, plainText } from '../src/lib/rules'
import { cleanStay } from '../src/lib/trips'

const ZWSP = String.fromCodePoint(0x200b)
const RLO = String.fromCodePoint(0x202e)
const ZWJ = String.fromCodePoint(0x200d)

describe('plainText', () => {
  it('drops the characters the database refuses, so pasted text saves', () => {
    expect(() => cleanName(ZWSP + ZWSP)).toThrow('Name is required')
    expect(() => cleanName(ZWJ)).toThrow('Name is required')
    expect(cleanName(`Ann${RLO}nhoj`)).toBe('Annnhoj')
    expect(cleanStay({ name: `Cabin${ZWSP} Ordino`, url: null, price: null, why: null }).name).toBe('Cabin Ordino')
    expect(cleanVerdictLine(`Bell\u0007 day`)).toBe('Bell day')
  })

  it('keeps emoji sequences and line breaks', () => {
    expect(cleanName('Juho 👨‍👩‍👧')).toBe('Juho 👨‍👩‍👧')
    expect(plainText('Bring skins\nand snacks')).toBe('Bring skins\nand snacks')
  })
})
