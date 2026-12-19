import { lazy, Suspense } from 'react'
import { Route, Routes } from 'react-router-dom'
import { AppShell } from './components/AppShell'
import { SnowfallOverlay } from './components/SnowfallOverlay'
import { AppDataProvider } from './state/AppDataContext'
import { AuthProvider, useOptionalAuth } from './state/AuthContext'
import { ThemeProvider } from './state/ThemeContext'
import { I18nProvider, useI18n } from './i18n'
import { LoadingBlock } from './components/ui'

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
const AuthPage = lazy(() =>
  import('./pages/AuthPage').then((module) => ({ default: module.AuthPage })),
)
const NotFoundPage = lazy(() =>
  import('./pages/NotFoundPage').then((module) => ({ default: module.NotFoundPage })),
)

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { t } = useI18n()
  const auth = useOptionalAuth()
  if (!auth || !auth.authRequired) return <>{children}</>
  if (auth.loadingAuth) return <LoadingBlock label={t('common.loading')} />
  if (!auth.user) return <AuthPage />
  return <>{children}</>
}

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
        <AuthProvider>
          <AppDataProvider>
            <SnowfallOverlay />
            <Suspense fallback={<RouteFallback />}>
              <Routes>
                <Route path="/" element={<LandingPage />} />
                <Route element={<AppShell />}>
                  <Route path="/login" element={<AuthPage />} />
                  <Route
                    path="/dashboard"
                    element={
                      <ProtectedRoute>
                        <DashboardPage />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/fields"
                    element={
                      <ProtectedRoute>
                        <FieldsPage />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/fields/:fieldId"
                    element={
                      <ProtectedRoute>
                        <FieldDetailPage />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/forecast"
                    element={
                      <ProtectedRoute>
                        <ForecastPage />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/alerts"
                    element={
                      <ProtectedRoute>
                        <AlertsPage />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/family"
                    element={
                      <ProtectedRoute>
                        <FamilyPage />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/settings"
                    element={
                      <ProtectedRoute>
                        <SettingsPage />
                      </ProtectedRoute>
                    }
                  />
                  <Route path="*" element={<NotFoundPage />} />
                </Route>
              </Routes>
            </Suspense>
          </AppDataProvider>
        </AuthProvider>
      </I18nProvider>
    </ThemeProvider>
  )
}
