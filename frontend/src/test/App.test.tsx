import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import '../pages/DashboardPage'
import App from '../App'

describe('app screens', () => {
  it('shows the landing value message and dashboard link', async () => {
    render(
      <MemoryRouter initialEntries={['/']}>
        <App />
      </MemoryRouter>,
    )
    expect(
      await screen.findByRole(
        'heading',
        { level: 1, name: /know when frost can hurt your crop/i },
        { timeout: 15000 },
      ),
    ).toBeInTheDocument()
    const links = screen.getAllByRole('link', { name: /open my dashboard/i })
    expect(links.length).toBeGreaterThan(0)
  })

  it('shows the demo frost dashboard for field 8ef1a744', async () => {
    render(
      <MemoryRouter initialEntries={['/dashboard']}>
        <App />
      </MemoryRouter>,
    )
    expect(
      await screen.findByRole(
        'heading',
        { name: /high frost risk tonight/i },
        { timeout: 15000 },
      ),
    ).toBeInTheDocument()
    expect(screen.getByText(/demo data is on/i)).toBeInTheDocument()
    expect(screen.getAllByText("Papa's mustard field").length).toBeGreaterThan(0)
    expect(screen.getByText('Waiting for a reply')).toBeInTheDocument()
  })

  it('shows an honest unavailable state for the alert page when needed', async () => {
    render(
      <MemoryRouter initialEntries={['/alerts']}>
        <App />
      </MemoryRouter>,
    )
    expect(
      await screen.findByRole(
        'heading',
        { name: /alerts and notifications/i },
        { timeout: 15000 },
      ),
    ).toBeInTheDocument()
    expect(
      await screen.findByText(/saved to demo outbox/i, undefined, { timeout: 15000 }),
    ).toBeInTheDocument()
  })
})
