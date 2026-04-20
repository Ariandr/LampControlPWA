import {
  APP_STORAGE_KEYS,
  CHANNEL_COUNT,
  DEFAULT_BLE_CONFIG,
  DEFAULT_LOAD_POINT_COUNT,
  DEFAULT_RFCOMM_CHANNEL,
  MAX_SCHEDULE_POINTS,
} from './constants'
import { createSchedulePoint, normalizeChannels, sortSchedule } from './schedule'
import type { BleConfig, SchedulePoint } from './types'
import { clamp } from './utils'

function safeParse<T>(value: string | null): T | null {
  if (!value) {
    return null
  }

  try {
    return JSON.parse(value) as T
  } catch {
    return null
  }
}

function clampLoadPointCount(value: number): number {
  return clamp(Math.round(value), 1, MAX_SCHEDULE_POINTS)
}

function normalizeSchedulePoint(raw: SchedulePoint): SchedulePoint {
  return {
    id: raw.id || crypto.randomUUID(),
    hour: clamp(Math.round(raw.hour), 0, 23),
    minute: clamp(Math.round(raw.minute), 0, 59),
    channels: normalizeChannels(raw.channels).slice(0, CHANNEL_COUNT),
  }
}

export function loadScheduleFromStorage(): SchedulePoint[] {
  const parsed = safeParse<SchedulePoint[]>(localStorage.getItem(APP_STORAGE_KEYS.schedule))
  if (!parsed || !Array.isArray(parsed)) {
    return []
  }

  const normalized = parsed
    .filter((item): item is SchedulePoint => Boolean(item && typeof item === 'object'))
    .slice(0, MAX_SCHEDULE_POINTS)
    .map(normalizeSchedulePoint)

  return sortSchedule(normalized)
}

export function saveScheduleToStorage(schedule: SchedulePoint[]): void {
  localStorage.setItem(APP_STORAGE_KEYS.schedule, JSON.stringify(sortSchedule(schedule).slice(0, MAX_SCHEDULE_POINTS)))
}

export function loadLastAddress(): string {
  return localStorage.getItem(APP_STORAGE_KEYS.lastAddress) ?? ''
}

export function saveLastAddress(address: string): void {
  localStorage.setItem(APP_STORAGE_KEYS.lastAddress, address)
}

export function loadLoadPointCount(): number {
  const raw = localStorage.getItem(APP_STORAGE_KEYS.loadPointCount)
  const numeric = Number.parseInt(raw ?? '', 10)
  return Number.isFinite(numeric) ? clampLoadPointCount(numeric) : DEFAULT_LOAD_POINT_COUNT
}

export function saveLoadPointCount(value: number): void {
  localStorage.setItem(APP_STORAGE_KEYS.loadPointCount, String(clampLoadPointCount(value)))
}

export function loadRfcommChannel(): number {
  const raw = localStorage.getItem(APP_STORAGE_KEYS.rfcommChannel)
  const numeric = Number.parseInt(raw ?? '', 10)
  if (!Number.isFinite(numeric)) {
    return DEFAULT_RFCOMM_CHANNEL
  }
  return clamp(Math.round(numeric), 1, 30)
}

export function saveRfcommChannel(value: number): void {
  localStorage.setItem(APP_STORAGE_KEYS.rfcommChannel, String(clamp(Math.round(value), 1, 30)))
}

function sanitizeUuid(value: string): string {
  return value.trim().toLowerCase()
}

export function loadBleConfig(): BleConfig {
  const parsed = safeParse<Partial<BleConfig>>(localStorage.getItem(APP_STORAGE_KEYS.bleConfig))
  if (!parsed || typeof parsed !== 'object') {
    return { ...DEFAULT_BLE_CONFIG }
  }

  return {
    serviceUuid: sanitizeUuid(parsed.serviceUuid ?? DEFAULT_BLE_CONFIG.serviceUuid),
    txCharacteristicUuid: sanitizeUuid(parsed.txCharacteristicUuid ?? DEFAULT_BLE_CONFIG.txCharacteristicUuid),
    rxCharacteristicUuid: sanitizeUuid(parsed.rxCharacteristicUuid ?? DEFAULT_BLE_CONFIG.rxCharacteristicUuid),
    writeMode: parsed.writeMode === 'with-response' ? 'with-response' : 'without-response',
  }
}

export function saveBleConfig(config: BleConfig): void {
  const normalized = {
    serviceUuid: sanitizeUuid(config.serviceUuid),
    txCharacteristicUuid: sanitizeUuid(config.txCharacteristicUuid),
    rxCharacteristicUuid: sanitizeUuid(config.rxCharacteristicUuid),
    writeMode: config.writeMode,
  }
  localStorage.setItem(APP_STORAGE_KEYS.bleConfig, JSON.stringify(normalized))
}

export function createPointAtTime(timeValue: string): SchedulePoint {
  const [hourRaw, minuteRaw] = timeValue.split(':')
  return createSchedulePoint(Number.parseInt(hourRaw ?? '0', 10), Number.parseInt(minuteRaw ?? '0', 10))
}
