import { lazy, Suspense } from 'react'
import { Route, Routes } from 'react-router-dom'
import { AppShell } from './components/AppShell'
import { SnowfallOverlay } from './components/SnowfallOverlay'
import { AppDataProvider } from './state/AppDataContext'
import { ThemeProvider } from './state/ThemeContext'
import { I18nProvider, useI18n } from './i18n'

const LandingPage = lazy(() =>
  import('./pages/LandingPage').then((module) => ({ default: module.LandingPage })),
)
const DashboardPage = lazy(() =>
  import('./pages/DashboardPage').then((module) => ({ default: module.DashboardPage })),
)
const FieldsPage = lazy(() =>
  import('./pages/FieldsPage').then((module) => ({ default: module.FieldsPage })),
)
const FieldDetailPage = lazy(() =>
  import('./pages/FieldDetailPage').then((module) => ({ default: module.FieldDetailPage })),
)
const ForecastPage = lazy(() =>
  import('./pages/ForecastPage').then((module) => ({ default: module.ForecastPage })),
)
const AlertsPage = lazy(() =>
  import('./pages/AlertsPage').then((module) => ({ default: module.AlertsPage })),
)
const FamilyPage = lazy(() =>
  import('./pages/FamilyPage').then((module) => ({ default: module.FamilyPage })),
)
const SettingsPage = lazy(() =>
  import('./pages/SettingsPage').then((module) => ({ default: module.SettingsPage })),
)
const NotFoundPage = lazy(() =>
  import('./pages/NotFoundPage').then((module) => ({ default: module.NotFoundPage })),
)

function RouteFallback() {
  const { t } = useI18n()
  return (
    <div role="status" aria-live="polite" className="px-4 py-16 text-center text-muted">
      {t('common.loading')}
    </div>
  )
}

export default function App() {
  return (
    <ThemeProvider>
      <I18nProvider>
        <AppDataProvider>
          <SnowfallOverlay />
          <Suspense fallback={<RouteFallback />}>
            <Routes>
              <Route path="/" element={<LandingPage />} />
              <Route element={<AppShell />}>
                <Route path="/dashboard" element={<DashboardPage />} />
                <Route path="/fields" element={<FieldsPage />} />
                <Route path="/fields/:fieldId" element={<FieldDetailPage />} />
                <Route path="/forecast" element={<ForecastPage />} />
                <Route path="/alerts" element={<AlertsPage />} />
                <Route path="/family" element={<FamilyPage />} />
                <Route path="/settings" element={<SettingsPage />} />
                <Route path="*" element={<NotFoundPage />} />
              </Route>
            </Routes>
          </Suspense>
        </AppDataProvider>
      </I18nProvider>
    </ThemeProvider>
  )
}
