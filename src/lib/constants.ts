import type { BleConfig } from './types'

export const APP_STORAGE_KEYS = {
  schedule: 'lampcontrol.schedule.v1',
  lastAddress: 'lampcontrol.lastAddress',
  loadPointCount: 'lampcontrol.loadPointCount',
  bleConfig: 'lampcontrol.bleConfig.v1',
  rfcommChannel: 'lampcontrol.rfcommChannel',
} as const

export const CHANNEL_COUNT = 12
export const USED_CHANNEL_COUNT = 6
export const MAX_SCHEDULE_POINTS = 24

export const CHANNEL_TITLES = [
  'Back White LED',
  'Orange LED',
  'Red LED',
  'Blue LED',
  'Cyan LED',
  'Front White LED',
] as const

export const CHANNEL_COLORS = [
  '#d8e7ff',
  '#f59e0b',
  '#ef4444',
  '#2563eb',
  '#06b6d4',
  '#f8fafc',
] as const

export const DEFAULT_BLE_CONFIG: BleConfig = {
  serviceUuid: '0000ffe0-0000-1000-8000-00805f9b34fb',
  txCharacteristicUuid: '0000ffe1-0000-1000-8000-00805f9b34fb',
  rxCharacteristicUuid: '0000ffe1-0000-1000-8000-00805f9b34fb',
  writeMode: 'without-response',
}

export const DEFAULT_LOAD_POINT_COUNT = 12
export const DEFAULT_RFCOMM_CHANNEL = 1

export const FRAME_LENGTH = 20
