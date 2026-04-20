import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import LampControlApp from './App'
import { APP_STORAGE_KEYS } from './lib/constants'
import type { LampFrame, TransportAdapter, TransportStatus } from './lib/types'

class MockTransport implements TransportAdapter {
  private connected = false
  private frameSubscribers = new Set<(frame: LampFrame) => void>()
  private statusSubscribers = new Set<(status: TransportStatus) => void>()

  public readonly sentPackets: Array<{ label: string; packet: Uint8Array }> = []

  private readonly mode: 'connected' | 'unsupported'

  constructor(mode: 'connected' | 'unsupported' = 'connected') {
    this.mode = mode
  }

  async connect(): Promise<void> {
    if (this.mode === 'unsupported') {
      this.connected = false
      this.emitStatus({
        state: 'unsupported_ble',
        message: 'Required service not found',
      })
      return
    }

    this.connected = true
    this.emitStatus({
      state: 'connected',
      message: 'Connected',
      deviceId: 'mock-device',
      deviceName: 'Mock Device',
    })
  }

  async disconnect(): Promise<void> {
    this.connected = false
    this.emitStatus({ state: 'disconnected', message: 'Disconnected' })
  }

  async send(packet: Uint8Array, label = 'TX'): Promise<void> {
    this.sentPackets.push({ label, packet })
  }

  isConnected(): boolean {
    return this.connected
  }

  getConnectedDeviceId(): string | null {
    return this.connected ? 'mock-device' : null
  }

  onFrame(callback: (frame: LampFrame) => void): () => void {
    this.frameSubscribers.add(callback)
    return () => {
      this.frameSubscribers.delete(callback)
    }
  }

  onStatus(callback: (status: TransportStatus) => void): () => void {
    this.statusSubscribers.add(callback)
    return () => {
      this.statusSubscribers.delete(callback)
    }
  }

  emitStatus(status: TransportStatus): void {
    this.statusSubscribers.forEach((subscriber) => {
      subscriber(status)
    })
  }

  emitFrame(frame: LampFrame): void {
    this.frameSubscribers.forEach((subscriber) => {
      subscriber(frame)
    })
  }
}

function seedOnePointSchedule(): void {
  localStorage.setItem(
    APP_STORAGE_KEYS.schedule,
    JSON.stringify([
      {
        id: 'point-1',
        hour: 6,
        minute: 30,
        channels: [
          { level: 20, night: false },
          { level: 35, night: false },
          { level: 40, night: true },
          { level: 55, night: false },
          { level: 65, night: false },
          { level: 80, night: false },
          ...Array.from({ length: 6 }, () => ({ level: 90, night: false })),
        ],
      },
    ]),
  )
}

describe('LampControlApp integration', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  afterEach(() => {
    cleanup()
  })

  it('sends schedule point packets followed by START', async () => {
    const transport = new MockTransport('connected')
    seedOnePointSchedule()

    render(<LampControlApp transport={transport} commandDelayMs={0} />)

    await userEvent.click(screen.getAllByRole('button', { name: 'Connect Device' })[0])
    await userEvent.click(screen.getByRole('button', { name: 'Save Schedule to Controller' }))

    await waitFor(() => {
      expect(transport.sentPackets.length).toBe(2)
    })

    expect(transport.sentPackets[0].packet[1]).toBe(1)
    expect(Array.from(transport.sentPackets[0].packet.slice(12, 18))).toEqual([0, 0, 0, 0, 0, 0])
    expect(transport.sentPackets[1].packet[1]).toBe(0)
  })

  it('sends GET_PROGRAM sequence based on load point count', async () => {
    const transport = new MockTransport('connected')
    seedOnePointSchedule()

    render(<LampControlApp transport={transport} commandDelayMs={0} />)

    await userEvent.click(screen.getAllByRole('button', { name: 'Connect Device' })[0])

    const input = screen.getByLabelText('Load points')
    fireEvent.change(input, { target: { value: '3' } })

    await userEvent.click(screen.getByRole('button', { name: 'Load from Controller' }))

    await waitFor(() => {
      expect(transport.sentPackets.length).toBe(3)
    })

    expect(transport.sentPackets.map((item) => item.packet[1])).toEqual([1, 2, 3])
  })

  it('enters offline mode when BLE is unsupported', async () => {
    const transport = new MockTransport('unsupported')
    seedOnePointSchedule()

    render(<LampControlApp transport={transport} commandDelayMs={0} />)

    await userEvent.click(screen.getAllByRole('button', { name: 'Connect Device' })[0])

    await waitFor(() => {
      expect(screen.getByText(/does not expose required BLE services/i)).toBeInTheDocument()
    })

    expect(screen.getByRole('button', { name: 'Save Schedule to Controller' })).toBeDisabled()
  })
})
