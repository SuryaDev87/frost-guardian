import { afterEach, describe, expect, it, vi } from 'vitest'
import { apiAdapter, ApiError, authApi, clearAuthSession } from '../services/http'
import type { Evaluation } from '../services/types'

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
  clearAuthSession()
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

  it('creates a frost alert through the persistent alert endpoint', async () => {
    vi.stubEnv('VITE_FG_API_BASE_URL', 'https://api.example.test')
    const fetchMock = mockFetch(201, {
      id: 'al_1234567890abcdef',
      duplicate: false,
    })
    const result = await apiAdapter.createAlert(
      {
        field_id: 'abc12345',
        name: 'Iceland field',
        parent_name: 'Farmer',
        child_name: 'Child',
        crop: 'mustard',
        stage: 'flowering',
        lat: 64.1466,
        lon: -21.9426,
      },
      {
        score: 95,
        risk_level: 'critical',
        confidence: 'high',
        worst_hour: '2026-12-19T04:00',
        min_temp_c: -1,
        effective_min_c: -1,
        critical_c: 2,
        crop: 'mustard',
        stage: 'flowering',
        reasons: [],
      },
    )
    const body = JSON.parse(String((fetchMock.mock.calls[0]?.[1] as RequestInit).body))

    expect(result).toEqual({ id: 'al_1234567890abcdef', duplicate: false })
    expect(body.decision).toBe('alert')
    expect(body.field.field_id).toBe('abc12345')
    expect(body.risk.risk_level).toBe('critical')
    expect(fetchMock).toHaveBeenCalledWith(
      'https://api.example.test/alerts',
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

describe('connected mode new endpoints', () => {
  it('maps WhatsApp sent status and channel honestly', async () => {
    vi.stubEnv('VITE_FG_API_BASE_URL', 'https://api.example.test')
    mockFetch(200, {
      alerts: [
        {
          id: 'al_wa',
          field_id: 'abc',
          decision: 'alert',
          created_at: '2026-12-18T12:00:00+00:00',
          channel: 'whatsapp',
          delivery_status: 'sent',
          acknowledgement_status: 'pending',
          escalation_status: 'pending',
          simulated: false,
        },
      ],
    })
    const feed = await apiAdapter.listAlerts([])
    expect(feed.alerts[0].delivery).toBe('sent')
    expect(feed.alerts[0].channel).toBe('WhatsApp')
    expect(feed.alerts[0].simulated).toBe(false)
  })

  it('posts escalation requests to the alert API', async () => {
    vi.stubEnv('VITE_FG_API_BASE_URL', 'https://api.example.test')
    const fetchMock = mockFetch(200, { escalated: true })
    await apiAdapter.escalateAlert('al_123')
    expect(fetchMock).toHaveBeenCalledWith(
      'https://api.example.test/alerts/al_123/escalate',
      expect.objectContaining({ method: 'POST' }),
    )
  })

  it('sends field metadata and WhatsApp consent on create', async () => {
    vi.stubEnv('VITE_FG_API_BASE_URL', 'https://api.example.test')
    const fetchMock = mockFetch(201, {
      field_id: 'f1',
      name: 'Tomato plot',
      child_name: 'Aarav',
      parent_name: 'Papa',
      crop: 'tomato',
      stage: 'fruiting',
      lat: 26.2,
      lon: 78.1,
      location_name: 'Gwalior, Madhya Pradesh',
      child_phone: '+91 90000 00001',
      whatsapp_consent: true,
    })
    const field = await apiAdapter.createField({
      name: 'Tomato plot',
      parent_name: 'Papa',
      child_name: 'Aarav',
      crop: 'tomato',
      stage: 'fruiting',
      lat: 26.2,
      lon: 78.1,
      location_name: 'Gwalior, Madhya Pradesh',
      child_phone: '+91 90000 00001',
      whatsapp_consent: true,
    })
    const body = JSON.parse((fetchMock.mock.calls[0][1] as { body: string }).body)
    expect(body.location_name).toBe('Gwalior, Madhya Pradesh')
    expect(body.child_phone).toBe('+91 90000 00001')
    expect(body.whatsapp_consent).toBe(true)
    expect(field.location_name).toBe('Gwalior, Madhya Pradesh')
  })

  it('creates, lists and cancels reminders through the API', async () => {
    vi.stubEnv('VITE_FG_API_BASE_URL', 'https://api.example.test')
    const reminder = {
      id: 'rm_abc',
      field_id: 'abc',
      interval_hours: 6,
      due_at: '2026-12-18T18:00:00+00:00',
      created_at: '2026-12-18T12:00:00+00:00',
      updated_at: '2026-12-18T12:00:00+00:00',
    }
    let fetchMock = mockFetch(201, reminder)
    const created = await apiAdapter.createReminder('abc', 6)
    expect(created.id).toBe('rm_abc')
    expect(fetchMock).toHaveBeenCalledWith(
      'https://api.example.test/reminders',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ field_id: 'abc', interval_hours: 6 }),
      }),
    )
    mockFetch(200, { reminders: [reminder], count: 1 })
    const list = await apiAdapter.listReminders('abc')
    expect(list).toHaveLength(1)
    expect(list[0].due_at).toBe(reminder.due_at)
    fetchMock = mockFetch(200, { cancelled: true })
    await apiAdapter.cancelReminder('rm_abc')
    expect(fetchMock).toHaveBeenCalledWith(
      'https://api.example.test/reminders/rm_abc',
      expect.objectContaining({ method: 'DELETE' }),
    )
  })

  it('loads notification history, sends test notifications and acknowledges', async () => {
    vi.stubEnv('VITE_FG_API_BASE_URL', 'https://api.example.test')
    mockFetch(200, {
      notifications: [
        {
          id: 'nt_1',
          field_id: 'abc',
          field_name: 'Tomato plot',
          type: 'reminder',
          title: 'Risk update',
          message: 'Scheduled check complete',
          created_at: '2026-12-18T12:00:00+00:00',
          acknowledgement_status: 'pending',
          delivery_status: 'in_app',
          simulated: false,
          source: 'notification',
        },
        {
          id: 'al_1',
          field_id: 'abc',
          type: 'frost_alert',
          title: 'Frost warning',
          message: 'Alert text',
          created_at: '2026-12-18T11:00:00+00:00',
          acknowledgement_status: 'acknowledged',
          channel: 'outbox',
          delivery_status: 'queued',
          simulated: true,
          source: 'alert',
        },
      ],
      count: 2,
      unread_count: 1,
    })
    const feed = await apiAdapter.listNotifications('abc')
    expect(feed.unreadCount).toBe(1)
    expect(feed.notifications[0].delivery).toBe('in_app')
    expect(feed.notifications[0].acknowledgement).toBe('awaiting')
    expect(feed.notifications[1].delivery).toBe('queued')
    expect(feed.notifications[1].simulated).toBe(true)
    expect(feed.notifications[1].acknowledgement).toBe('confirmed')

    const fetchMock = mockFetch(201, {
      id: 'nt_2',
      type: 'test',
      title: 'Test notification',
      message: 'Stored test',
      created_at: '2026-12-18T13:00:00+00:00',
      acknowledgement_status: 'pending',
      delivery_status: 'in_app',
    })
    const testNote = await apiAdapter.sendTestNotification('abc', 'Tomato plot')
    expect(testNote.type).toBe('test')
    expect(fetchMock).toHaveBeenCalledWith(
      'https://api.example.test/notifications/test',
      expect.objectContaining({ method: 'POST' }),
    )

    const ackFetch = mockFetch(200, { id: 'nt_1', acknowledgement_status: 'acknowledged' })
    await apiAdapter.acknowledgeNotification('nt_1')
    expect(ackFetch).toHaveBeenCalledWith(
      'https://api.example.test/notifications/nt_1/ack',
      expect.objectContaining({ method: 'POST' }),
    )
  })

  it('triggers due reminders through the dev endpoint', async () => {
    vi.stubEnv('VITE_FG_API_BASE_URL', 'https://api.example.test')
    const fetchMock = mockFetch(200, { events: [{ field_id: 'abc' }], count: 1 })
    const result = await apiAdapter.runDueReminders()
    expect(result.count).toBe(1)
    expect(fetchMock).toHaveBeenCalledWith(
      'https://api.example.test/scheduled/reminders',
      expect.objectContaining({ method: 'POST' }),
    )
  })

  it('saves the deterministic evaluation for later AI explanation', async () => {
    vi.stubEnv('VITE_FG_API_BASE_URL', 'https://api.example.test')
    const evaluation = {
      risk: {
        score: 85,
        risk_level: 'high',
        confidence: 'high',
        worst_hour: '2026-12-19T04:00',
        min_temp_c: -0.5,
        effective_min_c: -0.5,
        critical_c: 0,
        crop: 'mustard',
        stage: 'flowering',
        reasons: ['Frost risk'],
      },
      decision: 'alert',
    } satisfies Evaluation
    const fetchMock = mockFetch(200, { field_id: 'abc12345', evaluation })

    await apiAdapter.saveRiskEvaluation('abc12345', evaluation)

    expect(fetchMock).toHaveBeenCalledWith(
      'https://api.example.test/risk-evaluations',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({
          field_id: 'abc12345',
          evaluation,
          context: { source: 'dashboard' },
        }),
      }),
    )
  })

  it('validates and calls POST /explain', async () => {
    vi.stubEnv('VITE_FG_API_BASE_URL', 'https://api.example.test')
    const fetchMock = mockFetch(200, {
      field_id: 'abc',
      language: 'hi',
      ai_generated: true,
      model_provider: 'gemini',
      explanation: 'सरल व्याख्या',
      source: 'Strands agent explanation',
    })
    const result = await apiAdapter.explainRisk('abc', 'hi', 'क्या करूँ?')
    expect(result.ai_generated).toBe(true)
    expect(fetchMock).toHaveBeenCalledWith(
      'https://api.example.test/explain',
      expect.objectContaining({ method: 'POST' }),
    )
  })

  it('stores token on login/signup and sends Bearer header on subsequent requests', async () => {
    vi.stubEnv('VITE_FG_API_BASE_URL', 'https://api.example.test')
    mockFetch(200, {
      token: 'fg1.test.sig',
      user: {
        user_id: 'u_1',
        name: 'Aarav',
        email: 'aarav@example.com',
        mobile: '+91 9876543210',
      },
    })
    const session = await authApi.login({ identifier: '+91 9876543210', password: 'password1' })
    expect(session.token).toBe('fg1.test.sig')

    const fieldsMock = mockFetch(200, [])
    await apiAdapter.listFields()
    expect(fieldsMock).toHaveBeenCalledWith(
      'https://api.example.test/fields',
      expect.objectContaining({
        headers: expect.objectContaining({ Authorization: 'Bearer fg1.test.sig' }),
      }),
    )

    const signupMock = mockFetch(201, {
      token: 'fg1.test.sig',
      user: {
        user_id: 'u_2',
        name: 'Aarav',
        email: 'aarav@example.com',
        mobile: '+91 9876543210',
        avatar_url: 'data:image/png;base64,AAA',
      },
    })
    await authApi.signup({
      name: 'Aarav',
      email: 'aarav@example.com',
      mobile: '+91 9876543210',
      password: 'password1',
      avatar_url: 'data:image/png;base64,AAA',
    })
    expect(JSON.parse(String((signupMock.mock.calls[0]?.[1] as RequestInit).body))).toMatchObject({
      avatar_url: 'data:image/png;base64,AAA',
    })
  })

  it('calls profile update with avatar_url, deleteAccount, reminder message, and sendTestAlert', async () => {
    vi.stubEnv('VITE_FG_API_BASE_URL', 'https://api.example.test')

    const patchMock = mockFetch(200, {
      user: {
        user_id: 'u_1',
        name: 'Aarav',
        email: 'aarav@example.com',
        mobile: '+91 9876543210',
        avatar_url: 'data:image/png;base64,AAA',
      },
    })
    const updated = await authApi.updateProfile({ avatar_url: 'data:image/png;base64,AAA' })
    expect(updated.avatar_url).toBe('data:image/png;base64,AAA')
    expect(patchMock).toHaveBeenCalledWith(
      'https://api.example.test/auth/me',
      expect.objectContaining({ method: 'PATCH' }),
    )

    const remMock = mockFetch(201, {
      id: 'rm_1',
      field_id: 'abc',
      interval_hours: 6,
      message: 'Check north edge',
      status: 'active',
    })
    const rem = await apiAdapter.createReminder('abc', 6, 'Check north edge')
    expect(rem.message).toBe('Check north edge')
    expect(JSON.parse(String((remMock.mock.calls[0]?.[1] as RequestInit).body))).toMatchObject({
      field_id: 'abc',
      interval_hours: 6,
      message: 'Check north edge',
    })

    const alertMock = mockFetch(201, {
      id: 'al_dev_1',
      field_id: 'abc',
      decision: 'alert',
      created_at: '2026-12-18T00:00:00Z',
    })
    const devAlert = await apiAdapter.sendTestAlert({
      field_id: 'abc',
      name: 'North Plot',
      child_name: 'Aarav',
      parent_name: 'Papa',
      crop: 'mustard',
      stage: 'flowering',
      lat: 26.2,
      lon: 78.1,
    })
    expect(devAlert.id).toBe('al_dev_1')
    expect(alertMock).toHaveBeenCalledWith(
      'https://api.example.test/alerts/test',
      expect.objectContaining({ method: 'POST' }),
    )

    const delMock = mockFetch(200, { deleted: true })
    await authApi.deleteAccount()
    expect(delMock).toHaveBeenCalledWith(
      'https://api.example.test/auth/me',
      expect.objectContaining({ method: 'DELETE' }),
    )

    const delAlertMock = mockFetch(200, { deleted: true, alert_id: 'al_1' })
    await apiAdapter.deleteAlert('al_1')
    expect(delAlertMock).toHaveBeenCalledWith(
      'https://api.example.test/alerts/al_1',
      expect.objectContaining({ method: 'DELETE' }),
    )

    const delNoteMock = mockFetch(200, { deleted: true, notification_id: 'nt_1' })
    await apiAdapter.deleteNotification('nt_1')
    expect(delNoteMock).toHaveBeenCalledWith(
      'https://api.example.test/notifications/nt_1',
      expect.objectContaining({ method: 'DELETE' }),
    )
  })
})
