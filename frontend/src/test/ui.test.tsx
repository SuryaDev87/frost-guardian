import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { useState } from 'react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { AiExplanationBox } from '../components/AiExplanationBox'
import { AppShell } from '../components/AppShell'
import { LanguageSelector, ThemeToggleButton } from '../components/BrandMark'
import { FieldLocationLabel } from '../components/LocationPicker'
import { SnowfallOverlay } from '../components/SnowfallOverlay'
import { UserAvatar } from '../components/UserAvatar'
import { Card, Checkbox, Modal, SelectMenu } from '../components/ui'
import { dictionaries, I18nProvider, useI18n } from '../i18n'
import { formatAlertMessage, formatNotificationContent, localizeRiskReason } from '../lib/labels'
import { AlertsPage } from '../pages/AlertsPage'
import { AuthPage } from '../pages/AuthPage'
import { FieldsPage } from '../pages/FieldsPage'
import { SettingsPage } from '../pages/SettingsPage'
import { demoAdapter } from '../services/demo'
import { clearAuthSession } from '../services/http'
import { AppDataProvider } from '../state/AppDataContext'
import { AuthProvider } from '../state/AuthContext'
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

  it('AlertsPage notification feed localizes frost_alert items into the active language', async () => {
    render(
      <MemoryRouter>
        <ThemeProvider>
          <I18nProvider>
            <AppDataProvider>
              <LangSwitcherHarness />
              <AlertsPage />
            </AppDataProvider>
          </I18nProvider>
        </ThemeProvider>
      </MemoryRouter>,
    )

    fireEvent.click(screen.getByRole('button', { name: /lang:en/i }))
    expect(
      await screen.findByText(/नकली पाले की चेतावनी/i, undefined, { timeout: 10000 }),
    ).toBeInTheDocument()
  })

  it('localizes reminder notifications, escalation notifications, and risk reasons across languages', () => {
    const tTe = (key: keyof typeof dictionaries.en, vars?: Record<string, string>) => {
      let text: string = dictionaries.te[key]
      if (vars) {
        for (const [k, v] of Object.entries(vars)) text = text.replaceAll(`{${k}}`, v)
      }
      return text
    }

    const rem = formatNotificationContent(
      {
        id: 'nt_1',
        field_id: 'f1',
        crop: 'mustard',
        type: 'reminder',
        title: 'Frost risk update: high',
        message: 'Scheduled field check: high frost risk (score 85). Forecast low -1.0°C around 2026-12-18T04:00.',
        risk_level: 'high',
        decision: 'alert',
        score: 85,
        min_temp_c: -1,
        worst_hour: '2026-12-18T04:00',
        created_at: '2026-12-18T00:00:00Z',
        delivery: 'in_app',
        acknowledgement: 'awaiting',
      },
      tTe,
      'te',
    )
    expect(rem.title).toContain('మంచు ప్రమాద అప్‌డేట్')
    expect(rem.message).toContain('85/100')
    expect(rem.message).not.toContain('Scheduled field check')

    const esc = formatNotificationContent(
      {
        id: 'nt_esc_1',
        field_id: 'f1',
        crop: 'wheat',
        parent_name: 'Ramesh',
        child_name: 'Aarav',
        type: 'escalation',
        title: 'Family escalation',
        message: "Ramesh has not replied to tonight's frost alert for the wheat field (forecast low 0°C around 04:00). Please call them.",
        created_at: '2026-12-18T01:00:00Z',
        delivery: 'in_app',
        acknowledgement: 'awaiting',
      },
      tTe,
      'te',
    )
    expect(esc.title).toContain('కుటుంబ ఎస్కలేషన్ హెచ్చరిక')
    expect(esc.message).toContain('Ramesh')
    expect(esc.message).toContain('గోధుమ')

    const localizedReason = localizeRiskReason(
      'mustard (flowering) damage threshold: 0.0°C',
      { crop: 'mustard', stage: 'flowering', critical_c: 0 },
      tTe,
      'te',
    )
    expect(localizedReason).toContain('ఆవాలు')
    expect(localizedReason).toContain('0°C')
  })

  it('AuthPage toggles between login and DynamoDB signup with identifier field', () => {
    render(
      <MemoryRouter>
        <ThemeProvider>
          <I18nProvider>
            <AuthProvider>
              <AppDataProvider>
                <AuthPage />
              </AppDataProvider>
            </AuthProvider>
          </I18nProvider>
        </ThemeProvider>
      </MemoryRouter>,
    )
    expect(screen.getByLabelText(/email, mobile number, or name/i)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /create an account/i }))
    expect(screen.getByLabelText(/full name/i)).toBeInTheDocument()
    expect(screen.getByLabelText(/email address/i)).toBeInTheDocument()
    expect(screen.getByLabelText(/mobile number/i)).toBeInTheDocument()
    expect(screen.getByText(/profile photo \(optional\)/i)).toBeInTheDocument()
    expect(screen.getByLabelText(/upload photo/i)).toBeInTheDocument()

    // Show / hide password toggle works
    const passwordInput = screen.getByLabelText(/^password$/i) as HTMLInputElement
    expect(passwordInput.type).toBe('password')
    fireEvent.click(screen.getByRole('button', { name: /show password/i }))
    expect(passwordInput.type).toBe('text')
    fireEvent.click(screen.getByRole('button', { name: /hide password/i }))
    expect(passwordInput.type).toBe('password')
  })

  it('AiExplanationBox renders formatted markdown and supports pause-at-word, resume, replay, and sync highlight', () => {
    const spokenUtterances: MockUtterance[] = []
    const cancel = vi.fn(() => {
      // Simulate real browser async cancel firing onend on previous utterance after restart/pause
      const prev = spokenUtterances[spokenUtterances.length - 1]
      if (prev?.onend) {
        queueMicrotask(() => prev.onend?.())
      }
    })
    class MockUtterance {
      text: string
      lang = ''
      rate = 1
      onstart: (() => void) | null = null
      onboundary: ((e: unknown) => void) | null = null
      onend: (() => void) | null = null
      onerror: (() => void) | null = null
      constructor(text: string) {
        this.text = text
      }
    }
    const speak = vi.fn((u: MockUtterance) => {
      spokenUtterances.push(u)
    })
    vi.stubGlobal('SpeechSynthesisUtterance', MockUtterance)
    vi.stubGlobal('speechSynthesis', { speak, cancel })

    const { container } = render(
      <I18nProvider>
        <AiExplanationBox
          explanation={{
            field_id: 'f1',
            language: 'en',
            ai_generated: true,
            model_provider: 'gemini',
            explanation:
              '### Tonight Risk\n**Cover mustard** before dawn.\n- Keep mulch dry\n- Check at 04:00',
            source: 'Strands agent explanation',
          }}
        />
      </I18nProvider>,
    )

    // Markdown stripped cleanly and bold/heading formatted
    expect(screen.queryByText(/###/)).not.toBeInTheDocument()
    expect(screen.queryByText(/\*\*/)).not.toBeInTheDocument()
    expect(screen.getByText('Tonight Risk')).toBeInTheDocument()
    expect(screen.getByText('Cover mustard')).toBeInTheDocument()
    expect(screen.getByText('Keep mulch dry')).toBeInTheDocument()

    // Listen -> advance boundary to "Risk" -> Pause cancels audio & preserves highlight at "Risk"
    fireEvent.click(screen.getByRole('button', { name: /listen/i }))
    expect(speak).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('button', { name: /^pause$/i })).toBeInTheDocument()

    act(() => {
      spokenUtterances[0].onboundary?.({ charIndex: 8, charLength: 4 })
    })
    expect(container.querySelector('mark')?.textContent).toBe('Risk')

    fireEvent.click(screen.getByRole('button', { name: /^pause$/i }))
    expect(cancel).toHaveBeenCalled()
    expect(screen.getByRole('button', { name: /^resume$/i })).toBeInTheDocument()
    expect(container.querySelector('mark')?.textContent).toBe('Risk')

    // Resume starts from paused word ("Risk...") rather than from word 0 or end
    fireEvent.click(screen.getByRole('button', { name: /^resume$/i }))
    expect(speak).toHaveBeenCalledTimes(2)
    expect(spokenUtterances[1].text).toMatch(/^Risk/)
    expect(screen.getByRole('button', { name: /^pause$/i })).toBeInTheDocument()

    // Restart speaks from the beginning again and keeps Pause + highlight active even with async onend
    fireEvent.click(screen.getByRole('button', { name: /restart/i }))
    expect(speak).toHaveBeenCalledTimes(3)
    expect(spokenUtterances[2].text).toMatch(/^Tonight Risk/)
    expect(screen.getByRole('button', { name: /^pause$/i })).toBeInTheDocument()
    expect(container.querySelector('mark')).not.toBeNull()

    vi.unstubAllGlobals()
  })

  it('AlertsPage shows inbox notifications even when there are no frost alerts and supports in-place ack', async () => {
    window.localStorage.setItem('fg.demo.scenario.v1', 'mild')
    await demoAdapter.sendTestNotification('8ef1a744', "Papa's mustard field")

    render(
      <MemoryRouter>
        <ThemeProvider>
          <I18nProvider>
            <AuthProvider>
              <AppDataProvider>
                <AlertsPage />
              </AppDataProvider>
            </AuthProvider>
          </I18nProvider>
        </ThemeProvider>
      </MemoryRouter>,
    )

    expect(await screen.findByText(/notification history/i)).toBeInTheDocument()
    expect(
      await screen.findByText(/in-app test notification saved to your frost guardian dashboard inbox/i),
    ).toBeInTheDocument()

    const ackButtons = await screen.findAllByRole('button', { name: /^acknowledge$/i })
    fireEvent.click(ackButtons[0])
    expect(await screen.findByText(/^acknowledged$/i)).toBeInTheDocument()

    // Deleting acknowledged notification removes it from Notification history
    expect(await screen.findByRole('button', { name: /clear acknowledged/i })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /delete notification: test notification/i }))
    await screen.findByRole('button', { name: /clear all/i })
    expect(
      screen.queryByText(/in-app test notification saved to your frost guardian dashboard inbox/i),
    ).not.toBeInTheDocument()
  })

  it('AlertsPage allows deleting older alerts from history', async () => {
    window.localStorage.setItem('fg.demo.scenario.v1', 'frost')

    render(
      <MemoryRouter>
        <ThemeProvider>
          <I18nProvider>
            <AuthProvider>
              <AppDataProvider>
                <AlertsPage />
              </AppDataProvider>
            </AuthProvider>
          </I18nProvider>
        </ThemeProvider>
      </MemoryRouter>,
    )

    const deleteButtons = await screen.findAllByRole('button', { name: /delete alert/i })
    expect(deleteButtons.length).toBeGreaterThanOrEqual(1)
    const beforeCount = deleteButtons.length
    fireEvent.click(deleteButtons[0])
    expect(await screen.findByText(/alerts and reminders|no alerts/i)).toBeInTheDocument()
    expect(screen.queryAllByRole('button', { name: /delete alert/i }).length).toBeLessThan(
      beforeCount,
    )
  })

  it('UserAvatar shows first initial without photo and renders image with avatarUrl', () => {
    const { rerender } = render(<UserAvatar name="Ramesh Kumar" />)
    expect(screen.getByText('R')).toBeInTheDocument()

    rerender(<UserAvatar name="Ramesh Kumar" avatarUrl="data:image/png;base64,AAA" size="xl" />)
    const img = screen.getByRole('img', { name: 'Ramesh Kumar' }) as HTMLImageElement
    expect(img.src).toContain('data:image/png;base64,AAA')
    expect(img.className).toContain('h-20')
  })

  it('SettingsPage exposes reminder message input and test frost alert trigger without notification history', async () => {
    clearAuthSession()
    render(
      <MemoryRouter>
        <ThemeProvider>
          <I18nProvider>
            <AuthProvider>
              <AppDataProvider>
                <SettingsPage />
              </AppDataProvider>
            </AuthProvider>
          </I18nProvider>
        </ThemeProvider>
      </MemoryRouter>,
    )

    expect(await screen.findByLabelText(/optional note/i)).toBeInTheDocument()
    expect(screen.getByText(/upload photo/i)).toBeInTheDocument()
    expect(screen.queryByText(/notification history/i)).not.toBeInTheDocument()

    const testAlertBtn = screen.getByRole('button', { name: /trigger test frost alert/i })
    fireEvent.click(testAlertBtn)
    expect(await screen.findByText(/test frost alert triggered/i)).toBeInTheDocument()
  })
})
