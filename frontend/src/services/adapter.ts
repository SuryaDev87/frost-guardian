import { demoAdapter } from './demo'
import { apiAdapter } from './http'
import type { DataAdapter, DemoScenario } from './types'

function resolveAdapter(): DataAdapter {
  const explicitMode = (import.meta.env.VITE_FG_DATA_MODE ?? '').trim().toLowerCase()
  const hasBaseUrl = Boolean((import.meta.env.VITE_FG_API_BASE_URL ?? '').trim())
  const useApi = explicitMode === 'api' || (!explicitMode && hasBaseUrl)
  return useApi ? apiAdapter : demoAdapter
}

export const dataAdapter: DataAdapter = resolveAdapter()

const envScenario = (import.meta.env.VITE_FG_DEMO_SCENARIO ?? '').trim().toLowerCase()
const scenarios: DemoScenario[] = ['frost', 'mild', 'borderline']

export const defaultDemoScenario: DemoScenario = scenarios.includes(envScenario as DemoScenario)
  ? (envScenario as DemoScenario)
  : 'frost'
