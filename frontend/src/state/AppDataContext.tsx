import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { dataAdapter, defaultDemoScenario } from '../services/adapter'
import { DEMO_ALERT_STATE_KEY } from '../services/demo'
import { useOptionalAuth } from './AuthContext'
import type {
  AlertFeed,
  DemoScenario,
  Evaluation,
  Field,
  FieldInput,
  FieldUpdate,
  Forecast,
} from '../services/types'

const SELECTED_KEY = 'fg.selectedField.v1'
const SCENARIO_KEY = 'fg.demo.scenario.v1'
const ALERTS_READ_KEY = 'fg.alerts.read.v1'

interface AppDataValue {
  mode: 'demo' | 'api'
  isDemo: boolean
  fields: Field[]
  selectedFieldId: string | null
  selectedField: Field | null
  forecast: Forecast | null
  evaluation: Evaluation | null
  alerts: AlertFeed
  loadingFields: boolean
  loadingFieldData: boolean
  error: string | null
  demoScenario: DemoScenario
  unreadCount: number
  markAlertsRead: (alertIds: string[]) => void
  selectField: (fieldId: string) => void
  refresh: () => void
  addField: (input: FieldInput) => Promise<Field>
  updateField: (fieldId: string, update: FieldUpdate) => Promise<Field>
  deleteField: (fieldId: string) => Promise<void>
  setDemoScenario: (scenario: DemoScenario) => void
  resetDemoFields: () => void
}

const AppDataContext = createContext<AppDataValue | null>(null)

function readSelected(): string | null {
  try {
    return window.localStorage.getItem(SELECTED_KEY)
  } catch {
    return null
  }
}

function readScenario(): DemoScenario {
  try {
    const saved = window.localStorage.getItem(SCENARIO_KEY)
    if (saved === 'frost' || saved === 'mild' || saved === 'borderline') return saved
  } catch {
    // fall through to configured default
  }
  return defaultDemoScenario
}

function readReadAlerts(): string[] {
  try {
    const raw = window.localStorage.getItem(ALERTS_READ_KEY)
    const parsed = raw ? (JSON.parse(raw) as unknown) : []
    return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === 'string') : []
  } catch {
    return []
  }
}

export function AppDataProvider({ children }: { children: ReactNode }) {
  const isDemo = dataAdapter.isDemo
  const auth = useOptionalAuth()
  const authUserId = auth?.user?.user_id ?? null
  const authWaiting = Boolean(!isDemo && auth && (auth.loadingAuth || !auth.user))
  const [fields, setFields] = useState<Field[]>([])
  const [selectedFieldId, setSelectedFieldId] = useState<string | null>(() => readSelected())
  const [forecast, setForecast] = useState<Forecast | null>(null)
  const [evaluation, setEvaluation] = useState<Evaluation | null>(null)
  const [alerts, setAlerts] = useState<AlertFeed>({ available: isDemo, alerts: [] })
  const [unseenNoteIds, setUnseenNoteIds] = useState<string[]>([])
  const [loadingFields, setLoadingFields] = useState(true)
  const [loadingFieldData, setLoadingFieldData] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [demoScenario, setDemoScenarioState] = useState<DemoScenario>(readScenario)
  const [revision, setRevision] = useState(0)
  const [readRevision, setReadRevision] = useState(0)
  const refreshedAlertIds = useRef(new Set<string>())

  const refresh = useCallback(() => setRevision((value) => value + 1), [])

  const markAlertsRead = useCallback((alertIds: string[]) => {
    if (alertIds.length === 0) return
    try {
      const merged = Array.from(new Set([...readReadAlerts(), ...alertIds])).slice(-200)
      window.localStorage.setItem(ALERTS_READ_KEY, JSON.stringify(merged))
    } catch {
      // Read state is a convenience; alerts still work without storage.
    }
    setReadRevision((value) => value + 1)
  }, [])

  const selectField = useCallback((fieldId: string) => {
    setSelectedFieldId((current) => (current === fieldId ? current : fieldId))
    try {
      window.localStorage.setItem(SELECTED_KEY, fieldId)
    } catch {
      // Selection still works in memory.
    }
  }, [])

  const setDemoScenario = useCallback((scenario: DemoScenario) => {
    setDemoScenarioState(scenario)
    try {
      window.localStorage.setItem(SCENARIO_KEY, scenario)
    } catch {
      // Scenario still changes in memory.
    }
  }, [])

  const resetDemoFields = useCallback(() => {
    try {
      window.localStorage.removeItem('fg.demo.fields.v1')
      window.localStorage.removeItem(DEMO_ALERT_STATE_KEY)
      window.localStorage.removeItem('fg.demo.customAlerts.v1')
      window.localStorage.removeItem('fg.demo.deletedAlerts.v1')
      window.localStorage.removeItem('fg.demo.reminders.v1')
      window.localStorage.removeItem('fg.demo.notifications.v1')
      window.localStorage.removeItem('fg.api.fieldLabels.v1')
      window.localStorage.removeItem(ALERTS_READ_KEY)
      window.localStorage.removeItem(SELECTED_KEY)
    } catch {
      // Ignore storage errors.
    }
    setSelectedFieldId(null)
    refresh()
  }, [refresh])

  const addField = useCallback(
    async (input: FieldInput) => {
      const field = await dataAdapter.createField(input)
      selectField(field.field_id)
      refresh()
      return field
    },
    [refresh, selectField],
  )

  const updateField = useCallback(
    async (fieldId: string, update: FieldUpdate) => {
      const field = await dataAdapter.updateField(fieldId, update)
      refresh()
      return field
    },
    [refresh],
  )

  const deleteField = useCallback(
    async (fieldId: string) => {
      await dataAdapter.deleteField(fieldId)
      if (selectedFieldId === fieldId) {
        setSelectedFieldId(null)
        try {
          window.localStorage.removeItem(SELECTED_KEY)
        } catch {
          // Ignore storage failures.
        }
      }
      refresh()
    },
    [refresh, selectedFieldId],
  )

  // Load fields and the alert feed.
  useEffect(() => {
    let cancelled = false
    if (authWaiting) {
      // Connected mode requires sign-in before reading user-scoped fields and alerts.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setFields([])
      setSelectedFieldId(null)
      setForecast(null)
      setEvaluation(null)
      setAlerts({ available: false, alerts: [] })
      setUnseenNoteIds([])
      setLoadingFields(false)
      setError(null)
      return
    }
    setLoadingFields(true)
    setError(null)
    dataAdapter
      .listFields()
      .then(async (nextFields) => {
        if (cancelled) return
        setFields(nextFields)
        const stillThere = nextFields.some((field) => field.field_id === selectedFieldId)
        if (!stillThere) {
          const first = nextFields[0]?.field_id ?? null
          if (first) selectField(first)
          else setSelectedFieldId(null)
        }
        try {
          const [feed, notesFeed] = await Promise.all([
            dataAdapter.listAlerts(nextFields, demoScenario),
            dataAdapter.listNotifications().catch(() => null),
          ])
          if (!cancelled) {
            setAlerts(feed)
            const awaitingNotes = (notesFeed?.notifications ?? [])
              .filter((item) => item.acknowledgement === 'awaiting')
              .map((item) => item.id)
            setUnseenNoteIds(awaitingNotes)
          }
        } catch (alertError) {
          if (!cancelled) {
            // Never show stale or guessed alerts when the alert service fails.
            setAlerts({ available: false, alerts: [] })
            setUnseenNoteIds([])
            setError(
              alertError instanceof Error ? alertError.message : 'Could not load alerts.',
            )
          }
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Could not load fields.')
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingFields(false)
      })
    return () => {
      cancelled = true
    }
  }, [revision, demoScenario, isDemo, selectedFieldId, selectField, authWaiting, authUserId])

  const selectedField = useMemo(
    () => fields.find((field) => field.field_id === selectedFieldId) ?? null,
    [fields, selectedFieldId],
  )

  // Load forecast and risk for the selected field. Clear old field data first so switching
  // fields never shows stale numbers from the previous field.
  useEffect(() => {
    let cancelled = false
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setForecast(null)
    setEvaluation(null)
    setLoadingFieldData(false)
    if (!selectedField) return
    setLoadingFieldData(true)
    setError(null)
    const scenario = isDemo ? demoScenario : undefined
    dataAdapter
      .getForecast(selectedField, scenario)
      .then(async (nextForecast) => {
        if (cancelled) return
        setForecast(nextForecast)
        const nextEvaluation = await dataAdapter.evaluateRisk(
          nextForecast,
          selectedField.crop,
          selectedField.stage,
          false,
          selectedField.field_id,
        )
        let evaluationSaveError: unknown = null
        if (!isDemo) {
          try {
            await dataAdapter.saveRiskEvaluation(selectedField.field_id, nextEvaluation)
          } catch (saveError) {
            evaluationSaveError = saveError
          }
        }
        if (!cancelled) {
          setEvaluation(nextEvaluation)
          if (evaluationSaveError) {
            setError(
              evaluationSaveError instanceof Error
                ? evaluationSaveError.message
                : 'Could not save the frost evaluation for AI explanation.',
            )
          }
          if (
            !isDemo &&
            (nextEvaluation.risk.risk_level === 'high' ||
              nextEvaluation.risk.risk_level === 'critical')
          ) {
            const createAlert = dataAdapter.createAlert
            createAlert?.(selectedField, nextEvaluation.risk)
              ?.then((alert) => {
                if (!cancelled && !refreshedAlertIds.current.has(alert.id)) {
                  if (refreshedAlertIds.current.size >= 200) {
                    const oldest = refreshedAlertIds.current.values().next().value
                    if (oldest) refreshedAlertIds.current.delete(oldest)
                  }
                  refreshedAlertIds.current.add(alert.id)
                  refresh()
                }
              })
              ?.catch((alertError: unknown) => {
                if (!cancelled) {
                  setError(
                    alertError instanceof Error
                      ? alertError.message
                      : 'Could not save the frost alert.',
                  )
                }
              })
          }
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setForecast(null)
          setEvaluation(null)
          setError(err instanceof Error ? err.message : 'Could not load this field.')
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingFieldData(false)
      })
    return () => {
      cancelled = true
    }
  }, [selectedField, demoScenario, isDemo, revision, refresh])

  const unreadCount = useMemo(() => {
    void readRevision // recompute when alerts are marked read
    if (!alerts.available && unseenNoteIds.length === 0) return 0
    const read = new Set(readReadAlerts())
    const unseenIds = new Set<string>()
    for (const alert of alerts.alerts) {
      if (alert.acknowledgement === 'awaiting' && !read.has(alert.id)) {
        unseenIds.add(alert.id)
      }
    }
    for (const noteId of unseenNoteIds) {
      if (!read.has(noteId)) {
        unseenIds.add(noteId)
      }
    }
    return unseenIds.size
  }, [alerts, unseenNoteIds, readRevision])

  const value = useMemo<AppDataValue>(
    () => ({
      mode: dataAdapter.mode,
      isDemo,
      fields,
      selectedFieldId,
      selectedField,
      forecast,
      evaluation,
      alerts,
      loadingFields,
      loadingFieldData,
      error,
      demoScenario,
      unreadCount,
      markAlertsRead,
      selectField,
      refresh,
      addField,
      updateField,
      deleteField,
      setDemoScenario,
      resetDemoFields,
    }),
    [
      isDemo,
      fields,
      selectedFieldId,
      selectedField,
      forecast,
      evaluation,
      alerts,
      loadingFields,
      loadingFieldData,
      error,
      demoScenario,
      unreadCount,
      markAlertsRead,
      selectField,
      refresh,
      addField,
      updateField,
      deleteField,
      setDemoScenario,
      resetDemoFields,
    ],
  )

  return <AppDataContext.Provider value={value}>{children}</AppDataContext.Provider>
}

export function useAppData(): AppDataValue {
  const context = useContext(AppDataContext)
  if (!context) throw new Error('useAppData must be used inside AppDataProvider')
  return context
}
