import { describe, expect, it } from 'vitest'
import {
  FrameStreamParser,
  checksumForFirst19,
  decodeChannel,
  encodePointChannels,
  finalizeFrame,
  getProgramCommand,
  packetToFrame,
  previewPointCommand,
  startCommand,
} from './protocol'
import { createSchedulePoint } from './schedule'

describe('protocol', () => {
  it('builds fixed-length frames with checksum', () => {
    const packet = startCommand()
    expect(packet).toHaveLength(20)
    expect(packet[0]).toBe(1)
    expect(packet[19]).toBe(checksumForFirst19(packet))
  })

  it('encodes only first 6 channels for this controller profile', () => {
    const point = createSchedulePoint(6, 30, [
      { level: 10, night: false },
      { level: 20, night: false },
      { level: 30, night: true },
      { level: 40, night: false },
      { level: 50, night: false },
      { level: 60, night: false },
      { level: 70, night: false },
    ])

    const encoded = encodePointChannels(point, 6)
    expect(encoded).toHaveLength(12)
    expect(encoded[0]).toBe(10)
    expect(encoded[2]).toBe(158)
    expect(encoded[5]).toBe(60)
    expect(encoded.slice(6).every((value) => value === 0)).toBe(true)
  })

  it('decodes night-mode channel values', () => {
    expect(decodeChannel(155)).toEqual({ level: 27, night: true })
    expect(decodeChannel(80)).toEqual({ level: 80, night: false })
  })

  it('parses split notifications into 20-byte frames', () => {
    const parser = new FrameStreamParser()
    const first = getProgramCommand(1)
    const second = previewPointCommand([10, 20, 30, 0, 0, 0])

    const merged = new Uint8Array([...first, ...second])
    const early = parser.push(merged.slice(0, 23))
    expect(early).toHaveLength(1)

    const late = parser.push(merged.slice(23))
    expect(late).toHaveLength(1)
    expect(late[0].bytes[1]).toBe(32)
  })

  it('creates frame model with checksum validation', () => {
    const frame = packetToFrame(finalizeFrame([1, 10, 0, ...Array.from({ length: 16 }, () => 0)]))
    expect(frame.checksumValid).toBe(true)
    expect(frame.identifier).toBe(10)
  })
})
