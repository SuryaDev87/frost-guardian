import { fireEvent, render, screen, within } from '@testing-library/react'
import { useState } from 'react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { AppShell } from '../components/AppShell'
import { LanguageSelector, ThemeToggleButton } from '../components/BrandMark'
import { FieldLocationLabel } from '../components/LocationPicker'
import { SnowfallOverlay } from '../components/SnowfallOverlay'
import { Card, Checkbox, Modal, SelectMenu } from '../components/ui'
import { dictionaries, I18nProvider, useI18n } from '../i18n'
import { formatAlertMessage } from '../lib/labels'
import { FieldsPage } from '../pages/FieldsPage'
import { SettingsPage } from '../pages/SettingsPage'
import { AppDataProvider } from '../state/AppDataContext'
import { ThemeProvider } from '../state/ThemeContext'

function LangSwitcherHarness() {
  const { language, setLanguage } = useI18n()
  return (
    <button type="button" onClick={() => setLanguage(language === 'en' ? 'hi' : 'en')}>
      lang:{language}
    </button>
  )
}

function SelectHarness() {
  const [value, setValue] = useState('frost')
  return (
    <SelectMenu
      ariaLabel="Scenario"
      value={value}
      onChange={setValue}
      options={[
        { value: 'frost', label: 'Frost night' },
        { value: 'mild', label: 'Mild night' },
      ]}
    />
  )
}

function CheckboxHarness() {
  const [checked, setChecked] = useState(false)
  return <Checkbox label="Enable alert" checked={checked} onChange={setChecked} />
}

describe('theme, fonts, multilingual selector, location, and enhanced controls', () => {
  it('toggles light and dark theme with radial transition support', () => {
    const startViewTransition = vi.fn((cb: () => void) => {
      cb()
      return { ready: Promise.resolve(), finished: Promise.resolve() }
    })
    Object.defineProperty(document, 'startViewTransition', {
      configurable: true,
      writable: true,
      value: startViewTransition,
    })

    render(
      <MemoryRouter>
        <ThemeProvider>
          <I18nProvider>
            <ThemeToggleButton />
          </I18nProvider>
        </ThemeProvider>
      </MemoryRouter>,
    )

    const toggle = screen.getByRole('button', { name: /switch to dark mode/i })
    fireEvent.click(toggle)
    expect(document.documentElement.classList.contains('dark')).toBe(true)
    expect(document.documentElement.dataset.theme).toBe('dark')
    expect(window.localStorage.getItem('fg.theme.v1')).toBe('dark')

    const toggleBack = screen.getByRole('button', { name: /switch to light mode/i })
    fireEvent.click(toggleBack)
    expect(document.documentElement.classList.contains('dark')).toBe(false)
    expect(document.documentElement.dataset.theme).toBe('light')
  })

  it('syncs html lang attribute for English (Gabriela) and Hindi font switching', () => {
    render(
      <I18nProvider>
        <LangSwitcherHarness />
      </I18nProvider>,
    )
    expect(document.documentElement.lang).toBe('en')
    fireEvent.click(screen.getByRole('button', { name: 'lang:en' }))
    expect(document.documentElement.lang).toBe('hi')
  })

  it('LanguageSelector lists regional languages and updates active language', () => {
    render(
      <I18nProvider>
        <LanguageSelector />
      </I18nProvider>,
    )
    const trigger = screen.getByRole('button', { name: /select language/i })
    fireEvent.click(trigger)
    const telugu = screen.getByRole('option', { name: /తెలుగు/i })
    fireEvent.click(telugu)
    expect(document.documentElement.lang).toBe('te')
  })

  it('SelectMenu opens listbox and selects options', () => {
    render(<SelectHarness />)
    const trigger = screen.getByRole('combobox', { name: 'Scenario' })
    expect(trigger).toHaveTextContent('Frost night')
    fireEvent.click(trigger)
    const option = screen.getByRole('option', { name: 'Mild night' })
    fireEvent.click(option)
    expect(trigger).toHaveTextContent('Mild night')
  })

  it('Checkbox toggles checked state cleanly', () => {
    render(<CheckboxHarness />)
    const box = screen.getByRole('checkbox', { name: 'Enable alert' })
    expect(box).not.toBeChecked()
    fireEvent.click(box)
    expect(box).toBeChecked()
  })

  it('Modal renders via portal into document.body with wide landscape sizing', () => {
    const { container } = render(
      <I18nProvider>
        <div data-testid="page-wrapper">
          <Modal open title="Add a field" size="wide" onClose={() => {}}>
            <p>Landscape content</p>
          </Modal>
        </div>
      </I18nProvider>,
    )
    const dialog = screen.getByRole('dialog', { name: 'Add a field' })
    expect(dialog.className).toContain('max-w-5xl')
    expect(container.contains(dialog)).toBe(false)
    expect(document.body.contains(dialog)).toBe(true)
  })

  it('SnowfallOverlay mounts non-blocking z-0 canvas behind cards and skips chart caps', () => {
    const { container } = render(
      <ThemeProvider>
        <SnowfallOverlay />
        <Card snowCap="top-left">Text card</Card>
        <Card snowCap="none">Chart card</Card>
      </ThemeProvider>,
    )
    const canvas = container.querySelector('canvas')
    expect(canvas).toBeInTheDocument()
    expect(canvas).toHaveAttribute('aria-hidden', 'true')
    expect(canvas?.className).toContain('pointer-events-none')
    expect(canvas?.className).toContain('z-0')

    const imgs = container.querySelectorAll('img')
    expect(imgs).toHaveLength(1)
  })

  it('FieldLocationLabel shows location name alongside coordinates', () => {
    render(<FieldLocationLabel lat={26.2183} lon={78.1828} />)
    expect(screen.getByText('Gwalior, Madhya Pradesh')).toBeInTheDocument()
    expect(screen.getByText('(26.2183, 78.1828)')).toBeInTheDocument()
  })

  it('FieldsPage supports deleting a field and toggling location search/coordinates mode', async () => {
    render(
      <MemoryRouter>
        <ThemeProvider>
          <I18nProvider>
            <AppDataProvider>
              <FieldsPage />
            </AppDataProvider>
          </I18nProvider>
        </ThemeProvider>
      </MemoryRouter>,
    )

    expect(await screen.findByText("Papa's mustard field")).toBeInTheDocument()
    expect(screen.getByText('Gwalior, Madhya Pradesh')).toBeInTheDocument()

    // Open Add Field modal and toggle between Choose location & Enter coordinates
    fireEvent.click(screen.getByRole('button', { name: /add field/i }))
    expect(
      screen.getByRole('textbox', { name: /search city, town or district/i }),
    ).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /enter coordinates/i }))
    expect(screen.getByRole('textbox', { name: /latitude/i })).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: /longitude/i })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /close/i }))

    // Delete the field via confirmation modal
    fireEvent.click(screen.getByRole('button', { name: /delete field: papa's mustard field/i }))
    const dialog = screen.getByRole('dialog', { name: /delete field\?/i })
    expect(dialog).toBeInTheDocument()
    const confirmBtn = dialog.querySelector('button.bg-\\[\\#dc2626\\]') as HTMLButtonElement
    fireEvent.click(confirmBtn)
    expect(await screen.findByText(/no fields yet/i)).toBeInTheDocument()
  })

  it('formatAlertMessage translates backend Hindi frost alerts into active language', () => {
    const backendHindiMsg =
      '⚠️ पाले की चेतावनी: आज रात लगभग 04:00 बजे तापमान -1°C तक गिर सकता है। आपकी सरसों की फसल को नुकसान हो सकता है। कृपया रात 12 बजे से पहले हल्की सिंचाई करें और खेत के किनारे धुआँ करने की तैयारी रखें। कुछ पूछना हो तो जवाब दें।'

    const tEn = (key: keyof typeof dictionaries.en, vars?: Record<string, string>) => {
      let text: string = dictionaries.en[key]
      if (vars) {
        for (const [k, v] of Object.entries(vars)) text = text.replaceAll(`{${k}}`, v)
      }
      return text
    }

    const formatted = formatAlertMessage(
      {
        message: backendHindiMsg,
        crop: 'mustard',
        decision: 'alert',
        simulated: false,
      },
      tEn,
    )
    expect(formatted).toContain('Frost warning: Tonight around 04:00')
    expect(formatted).toContain('-1°C')
    expect(formatted).toContain('Mustard crop')
  })

  it('AppShell places connection badge at the rightmost end of the header', () => {
    render(
      <MemoryRouter>
        <ThemeProvider>
          <I18nProvider>
            <AppDataProvider>
              <AppShell />
            </AppDataProvider>
          </I18nProvider>
        </ThemeProvider>
      </MemoryRouter>,
    )
    const header = screen.getByRole('banner')
    const settingsLink = within(header).getByRole('link', { name: 'Settings' })
    const badge = within(header).getByText(/demo data|connected to service/i)
    expect(header.contains(badge)).toBe(true)
    // Badge appears after the settings link in DOM order (top-rightmost corner)
    expect(
      settingsLink.compareDocumentPosition(badge) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
  })

  it('SettingsPage toggles snowfall animation on and off under Appearance', () => {
    const { container } = render(
      <MemoryRouter>
        <ThemeProvider>
          <I18nProvider>
            <AppDataProvider>
              <SnowfallOverlay />
              <SettingsPage />
            </AppDataProvider>
          </I18nProvider>
        </ThemeProvider>
      </MemoryRouter>,
    )

    expect(container.querySelector('canvas')).toBeInTheDocument()
    const snowfallSwitch = screen.getByRole('switch', { name: /snowfall animation/i })
    expect(snowfallSwitch).toHaveAttribute('aria-checked', 'true')

    fireEvent.click(snowfallSwitch)
    expect(snowfallSwitch).toHaveAttribute('aria-checked', 'false')
    expect(container.querySelector('canvas')).not.toBeInTheDocument()

    fireEvent.click(snowfallSwitch)
    expect(snowfallSwitch).toHaveAttribute('aria-checked', 'true')
    expect(container.querySelector('canvas')).toBeInTheDocument()
  })
})
