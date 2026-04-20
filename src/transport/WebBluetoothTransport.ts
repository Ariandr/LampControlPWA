import { FrameStreamParser } from '../lib/protocol'
import type { BleConfig, LampFrame, TransportAdapter, TransportStatus } from '../lib/types'

function normalizeUuid(value: string): string {
  return value.trim().toLowerCase()
}

export class WebBluetoothTransport implements TransportAdapter {
  private device: BluetoothDevice | null = null
  private server: BluetoothRemoteGATTServer | null = null
  private txCharacteristic: BluetoothRemoteGATTCharacteristic | null = null
  private rxCharacteristic: BluetoothRemoteGATTCharacteristic | null = null
  private parser = new FrameStreamParser()
  private writeMode: 'with-response' | 'without-response' = 'without-response'

  private frameSubscribers = new Set<(frame: LampFrame) => void>()
  private statusSubscribers = new Set<(status: TransportStatus) => void>()
  private onDisconnectedBound = this.onDisconnected.bind(this)
  private onCharacteristicChangedBound = this.onCharacteristicChanged.bind(this)

  async connect(config: BleConfig): Promise<void> {
    if (!navigator.bluetooth) {
      this.emitStatus({
        state: 'unsupported_ble',
        message: 'Web Bluetooth is not available in this browser.',
      })
      return
    }

    const serviceUuid = normalizeUuid(config.serviceUuid)
    const txUuid = normalizeUuid(config.txCharacteristicUuid)
    const rxUuid = normalizeUuid(config.rxCharacteristicUuid)
    this.writeMode = config.writeMode

    this.emitStatus({ state: 'requesting_device', message: 'Choose a Bluetooth device.' })

    try {
      const device = await navigator.bluetooth.requestDevice({
        acceptAllDevices: true,
        optionalServices: [serviceUuid],
      })

      this.device = device
      this.device.removeEventListener('gattserverdisconnected', this.onDisconnectedBound)
      this.device.addEventListener('gattserverdisconnected', this.onDisconnectedBound)

      this.emitStatus({
        state: 'connecting',
        message: `Connecting to ${device.name ?? 'Bluetooth device'}...`,
        deviceName: device.name ?? undefined,
        deviceId: device.id,
      })

      const gatt = await device.gatt?.connect()
      if (!gatt) {
        this.emitStatus({ state: 'error', message: 'Could not connect to GATT server.' })
        return
      }

      this.server = gatt

      let service: BluetoothRemoteGATTService
      try {
        service = await gatt.getPrimaryService(serviceUuid)
      } catch {
        this.emitStatus({
          state: 'unsupported_ble',
          message: `Required service ${serviceUuid} not found on device.`,
          deviceName: device.name ?? undefined,
          deviceId: device.id,
        })
        return
      }

      const tx = await service.getCharacteristic(txUuid)
      const rx = await service.getCharacteristic(rxUuid)

      this.txCharacteristic = tx
      this.rxCharacteristic = rx

      this.rxCharacteristic.removeEventListener(
        'characteristicvaluechanged',
        this.onCharacteristicChangedBound,
      )
      this.rxCharacteristic.addEventListener(
        'characteristicvaluechanged',
        this.onCharacteristicChangedBound,
      )
      await this.rxCharacteristic.startNotifications()

      this.emitStatus({
        state: 'connected',
        message: `Connected to ${device.name ?? 'Bluetooth device'}`,
        deviceName: device.name ?? undefined,
        deviceId: device.id,
      })
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      if (message.includes('User cancelled') || message.includes('User denied')) {
        this.emitStatus({ state: 'disconnected', message: 'Device selection was cancelled.' })
        return
      }

      this.emitStatus({
        state: 'error',
        message: `Bluetooth connection failed: ${message}`,
      })
    }
  }

  async disconnect(): Promise<void> {
    if (this.rxCharacteristic) {
      this.rxCharacteristic.removeEventListener(
        'characteristicvaluechanged',
        this.onCharacteristicChangedBound,
      )
    }

    if (this.device) {
      this.device.removeEventListener('gattserverdisconnected', this.onDisconnectedBound)
      if (this.device.gatt?.connected) {
        this.device.gatt.disconnect()
      }
    }

    this.server = null
    this.txCharacteristic = null
    this.rxCharacteristic = null
    this.parser.reset()

    this.emitStatus({
      state: 'disconnected',
      message: 'Disconnected.',
      deviceName: this.device?.name ?? undefined,
      deviceId: this.device?.id,
    })
  }

  async send(packet: Uint8Array): Promise<void> {
    if (!this.txCharacteristic) {
      throw new Error('Not connected.')
    }

    if (!this.server?.connected) {
      throw new Error('GATT server is disconnected.')
    }

    const payload = Uint8Array.from(packet)
    if (this.writeMode === 'without-response' && (this.txCharacteristic.properties.writeWithoutResponse ?? false)) {
      await this.txCharacteristic.writeValueWithoutResponse(payload)
      return
    }

    await this.txCharacteristic.writeValueWithResponse(payload)
  }

  isConnected(): boolean {
    return Boolean(this.server?.connected && this.txCharacteristic && this.rxCharacteristic)
  }

  getConnectedDeviceId(): string | null {
    return this.device?.id ?? null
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

  private onDisconnected(): void {
    this.server = null
    this.txCharacteristic = null
    this.rxCharacteristic = null
    this.parser.reset()

    this.emitStatus({
      state: 'disconnected',
      message: 'Device disconnected.',
      deviceName: this.device?.name ?? undefined,
      deviceId: this.device?.id,
    })
  }

  private onCharacteristicChanged(event: Event): void {
    const target = event.target as BluetoothRemoteGATTCharacteristic | null
    const view = target?.value
    if (!view) {
      return
    }

    const bytes = new Uint8Array(view.buffer.slice(view.byteOffset, view.byteOffset + view.byteLength))
    const frames = this.parser.push(bytes)
    frames.forEach((frame) => {
      this.frameSubscribers.forEach((subscriber) => {
        subscriber(frame)
      })
    })
  }

  private emitStatus(status: TransportStatus): void {
    this.statusSubscribers.forEach((subscriber) => {
      subscriber(status)
    })
  }
}
