import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import { dataAdapter, defaultDemoScenario } from '../services/adapter'
import type {
  AlertFeed,
  DemoScenario,
  Evaluation,
  Field,
  FieldInput,
  Forecast,
} from '../services/types'

const SELECTED_KEY = 'fg.selectedField.v1'
const SCENARIO_KEY = 'fg.demo.scenario.v1'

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
  selectField: (fieldId: string) => void
  refresh: () => void
  addField: (input: FieldInput) => Promise<Field>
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

export function AppDataProvider({ children }: { children: ReactNode }) {
  const isDemo = dataAdapter.isDemo
  const [fields, setFields] = useState<Field[]>([])
  const [selectedFieldId, setSelectedFieldId] = useState<string | null>(() => readSelected())
  const [forecast, setForecast] = useState<Forecast | null>(null)
  const [evaluation, setEvaluation] = useState<Evaluation | null>(null)
  const [alerts, setAlerts] = useState<AlertFeed>({ available: isDemo, alerts: [] })
  const [loadingFields, setLoadingFields] = useState(true)
  const [loadingFieldData, setLoadingFieldData] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [demoScenario, setDemoScenarioState] = useState<DemoScenario>(readScenario)
  const [revision, setRevision] = useState(0)

  const refresh = useCallback(() => setRevision((value) => value + 1), [])

  const selectField = useCallback((fieldId: string) => {
    setSelectedFieldId(fieldId)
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
      window.localStorage.removeItem('fg.api.fieldLabels.v1')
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
    // Data loading effect: start in the loading state before the async request.
    // eslint-disable-next-line react-hooks/set-state-in-effect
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
        const feed = await dataAdapter.listAlerts(nextFields, demoScenario)
        if (!cancelled) setAlerts(feed)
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
  }, [revision, demoScenario, isDemo, selectedFieldId, selectField])

  const selectedField = useMemo(
    () => fields.find((field) => field.field_id === selectedFieldId) ?? null,
    [fields, selectedFieldId],
  )

  // Load forecast and risk for the selected field.
  useEffect(() => {
    let cancelled = false
    if (!selectedField) {
      // Clear data when no field is selected.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setForecast(null)
      setEvaluation(null)
      return
    }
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
        )
        if (!cancelled) setEvaluation(nextEvaluation)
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
  }, [selectedField, demoScenario, isDemo, revision])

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
      selectField,
      refresh,
      addField,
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
      selectField,
      refresh,
      addField,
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

