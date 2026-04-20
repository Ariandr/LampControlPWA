import { CHANNEL_COUNT, FRAME_LENGTH, USED_CHANNEL_COUNT } from './constants'
import type {
  ControllerConfigFrame,
  ControllerProgramPointFrame,
  LampFrame,
  SchedulePoint,
} from './types'
import { clamp, toHexString } from './utils'

export function checksumForFirst19(bytes: ArrayLike<number>): number {
  let sum = 0
  for (let index = 0; index < 19; index += 1) {
    sum += bytes[index] ?? 0
  }
  return sum & 0xff
}

export function finalizeFrame(first19: number[]): Uint8Array {
  if (first19.length !== 19) {
    throw new Error(`Expected 19 bytes, got ${first19.length}`)
  }
  const output = new Uint8Array(FRAME_LENGTH)
  first19.forEach((value, index) => {
    output[index] = value & 0xff
  })
  output[19] = checksumForFirst19(output)
  return output
}

export function normalizeChannelBytes(channels: number[]): number[] {
  const normalized = channels.slice(0, CHANNEL_COUNT).map((value) => value & 0xff)
  while (normalized.length < CHANNEL_COUNT) {
    normalized.push(0)
  }
  return normalized
}

export function encodeChannel(levelPercent: number, nightMode: boolean): number {
  const level = clamp(Math.round(levelPercent), 0, 100)
  return nightMode ? level + 128 : level
}

export function decodeChannel(rawValue: number): { level: number; night: boolean } {
  if (rawValue > 127) {
    return { level: clamp(rawValue - 128, 0, 100), night: true }
  }
  return { level: clamp(rawValue, 0, 100), night: false }
}

export function computeGeneral(channels: number[], controllerChannels = USED_CHANNEL_COUNT): number {
  const divisor = Math.max(1, controllerChannels)
  let sum = 0
  channels.forEach((raw) => {
    if (raw > 127) {
      sum += Math.floor((raw - 128) / 10)
    } else {
      sum += raw
    }
  })

  if (sum <= 0) {
    return 0
  }

  return clamp(Math.floor(sum / divisor), 0, 255)
}

export function countNonZero(values: number[]): number {
  return values.reduce((count, value) => count + (value > 0 ? 1 : 0), 0)
}

export function startCommand(): Uint8Array {
  return finalizeFrame([1, ...Array.from({ length: 18 }, () => 0)])
}

export function checkTimeCommand(date = new Date()): Uint8Array {
  const hour = date.getHours()
  const minute = date.getMinutes()
  const second = date.getSeconds()
  return finalizeFrame([1, 25, 3, hour, minute, second, ...Array.from({ length: 13 }, () => 0)])
}

export function getProgramCommand(index: number): Uint8Array {
  return finalizeFrame([1, index & 0xff, ...Array.from({ length: 17 }, () => 0)])
}

export function previewTimeCommand(hour: number, minute: number): Uint8Array {
  return finalizeFrame([
    1,
    31,
    2,
    clamp(Math.round(hour), 0, 23),
    clamp(Math.round(minute), 0, 59),
    ...Array.from({ length: 14 }, () => 0),
  ])
}

export function previewPointCommand(channels: number[]): Uint8Array {
  const normalized = normalizeChannelBytes(channels)
  const countData = countNonZero(normalized)
  return finalizeFrame([1, 32, countData, ...normalized, 0, 0, 0, 0])
}

export function sendProgramPointCommand(params: {
  pointIndex: number
  totalPoints: number
  hour: number
  minute: number
  channels: number[]
  general: number
}): Uint8Array {
  const normalized = normalizeChannelBytes(params.channels)
  const totalPoints = clamp(Math.round(params.totalPoints), 1, 255)
  const hour = clamp(Math.round(params.hour), 0, 23)
  const minute = clamp(Math.round(params.minute), 0, 59)
  const general = clamp(Math.round(params.general), 0, 255)

  const fields = [totalPoints, hour, minute, ...normalized, general]
  const countData = countNonZero(fields)

  return finalizeFrame([1, clamp(Math.round(params.pointIndex), 1, 255), countData, ...fields])
}

export function encodePointChannels(point: SchedulePoint, usedChannelCount = USED_CHANNEL_COUNT): number[] {
  const usedCount = clamp(usedChannelCount, 0, CHANNEL_COUNT)
  const encoded = point.channels.map((channel) => encodeChannel(channel.level, channel.night))

  if (usedCount >= CHANNEL_COUNT) {
    return normalizeChannelBytes(encoded)
  }

  return [
    ...encoded.slice(0, usedCount),
    ...Array.from({ length: CHANNEL_COUNT - usedCount }, () => 0),
  ]
}

export function packetToFrame(packet: Uint8Array): LampFrame {
  const bytes = packet.slice(0, FRAME_LENGTH)
  const expectedChecksum = checksumForFirst19(bytes)
  const checksum = bytes[19] ?? 0
  const marker = bytes[0] ?? 0
  const identifier = bytes[1] ?? 0
  const countData = bytes[2] ?? 0
  const checksumValid = checksum === expectedChecksum
  const direction = marker === 0x81 ? 'RX' : 'TX?'

  return {
    bytes,
    marker,
    identifier,
    countData,
    payload: bytes.slice(3, 19),
    checksum,
    expectedChecksum,
    checksumValid,
    hexString: toHexString(bytes),
    summary: `${direction} id=${identifier} count=${countData} checksum=${checksum} valid=${checksumValid}`,
  }
}

export class FrameStreamParser {
  private pending = new Uint8Array(0)

  push(newData: Uint8Array): LampFrame[] {
    const merged = new Uint8Array(this.pending.length + newData.length)
    merged.set(this.pending)
    merged.set(newData, this.pending.length)

    const frames: LampFrame[] = []
    let cursor = 0

    while (cursor + FRAME_LENGTH <= merged.length) {
      const chunk = merged.slice(cursor, cursor + FRAME_LENGTH)
      frames.push(packetToFrame(chunk))
      cursor += FRAME_LENGTH
    }

    this.pending = merged.slice(cursor)
    return frames
  }

  reset(): void {
    this.pending = new Uint8Array(0)
  }
}

export function decodeControllerConfig(frame: LampFrame): ControllerConfigFrame | null {
  if (frame.marker !== 0x81 || frame.identifier !== 0 || !frame.checksumValid) {
    return null
  }

  const channels = frame.bytes[3] ?? 0
  const points = frame.bytes[7] ?? 0
  if (channels <= 0) {
    return null
  }

  return { channels, points }
}

export function decodeControllerProgramPoint(frame: LampFrame): ControllerProgramPointFrame | null {
  if (frame.marker !== 0x81 || frame.identifier < 1 || frame.identifier > 24 || !frame.checksumValid) {
    return null
  }

  const totalPoints = frame.bytes[3] ?? 0
  const hour = frame.bytes[4] ?? 0
  const minute = frame.bytes[5] ?? 0

  if (hour > 23 || minute > 59) {
    return null
  }

  const channels = Array.from(frame.bytes.slice(6, 18))
  const general = frame.bytes[18] ?? 0

  return {
    pointIndex: frame.identifier,
    totalPoints,
    hour,
    minute,
    channels,
    general,
  }
}
