export type ConnectionState =
  | 'idle'
  | 'requesting_device'
  | 'connecting'
  | 'connected'
  | 'disconnected'
  | 'unsupported_ble'
  | 'error'

export interface TransportStatus {
  state: ConnectionState
  message: string
  deviceName?: string
  deviceId?: string
}

export interface LampFrame {
  bytes: Uint8Array
  marker: number
  identifier: number
  countData: number
  payload: Uint8Array
  checksum: number
  expectedChecksum: number
  checksumValid: boolean
  hexString: string
  summary: string
}

export interface ChannelSetting {
  level: number
  night: boolean
}

export interface SchedulePoint {
  id: string
  hour: number
  minute: number
  channels: ChannelSetting[]
}

export type BleWriteMode = 'with-response' | 'without-response'

export interface BleConfig {
  serviceUuid: string
  txCharacteristicUuid: string
  rxCharacteristicUuid: string
  writeMode: BleWriteMode
}

export interface ControllerConfigFrame {
  channels: number
  points: number
}

export interface ControllerProgramPointFrame {
  pointIndex: number
  totalPoints: number
  hour: number
  minute: number
  channels: number[]
  general: number
}

export interface TransportAdapter {
  connect(config: BleConfig): Promise<void>
  disconnect(): Promise<void>
  send(packet: Uint8Array, label?: string): Promise<void>
  isConnected(): boolean
  getConnectedDeviceId(): string | null
  onFrame(callback: (frame: LampFrame) => void): () => void
  onStatus(callback: (status: TransportStatus) => void): () => void
}
