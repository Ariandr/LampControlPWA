import { CHANNEL_COUNT, USED_CHANNEL_COUNT } from './constants'
import type { ChannelSetting, SchedulePoint } from './types'
import { clamp, formatTimeLabel } from './utils'

export function createEmptyChannel(): ChannelSetting {
  return { level: 0, night: false }
}

export function createDefaultChannels(): ChannelSetting[] {
  return Array.from({ length: CHANNEL_COUNT }, () => createEmptyChannel())
}

export function normalizeChannels(channels: ChannelSetting[] | undefined): ChannelSetting[] {
  const normalized = channels?.slice(0, CHANNEL_COUNT) ?? []
  while (normalized.length < CHANNEL_COUNT) {
    normalized.push(createEmptyChannel())
  }
  return normalized.map((channel) => ({
    level: clamp(Math.round(channel.level), 0, 100),
    night: Boolean(channel.night),
  }))
}

export function createSchedulePoint(hour: number, minute: number, channels?: ChannelSetting[]): SchedulePoint {
  return {
    id: crypto.randomUUID(),
    hour: clamp(Math.round(hour), 0, 23),
    minute: clamp(Math.round(minute), 0, 59),
    channels: normalizeChannels(channels),
  }
}

export function sortSchedule(points: SchedulePoint[]): SchedulePoint[] {
  return [...points].sort((left, right) => {
    if (left.hour !== right.hour) {
      return left.hour - right.hour
    }
    return left.minute - right.minute
  })
}

export function formatChannelDisplay(channel: ChannelSetting): string {
  if (channel.night) {
    return `${(channel.level / 10).toFixed(1)}%`
  }
  return `${channel.level}%`
}

export function formatPointLabel(point: SchedulePoint): string {
  return formatTimeLabel(point.hour, point.minute)
}

export function summarizePoint(point: SchedulePoint): string {
  return point.channels
    .slice(0, USED_CHANNEL_COUNT)
    .map((channel) => formatChannelDisplay(channel))
    .join(', ')
}
