import { describe, expect, it } from 'vitest'
import { en } from '../i18n/en'
import { hi } from '../i18n/hi'

describe('translations', () => {
  it('has the same keys in English and Hindi', () => {
    expect(Object.keys(hi).sort()).toEqual(Object.keys(en).sort())
  })

  it('has no empty strings', () => {
    for (const [key, value] of [...Object.entries(en), ...Object.entries(hi)]) {
      expect(value.trim(), key).not.toBe('')
    }
  })

  it('uses Devanagari for Hindi labels', () => {
    expect(hi['status.warning.title']).toMatch(/[\u0900-\u097F]/)
    expect(hi['nav.dashboard']).toMatch(/[\u0900-\u097F]/)
  })
})
