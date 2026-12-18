import { describe, expect, it } from 'vitest'
import { dictionaries, SUPPORTED_LANGUAGES } from '../i18n'
import { en } from '../i18n/en'
import { hi } from '../i18n/hi'

describe('translations', () => {
  it('supports English, Hindi, and all 9 requested regional Indian languages', () => {
    expect(SUPPORTED_LANGUAGES).toEqual([
      'en',
      'hi',
      'te',
      'ta',
      'kn',
      'ml',
      'bn',
      'mr',
      'gu',
      'or',
      'pa',
    ])
  })

  it('has the exact same keys across every language', () => {
    const expected = Object.keys(en).sort()
    for (const code of SUPPORTED_LANGUAGES) {
      expect(Object.keys(dictionaries[code]).sort(), code).toEqual(expected)
    }
  })

  it('has no empty strings in any language', () => {
    for (const code of SUPPORTED_LANGUAGES) {
      for (const [key, value] of Object.entries(dictionaries[code])) {
        expect(value.trim(), `${code}.${key}`).not.toBe('')
      }
    }
  })

  it('uses Devanagari for Hindi labels', () => {
    expect(hi['status.warning.title']).toMatch(/[\u0900-\u097F]/)
    expect(hi['nav.dashboard']).toMatch(/[\u0900-\u097F]/)
  })
})
