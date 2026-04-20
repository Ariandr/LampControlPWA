import { beforeEach, describe, expect, it } from 'vitest'
import { APP_STORAGE_KEYS } from './constants'
import {
  loadBleConfig,
  loadLoadPointCount,
  loadScheduleFromStorage,
  saveBleConfig,
  saveScheduleToStorage,
} from './storage'

describe('storage', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  it('returns defaults when storage is empty', () => {
    expect(loadScheduleFromStorage()).toEqual([])
    expect(loadLoadPointCount()).toBe(12)
    expect(loadBleConfig().writeMode).toBe('without-response')
  })

  it('normalizes loaded schedule values', () => {
    localStorage.setItem(
      APP_STORAGE_KEYS.schedule,
      JSON.stringify([
        {
          id: 'a',
          hour: 30,
          minute: -5,
          channels: [{ level: 160, night: true }],
        },
      ]),
    )

    const loaded = loadScheduleFromStorage()
    expect(loaded).toHaveLength(1)
    expect(loaded[0].hour).toBe(23)
    expect(loaded[0].minute).toBe(0)
    expect(loaded[0].channels).toHaveLength(12)
    expect(loaded[0].channels[0].level).toBe(100)
  })

  it('persists and reloads BLE settings', () => {
    saveBleConfig({
      serviceUuid: 'ABC',
      txCharacteristicUuid: 'TX',
      rxCharacteristicUuid: 'RX',
      writeMode: 'with-response',
    })

    const loaded = loadBleConfig()
    expect(loaded.serviceUuid).toBe('abc')
    expect(loaded.txCharacteristicUuid).toBe('tx')
    expect(loaded.rxCharacteristicUuid).toBe('rx')
    expect(loaded.writeMode).toBe('with-response')
  })

  it('saves schedule in sorted order', () => {
    saveScheduleToStorage([
      {
        id: '2',
        hour: 12,
        minute: 30,
        channels: Array.from({ length: 12 }, () => ({ level: 20, night: false })),
      },
      {
        id: '1',
        hour: 5,
        minute: 15,
        channels: Array.from({ length: 12 }, () => ({ level: 10, night: false })),
      },
    ])

    const loaded = loadScheduleFromStorage()
    expect(loaded[0].id).toBe('1')
    expect(loaded[1].id).toBe('2')
  })
})
