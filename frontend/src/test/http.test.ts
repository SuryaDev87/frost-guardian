import { afterEach, describe, expect, it, vi } from 'vitest'
import { apiAdapter, ApiError } from '../services/http'

function mockFetch(status: number, body: unknown) {
  const fn = vi.fn().mockResolvedValue({
    ok: status >= 200 && status < 300,
    status,
    json: () => Promise.resolve(body),
  })
  vi.stubGlobal('fetch', fn)
  return fn
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

describe('http adapter', () => {
  it('lists fields from GET /fields and maps a display name', async () => {
    vi.stubEnv('VITE_FG_API_BASE_URL', 'https://api.example.test')
    const fetchMock = mockFetch(200, [
      {
        field_id: 'abc12345',
        parent_name: 'Papa',
        child_name: 'Aarav',
        crop: 'mustard',
        stage: 'flowering',
        lat: 26.2,
        lon: 78.1,
      },
    ])
    const fields = await apiAdapter.listFields()
    expect(fetchMock).toHaveBeenCalledWith(
      'https://api.example.test/fields',
      expect.objectContaining({ headers: expect.any(Object) }),
    )
    expect(fields[0].name).toBe('Mustard field')
  })

  it('shows a clear error when the service fails', async () => {
    vi.stubEnv('VITE_FG_API_BASE_URL', 'https://api.example.test')
    mockFetch(400, { error: 'lat and lon are required' })
    await expect(
      apiAdapter.getForecast({
        field_id: 'abc',
        name: 'Field',
        parent_name: 'Papa',
        child_name: 'Aarav',
        crop: 'mustard',
        stage: 'flowering',
        lat: 26.2,
        lon: 78.1,
      }),
    ).rejects.toThrow('lat and lon are required')
  })

  it('loads alert history and maps honest delivery states', async () => {
    vi.stubEnv('VITE_FG_API_BASE_URL', 'https://api.example.test')
    const fetchMock = mockFetch(200, {
      alerts: [
        {
          id: 'al_1234567890abcdef',
          field_id: 'abc12345',
          field_name: 'Papa field',
          crop: 'mustard',
          decision: 'alert',
          severity: 'critical',
          created_at: '2026-12-17T12:00:00+00:00',
          channel: 'outbox',
          delivery_status: 'queued',
          acknowledgement_status: 'acknowledged',
          escalation_status: 'cancelled',
          message: 'Hindi alert',
          simulated: true,
        },
        {
          id: 'al_telegram0000000',
          field_id: 'abc12345',
          decision: 'alert',
          created_at: '2026-12-17T13:00:00+00:00',
          channel: 'telegram',
          delivery_status: 'delivered',
          acknowledgement_status: 'pending',
          escalation_status: 'sent',
          message: 'Hindi alert',
          simulated: false,
        },
      ],
    })
    const feed = await apiAdapter.listAlerts([])
    expect(fetchMock).toHaveBeenCalledWith(
      'https://api.example.test/alerts',
      expect.objectContaining({ headers: expect.any(Object) }),
    )
    expect(feed.available).toBe(true)
    expect(feed.alerts[0].delivery).toBe('queued')
    expect(feed.alerts[0].acknowledgement).toBe('confirmed')
    expect(feed.alerts[0].escalation).toBe('not_needed')
    expect(feed.alerts[1].delivery).toBe('delivered')
    expect(feed.alerts[1].acknowledgement).toBe('awaiting')
    expect(feed.alerts[1].escalation).toBe('escalated')
  })

  it('does not fall back to demo data when alert history fails', async () => {
    vi.stubEnv('VITE_FG_API_BASE_URL', 'https://api.example.test')
    mockFetch(500, { error: 'alert service down' })
    await expect(apiAdapter.listAlerts([])).rejects.toThrow('alert service down')
  })

  it('updates contact details with PATCH /fields/{id}', async () => {
    vi.stubEnv('VITE_FG_API_BASE_URL', 'https://api.example.test')
    const fetchMock = mockFetch(200, {
      field_id: 'abc12345',
      name: 'Papa field',
      parent_name: 'Papa',
      child_name: 'Aarav',
      crop: 'mustard',
      stage: 'flowering',
      lat: 26.2,
      lon: 78.1,
      contact_phone: '+91 90000 00000',
    })
    const field = await apiAdapter.updateField('abc12345', {
      contact_phone: '+91 90000 00000',
    })
    expect(fetchMock).toHaveBeenCalledWith(
      'https://api.example.test/fields/abc12345',
      expect.objectContaining({
        method: 'PATCH',
        body: JSON.stringify({ contact_phone: '+91 90000 00000' }),
      }),
    )
    expect(field.contact_phone).toBe('+91 90000 00000')
  })

  it('posts an acknowledgement to the alert service', async () => {
    vi.stubEnv('VITE_FG_API_BASE_URL', 'https://api.example.test')
    const fetchMock = mockFetch(200, { id: 'al_123', acknowledgement_status: 'acknowledged' })
    await apiAdapter.acknowledgeAlert('al_123')
    expect(fetchMock).toHaveBeenCalledWith(
      'https://api.example.test/alerts/al_123/ack',
      expect.objectContaining({ method: 'POST' }),
    )
  })

  it('reports a clear error when no API address is set', async () => {
    vi.stubEnv('VITE_FG_API_BASE_URL', '')
    await expect(apiAdapter.listFields()).rejects.toBeInstanceOf(ApiError)
  })

  it('deletes a field with DELETE /fields/{id}', async () => {
    vi.stubEnv('VITE_FG_API_BASE_URL', 'https://api.example.test')
    const fetchMock = mockFetch(200, { deleted: true, field_id: 'abc12345' })
    await apiAdapter.deleteField('abc12345')
    expect(fetchMock).toHaveBeenCalledWith(
      'https://api.example.test/fields/abc12345',
      expect.objectContaining({ method: 'DELETE' }),
    )
  })
})
