import { cleanup, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { dataAdapter } from '../services/adapter'
import { AppDataProvider, useAppData } from '../state/AppDataContext'

const field = {
  field_id: 'abc12345',
  name: 'Iceland field',
  child_name: 'Child',
  parent_name: 'Farmer',
  crop: 'mustard',
  stage: 'flowering',
  lat: 64.1466,
  lon: -21.9426,
  language: 'en',
}

function RiskProbe() {
  const { evaluation, alerts, unreadCount } = useAppData()
  return (
    <>
      <span data-testid="risk-level">{evaluation?.risk.risk_level ?? 'loading'}</span>
      <span data-testid="alert-count">{alerts.alerts.length}</span>
      <span data-testid="unread-count">{unreadCount}</span>
    </>
  )
}

afterEach(() => {
  cleanup()
  window.localStorage.clear()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

describe('connected dashboard risk alerts', () => {
  it.each([
    ['high', 80, 'recheck', true, false],
    ['critical', 95, 'recheck', true, false],
    ['critical', 95, 'recheck', true, true],
    ['moderate', 55, 'ignore', false, false],
    ['low', 20, 'ignore', false, false],
  ] as const)(
    'persists a dashboard alert only for %s risk (existing alert: %s)',
    async (riskLevel, score, decision, shouldAlert, alreadyPersisted) => {
      vi.stubEnv('VITE_FG_DATA_MODE', 'api')
      vi.stubEnv('VITE_FG_API_BASE_URL', 'https://api.example.test')
      expect(dataAdapter.isDemo).toBe(false)

      const risk = {
        score,
        risk_level: riskLevel,
        confidence: 'high',
        worst_hour: '2026-12-19T04:00',
        min_temp_c: -1,
        effective_min_c: -1,
        critical_c: 2,
        crop: 'mustard',
        stage: 'flowering',
        reasons: [],
        recommendations: ['Protect the crop.'],
      }
      let savedAlert: Record<string, unknown> | null = alreadyPersisted
        ? {
            id: 'al_1234567890abcdef',
            field_id: field.field_id,
            field_name: field.name,
            crop: field.crop,
            decision: 'alert',
            severity: riskLevel === 'critical' ? 'critical' : 'warning',
            created_at: '2026-12-19T00:00:00Z',
            acknowledgement_status: 'pending',
            escalation_status: 'pending',
            message: 'Frost warning',
          }
        : null
      let feedVisible = !alreadyPersisted
      const createRequests: Record<string, unknown>[] = []
      const evaluationSaves: Record<string, unknown>[] = []
      const duplicateResponses: boolean[] = []
      const makeResponse = (body: unknown, status = 200) =>
        Promise.resolve({
          ok: status >= 200 && status < 300,
          status,
          json: () => Promise.resolve(body),
        })

      vi.stubGlobal(
        'fetch',
        vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
          const path = new URL(String(input)).pathname
          const method = init?.method ?? 'GET'

          if (path === '/fields' && method === 'GET') return makeResponse([field])
          if (path === '/forecast') {
            return makeResponse({
              lat: field.lat,
              lon: field.lon,
              source: 'test forecast',
              hours: [{ time: risk.worst_hour, temperature_c: risk.min_temp_c }],
            })
          }
          if (path === '/risk/evaluate') {
            return makeResponse({ risk, decision })
          }
          if (path === '/risk-evaluations' && method === 'POST') {
            evaluationSaves.push(JSON.parse(String(init?.body)) as Record<string, unknown>)
            return makeResponse({ field_id: field.field_id })
          }
          if (path === '/alerts' && method === 'POST') {
            const payload = JSON.parse(String(init?.body)) as Record<string, unknown>
            createRequests.push(payload)
            const duplicate = savedAlert !== null
            duplicateResponses.push(duplicate)
            savedAlert ??= {
              id: 'al_1234567890abcdef',
              field_id: field.field_id,
              field_name: field.name,
              crop: field.crop,
              decision: 'alert',
              severity: riskLevel === 'critical' ? 'critical' : 'warning',
              created_at: '2026-12-19T00:00:00Z',
              acknowledgement_status: 'pending',
              escalation_status: 'pending',
              message: 'Frost warning',
            }
            feedVisible = true
            return makeResponse({ id: savedAlert.id, duplicate }, duplicate ? 200 : 201)
          }
          if (path === '/alerts' && method === 'GET') {
            return makeResponse({ alerts: feedVisible && savedAlert ? [savedAlert] : [] })
          }
          if (path === '/notifications') {
            const notifications = feedVisible && savedAlert
              ? [
                  {
                    id: savedAlert.id,
                    field_id: field.field_id,
                    field_name: field.name,
                    crop: field.crop,
                    type: 'frost_alert',
                    title: 'Frost warning',
                    message: 'Frost warning',
                    risk_level: riskLevel,
                    decision: 'alert',
                    alert_id: savedAlert.id,
                    created_at: savedAlert.created_at,
                    acknowledgement_status: 'pending',
                    source: 'alert',
                  },
                ]
              : []
            return makeResponse({
              notifications,
              count: notifications.length,
              unread_count: notifications.length,
            })
          }
          return makeResponse({ error: `Unexpected request ${method} ${path}` }, 404)
        }),
      )

      render(
        <AppDataProvider>
          <RiskProbe />
        </AppDataProvider>,
      )

      await waitFor(() => {
        expect(screen.getByTestId('risk-level')).toHaveTextContent(riskLevel)
      })
      await waitFor(() => expect(evaluationSaves.length).toBeGreaterThan(0))
      expect(evaluationSaves[0]).toMatchObject({
        field_id: field.field_id,
        evaluation: { risk: { risk_level: riskLevel } },
      })
      if (shouldAlert) {
        await waitFor(() => {
          expect(createRequests.length).toBeGreaterThan(0)
          expect(screen.getByTestId('alert-count')).toHaveTextContent('1')
          expect(screen.getByTestId('unread-count')).toHaveTextContent('1')
        })
        expect(createRequests[0]).toMatchObject({
          decision: 'alert',
          field: { field_id: field.field_id },
          risk: { risk_level: riskLevel },
        })
        if (alreadyPersisted) {
          expect(duplicateResponses[0]).toBe(true)
        }
      } else {
        await waitFor(() => expect(createRequests).toHaveLength(0))
        expect(screen.getByTestId('alert-count')).toHaveTextContent('0')
        expect(screen.getByTestId('unread-count')).toHaveTextContent('0')
      }
    },
  )
})
