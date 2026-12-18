import { describe, expect, it } from 'vitest'
import { demoAdapter, makeDemoEvaluation, makeDemoForecast } from '../services/demo'
import { CROP_STAGES } from '../services/types'

describe('demo adapter', () => {
  it('uses the known demo field 8ef1a744', async () => {
    const fields = await demoAdapter.listFields()
    const field = fields.find((item) => item.field_id === '8ef1a744')
    expect(field).toBeDefined()
    expect(field?.crop).toBe('mustard')
    expect(field?.stage).toBe('flowering')
  })

  it('matches the backend frost scenario for the demo field', async () => {
    const fields = await demoAdapter.listFields()
    const field = fields[0]
    const forecast = await demoAdapter.getForecast(field, 'frost')
    expect(forecast.hours).toHaveLength(18)
    expect(Math.min(...forecast.hours.map((hour) => hour.temperature_c ?? 99))).toBe(-1)
    const evaluation = await demoAdapter.evaluateRisk(forecast, field.crop, field.stage)
    expect(evaluation.decision).toBe('alert')
    expect(evaluation.risk.score).toBe(100)
    expect(evaluation.risk.confidence).toBe('high')
    expect(evaluation.risk.critical_c).toBe(0)
    expect(evaluation.risk.min_temp_c).toBe(-1)
  })

  it('gives ignore for mild and recheck for borderline', () => {
    const mild = makeDemoEvaluation(makeDemoForecast('mild', 26, 78), 'mustard', 'flowering')
    expect(mild.decision).toBe('ignore')
    const borderline = makeDemoEvaluation(
      makeDemoForecast('borderline', 26, 78),
      'mustard',
      'flowering',
    )
    expect(borderline.decision).toBe('recheck')
  })

  it('never marks demo alerts as real deliveries', async () => {
    const fields = await demoAdapter.listFields()
    const feed = await demoAdapter.listAlerts(fields, 'frost')
    expect(feed.available).toBe(true)
    expect(feed.alerts[0].simulated).toBe(true)
    expect(feed.alerts[0].delivery).toBe('simulated_outbox')
    expect(feed.alerts[0].acknowledgement).toBe('awaiting')
    expect(feed.alerts[0].escalation).toBe('waiting_period')
  })

  it('creates and deletes a demo field', async () => {
    const created = await demoAdapter.createField({
      name: 'Test field',
      parent_name: 'Papa',
      child_name: 'Aarav',
      crop: 'wheat',
      stage: 'flowering',
      lat: 26.9124,
      lon: 75.7873,
      location_name: 'Jaipur, Rajasthan',
    })
    let fields = await demoAdapter.listFields()
    expect(fields.some((f) => f.field_id === created.field_id)).toBe(true)

    await demoAdapter.deleteField(created.field_id)
    fields = await demoAdapter.listFields()
    expect(fields.some((f) => f.field_id === created.field_id)).toBe(false)
  })
})

describe('expanded demo crops and simulated workflow', () => {
  it('supports all crop configurations with provisional advice', () => {
    expect(Object.keys(CROP_STAGES)).toEqual(
      expect.arrayContaining(['tomato', 'peas', 'chickpea', 'barley', 'lentil', 'onion']),
    )
    const evaluation = makeDemoEvaluation(
      makeDemoForecast('frost', 26, 78),
      'tomato',
      'fruiting',
    )
    expect(evaluation.risk.provisional_threshold).toBe(true)
    expect(evaluation.risk.recommendations?.length).toBeGreaterThan(0)
    expect(evaluation.risk.risk_level).toBe('critical')
  })

  it('persists simulated acknowledgement and escalation for demo alerts', async () => {
    const fields = await demoAdapter.listFields()
    const feed = await demoAdapter.listAlerts(fields, 'frost')
    const alert = feed.alerts.find((item) => item.decision === 'alert')
    expect(alert).toBeDefined()
    if (!alert) return
    await demoAdapter.escalateAlert(alert.id)
    const escalated = (await demoAdapter.listAlerts(fields, 'frost')).alerts.find(
      (item) => item.id === alert.id,
    )
    expect(escalated?.escalation).toBe('escalated')
    await demoAdapter.acknowledgeAlert(alert.id)
    const acked = (await demoAdapter.listAlerts(fields, 'frost')).alerts.find(
      (item) => item.id === alert.id,
    )
    expect(acked?.acknowledgement).toBe('confirmed')
    expect(acked?.escalation).toBe('not_needed')
  })

  it('returns a clearly labelled simulated explanation in demo mode', async () => {
    const result = await demoAdapter.explainRisk('8ef1a744', 'en', 'what should I do?')
    expect(result.ai_generated).toBe(false)
    expect(result.source).toMatch(/simulated/i)
    expect(result.explanation).toMatch(/what should I do/)
  })
})
