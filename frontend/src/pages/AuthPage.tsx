import { Camera, Eye, EyeOff, LogIn, ShieldCheck, Trash2, UserPlus } from 'lucide-react'
import { useState, type ChangeEvent, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { useI18n } from '../i18n'
import { dataAdapter } from '../services/adapter'
import { useAuth } from '../state/AuthContext'
import { resizeAvatarFile, UserAvatar } from '../components/UserAvatar'
import { Button, Card, ErrorNotice } from '../components/ui'

export function AuthPage({ redirectTo = '/dashboard' }: { redirectTo?: string }) {
  const { t, language, setLanguage } = useI18n()
  const { signIn, signUp } = useAuth()
  const navigate = useNavigate()
  const [mode, setMode] = useState<'login' | 'signup'>('login')

  const [identifier, setIdentifier] = useState('')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [mobile, setMobile] = useState('')
  const [password, setPassword] = useState('')
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null)
  const [showPassword, setShowPassword] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handleAvatarChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    setError(null)
    try {
      const resized = await resizeAvatarFile(file)
      setAvatarUrl(resized)
    } catch (err) {
      setError(err instanceof Error ? err.message : t('settings.avatarError'))
    }
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    setError(null)

    if (password.length < 6) {
      setError(t('auth.passwordError'))
      return
    }

    if (mode === 'login') {
      if (!identifier.trim()) {
        setError(t('auth.requiredError'))
        return
      }
      setSubmitting(true)
      try {
        const loggedUser = await signIn({ identifier: identifier.trim(), password })
        if (loggedUser.preferred_language) {
          setLanguage(loggedUser.preferred_language as typeof language)
        }
        navigate(redirectTo)
      } catch (err) {
        setError(err instanceof Error ? err.message : t('common.errorBody'))
      } finally {
        setSubmitting(false)
      }
      return
    }

    if (!name.trim() || !email.trim() || !mobile.trim()) {
      setError(t('auth.requiredError'))
      return
    }
    setSubmitting(true)
    try {
      await signUp({
        name: name.trim(),
        email: email.trim(),
        mobile: mobile.trim(),
        password,
        preferred_language: language,
        ...(avatarUrl ? { avatar_url: avatarUrl } : {}),
      })
      navigate(redirectTo)
    } catch (err) {
      setError(err instanceof Error ? err.message : t('common.errorBody'))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="mx-auto max-w-lg py-6">
      <Card snowCap="top-left-long" className="p-6 sm:p-8">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#145333] text-white shadow-soft">
            {mode === 'login' ? (
              <LogIn size={20} aria-hidden="true" />
            ) : (
              <UserPlus size={20} aria-hidden="true" />
            )}
          </div>
          <div>
            <h1 className="text-xl font-extrabold sm:text-2xl">
              {mode === 'login' ? t('auth.signInTitle') : t('auth.signUpTitle')}
            </h1>
            <p className="mt-0.5 text-sm text-muted">
              {mode === 'login' ? t('auth.signInSub') : t('auth.signUpSub')}
            </p>
          </div>
        </div>

        {dataAdapter.isDemo ? (
          <div className="mt-4 flex items-start gap-2 rounded-2xl border border-amber-200 bg-amber-50 p-3 text-xs font-medium text-amber-800">
            <ShieldCheck size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
            <span>{t('auth.demoBanner')}</span>
          </div>
        ) : null}

        {error ? (
          <div className="mt-4">
            <ErrorNotice
              title={t('common.errorTitle')}
              message={error}
              retryLabel={t('common.close')}
              onRetry={() => setError(null)}
            />
          </div>
        ) : null}

        <form onSubmit={handleSubmit} noValidate className="mt-5 space-y-4">
          {mode === 'login' ? (
            <div>
              <label className="fg-label" htmlFor="auth-identifier">
                {t('auth.identifierLabel')}
              </label>
              <input
                id="auth-identifier"
                className="fg-input"
                autoComplete="username"
                value={identifier}
                onChange={(event) => setIdentifier(event.target.value)}
                placeholder={t('auth.identifierPlaceholder')}
              />
            </div>
          ) : (
            <>
              <div>
                <label className="fg-label" htmlFor="auth-name">
                  {t('auth.nameLabel')}
                </label>
                <input
                  id="auth-name"
                  className="fg-input"
                  autoComplete="name"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                />
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="fg-label" htmlFor="auth-email">
                    {t('auth.emailLabel')}
                  </label>
                  <input
                    id="auth-email"
                    type="email"
                    className="fg-input"
                    autoComplete="email"
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                  />
                </div>
                <div>
                  <label className="fg-label" htmlFor="auth-mobile">
                    {t('auth.mobileLabel')}
                  </label>
                  <input
                    id="auth-mobile"
                    type="tel"
                    inputMode="tel"
                    className="fg-input"
                    autoComplete="tel"
                    value={mobile}
                    onChange={(event) => setMobile(event.target.value)}
                    placeholder="+91 9876543210"
                  />
                </div>
              </div>
              <div className="rounded-2xl border border-cream-300/80 bg-cream-50/70 p-3.5">
                <p className="fg-label mb-2">{t('auth.avatarOptional')}</p>
                <div className="flex flex-wrap items-center gap-3.5">
                  <UserAvatar name={name.trim() || 'F'} avatarUrl={avatarUrl} size="lg" />
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <label className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-xl border border-cream-300 bg-surface px-3 py-1.5 text-xs font-semibold text-charcoal shadow-xs transition-colors hover:border-forest-400 hover:bg-forest-50">
                        <Camera size={14} aria-hidden="true" />
                        <span>{t('settings.avatarUpload')}</span>
                        <input
                          type="file"
                          accept="image/*"
                          aria-label={t('settings.avatarUpload')}
                          className="sr-only"
                          onChange={handleAvatarChange}
                        />
                      </label>
                      {avatarUrl ? (
                        <button
                          type="button"
                          onClick={() => setAvatarUrl(null)}
                          className="inline-flex min-h-9 cursor-pointer items-center gap-1 rounded-xl border border-cream-300 bg-surface px-2.5 py-1.5 text-xs font-semibold text-danger-700 transition-colors hover:border-danger-300 hover:bg-danger-50"
                        >
                          <Trash2 size={13} aria-hidden="true" />
                          {t('settings.avatarRemove')}
                        </button>
                      ) : null}
                    </div>
                    <p className="text-[11px] text-muted">{t('settings.avatarHint')}</p>
                  </div>
                </div>
              </div>
            </>
          )}

          <div>
            <label className="fg-label" htmlFor="auth-password">
              {t('auth.passwordLabel')}
            </label>
            <div className="relative">
              <input
                id="auth-password"
                type={showPassword ? 'text' : 'password'}
                className="fg-input pr-11"
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? t('auth.hidePassword') : t('auth.showPassword')}
                title={showPassword ? t('auth.hidePassword') : t('auth.showPassword')}
                className="absolute right-2.5 top-1/2 flex h-8 w-8 -translate-y-1/2 cursor-pointer items-center justify-center rounded-lg text-muted transition-colors hover:bg-cream-200/70 hover:text-charcoal"
              >
                {showPassword ? (
                  <EyeOff size={17} aria-hidden="true" />
                ) : (
                  <Eye size={17} aria-hidden="true" />
                )}
              </button>
            </div>
          </div>

          <Button type="submit" size="lg" className="w-full" disabled={submitting}>
            {mode === 'login' ? (
              <LogIn size={16} aria-hidden="true" />
            ) : (
              <UserPlus size={16} aria-hidden="true" />
            )}
            {mode === 'login'
              ? submitting
                ? t('auth.signingIn')
                : t('auth.signInButton')
              : submitting
                ? t('auth.signingUp')
                : t('auth.signUpButton')}
          </Button>
        </form>

        <div className="mt-5 border-t border-cream-300/80 pt-4 text-center">
          <button
            type="button"
            className="cursor-pointer text-sm font-semibold text-forest-700 hover:underline"
            onClick={() => {
              setMode(mode === 'login' ? 'signup' : 'login')
              setError(null)
            }}
          >
            {mode === 'login' ? t('auth.switchToSignUp') : t('auth.switchToSignIn')}
          </button>
        </div>
      </Card>
    </div>
  )
}
