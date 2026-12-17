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

  it('reports alert history as unavailable', async () => {
    const feed = await apiAdapter.listAlerts([])
    expect(feed).toEqual({ available: false, alerts: [] })
  })

  it('reports a clear error when no API address is set', async () => {
    vi.stubEnv('VITE_FG_API_BASE_URL', '')
    await expect(apiAdapter.listFields()).rejects.toBeInstanceOf(ApiError)
  })
})
