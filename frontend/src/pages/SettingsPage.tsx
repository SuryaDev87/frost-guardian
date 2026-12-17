import { Languages, RotateCcw, Save, ShieldCheck } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { useI18n } from '../i18n'
import { useAppData } from '../state/AppDataContext'
import {
  Badge,
  Button,
  Card,
  PageHeader,
  Toggle,
} from '../components/ui'
import {
  readPrefs,
  readProfile,
  writePrefs,
  writeProfile,
  type NotificationPrefs,
} from '../lib/prefs'
import type { DemoScenario } from '../services/types'

export function SettingsPage() {
  const { t, language, setLanguage } = useI18n()
  const { isDemo, demoScenario, setDemoScenario, resetDemoFields } = useAppData()
  const [name, setName] = useState(() => readProfile().name)
  const [profileSaved, setProfileSaved] = useState(false)
  const [prefs, setPrefs] = useState<NotificationPrefs>(readPrefs)
  const [prefsSaved, setPrefsSaved] = useState(false)
  const [resetDone, setResetDone] = useState(false)

  function saveProfile(event: FormEvent) {
    event.preventDefault()
    writeProfile(name.trim())
    setProfileSaved(true)
    window.setTimeout(() => setProfileSaved(false), 2500)
  }

  function savePrefs() {
    writePrefs(prefs)
    setPrefsSaved(true)
    window.setTimeout(() => setPrefsSaved(false), 2500)
  }

  function handleReset() {
    resetDemoFields()
    setResetDone(true)
    window.setTimeout(() => setResetDone(false), 2500)
  }

  const scenarios: DemoScenario[] = ['frost', 'mild', 'borderline']

  return (
    <div>
      <PageHeader title={t('settings.title')} subtitle={t('settings.subtitle')} />

      <div className="grid gap-5 lg:grid-cols-2">
        <Card className="p-5">
          <h2 className="flex items-center gap-2 text-lg font-bold">
            <Languages size={19} className="text-forest-700" aria-hidden="true" />
            {t('settings.languageTitle')}
          </h2>
          <p className="mt-0.5 text-sm text-muted">{t('settings.languageSub')}</p>
          <div className="mt-4 grid grid-cols-2 gap-3">
            {(['en', 'hi'] as const).map((code) => (
              <button
                key={code}
                type="button"
                onClick={() => setLanguage(code)}
                aria-pressed={language === code}
                className={`min-h-12 rounded-xl border px-4 text-sm font-bold transition-colors ${
                  language === code
                    ? 'border-forest-700 bg-forest-700 text-white'
                    : 'border-cream-300 bg-white hover:bg-cream-100'
                }`}
              >
                {t(code === 'en' ? 'settings.english' : 'settings.hindi')}
              </button>
            ))}
          </div>
          <div className="mt-4 rounded-2xl bg-cream-100 p-3.5 text-xs text-muted">
            {t('settings.dataMode')}:{' '}
            <Badge tone={isDemo ? 'amber' : 'green'}>
              {isDemo ? t('settings.dataModeDemo') : t('settings.dataModeApi')}
            </Badge>
          </div>
        </Card>

        <Card className="p-5">
          <h2 className="text-lg font-bold">{t('settings.profileTitle')}</h2>
          <form onSubmit={saveProfile} className="mt-3">
            <label className="fg-label" htmlFor="profile-name">
              {t('settings.profileName')}
            </label>
            <input
              id="profile-name"
              className="fg-input"
              value={name}
              onChange={(event) => setName(event.target.value)}
              aria-describedby="profile-name-help"
            />
            <p id="profile-name-help" className="fg-help">
              {t('settings.profileNameHelp')}
            </p>
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <Button type="submit" variant="secondary">
                <Save size={16} aria-hidden="true" />
                {t('common.save')}
              </Button>
              {profileSaved ? (
                <span role="status" className="text-sm font-semibold text-forest-700">
                  {t('common.saved')}
                </span>
              ) : null}
            </div>
          </form>
        </Card>

        <Card className="p-5">
          <h2 className="text-lg font-bold">{t('settings.prefsTitle')}</h2>
          <p className="mt-0.5 text-sm text-muted">{t('settings.prefsSub')}</p>
          <div className="mt-3 divide-y divide-cream-200">
            <Toggle
              label={t('settings.prefsFrost')}
              checked={prefs.frostWarnings}
              onChange={(value) => setPrefs({ ...prefs, frostWarnings: value })}
            />
            <Toggle
              label={t('settings.prefsRecheck')}
              checked={prefs.recheckReminders}
              onChange={(value) => setPrefs({ ...prefs, recheckReminders: value })}
            />
            <Toggle
              label={t('settings.prefsFamily')}
              checked={prefs.familyUpdates}
              onChange={(value) => setPrefs({ ...prefs, familyUpdates: value })}
            />
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <Button onClick={savePrefs}>
              <Save size={16} aria-hidden="true" />
              {t('common.save')}
            </Button>
            {prefsSaved ? (
              <span role="status" className="text-sm font-semibold text-forest-700">
                {t('common.saved')}
              </span>
            ) : null}
          </div>
        </Card>

        {isDemo ? (
          <Card className="p-5">
            <h2 className="text-lg font-bold">{t('settings.demoTitle')}</h2>
            <p className="mt-0.5 text-sm text-muted">{t('settings.demoSub')}</p>
            <label className="fg-label mt-4" htmlFor="settings-scenario">
              {t('settings.demoScenario')}
            </label>
            <select
              id="settings-scenario"
              className="fg-input"
              value={demoScenario}
              onChange={(event) => setDemoScenario(event.target.value as DemoScenario)}
            >
              {scenarios.map((scenario) => (
                <option key={scenario} value={scenario}>
                  {t(`demo.scenario.${scenario}` as const)}
                </option>
              ))}
            </select>
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <Button variant="secondary" onClick={handleReset}>
                <RotateCcw size={16} aria-hidden="true" />
                {t('settings.demoReset')}
              </Button>
              {resetDone ? (
                <span role="status" className="text-sm font-semibold text-forest-700">
                  {t('settings.demoResetDone')}
                </span>
              ) : null}
            </div>
          </Card>
        ) : null}

        <Card className="p-5" id="privacy">
          <h2 className="flex items-center gap-2 text-lg font-bold">
            <ShieldCheck size={19} className="text-forest-700" aria-hidden="true" />
            {t('settings.privacyTitle')}
          </h2>
          <p className="mt-2 text-sm text-muted">{t('settings.privacyBody')}</p>
        </Card>

        <Card className="p-5">
          <h2 className="text-lg font-bold">{t('settings.helpTitle')}</h2>
          <p className="mt-2 text-sm text-muted">{t('settings.helpBody')}</p>
        </Card>

        <Card className="p-5">
          <h2 className="text-lg font-bold">{t('settings.aboutTitle')}</h2>
          <p className="mt-2 text-sm text-muted">{t('settings.aboutBody')}</p>
        </Card>
      </div>
    </div>
  )
}
