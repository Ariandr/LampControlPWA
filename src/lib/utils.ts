export function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value))
}

export function hexByte(value: number): string {
  return value.toString(16).padStart(2, '0').toUpperCase()
}

export function toHexString(bytes: Uint8Array | number[]): string {
  return Array.from(bytes, (byte) => hexByte(byte & 0xff)).join(' ')
}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    window.setTimeout(resolve, ms)
  })
}

export function parseTimeValue(value: string): { hour: number; minute: number } {
  const [hourRaw, minuteRaw] = value.split(':')
  const hour = Number.parseInt(hourRaw ?? '0', 10)
  const minute = Number.parseInt(minuteRaw ?? '0', 10)
  return {
    hour: Number.isFinite(hour) ? hour : 0,
    minute: Number.isFinite(minute) ? minute : 0,
  }
}

export function formatTimeLabel(hour: number, minute: number): string {
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`
}
