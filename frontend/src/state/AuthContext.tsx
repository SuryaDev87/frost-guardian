import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import { dataAdapter } from '../services/adapter'
import {
  authApi,
  clearAuthSession,
  getStoredAuthUser,
  getStoredToken,
} from '../services/http'
import type { AuthUser, LoginInput, SignUpInput } from '../services/types'

interface AuthContextValue {
  user: AuthUser | null
  token: string | null
  authRequired: boolean
  loadingAuth: boolean
  signIn: (input: LoginInput) => Promise<AuthUser>
  signUp: (input: SignUpInput) => Promise<AuthUser>
  refreshUser: () => Promise<void>
  signOut: () => void
  deleteAccount: () => Promise<void>
  setAuthUser: (user: AuthUser | null) => void
}

const AuthContext = createContext<AuthContextValue | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const isDemo = dataAdapter.isDemo
  const [token, setToken] = useState<string | null>(() => (isDemo ? null : getStoredToken()))
  const [user, setUser] = useState<AuthUser | null>(() => (isDemo ? null : getStoredAuthUser()))
  const [loadingAuth, setLoadingAuth] = useState<boolean>(() => !isDemo && Boolean(getStoredToken()))

  const signOut = useCallback(() => {
    clearAuthSession()
    setToken(null)
    setUser(null)
  }, [])

  const deleteAccount = useCallback(async () => {
    await authApi.deleteAccount()
    setToken(null)
    setUser(null)
  }, [])

  const refreshUser = useCallback(async () => {
    if (isDemo || !getStoredToken()) {
      setLoadingAuth(false)
      return
    }
    try {
      const me = await authApi.me()
      setUser(me)
      setToken(getStoredToken())
    } catch {
      signOut()
    } finally {
      setLoadingAuth(false)
    }
  }, [isDemo, signOut])

  useEffect(() => {
    if (isDemo || !getStoredToken()) {
      return
    }
    let cancelled = false
    authApi
      .me()
      .then((me) => {
        if (cancelled) return
        setUser(me)
        setToken(getStoredToken())
      })
      .catch(() => {
        if (!cancelled) signOut()
      })
      .finally(() => {
        if (!cancelled) setLoadingAuth(false)
      })
    return () => {
      cancelled = true
    }
  }, [isDemo, signOut])

  useEffect(() => {
    const onExpired = () => signOut()
    window.addEventListener('fg:auth-expired', onExpired)
    return () => window.removeEventListener('fg:auth-expired', onExpired)
  }, [signOut])

  const signIn = useCallback(async (input: LoginInput) => {
    const session = await authApi.login(input)
    setToken(session.token)
    setUser(session.user)
    return session.user
  }, [])

  const signUp = useCallback(async (input: SignUpInput) => {
    const session = await authApi.signup(input)
    setToken(session.token)
    setUser(session.user)
    return session.user
  }, [])

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      token,
      authRequired: !isDemo,
      loadingAuth,
      signIn,
      signUp,
      refreshUser,
      signOut,
      deleteAccount,
      setAuthUser: setUser,
    }),
    [user, token, isDemo, loadingAuth, signIn, signUp, refreshUser, signOut, deleteAccount],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useOptionalAuth(): AuthContextValue | null {
  return useContext(AuthContext)
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider')
  return ctx
}
