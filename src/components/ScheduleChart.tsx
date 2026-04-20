import { Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis, CartesianGrid, Legend } from 'recharts'
import { CHANNEL_COLORS, CHANNEL_TITLES, USED_CHANNEL_COUNT } from '../lib/constants'
import type { SchedulePoint } from '../lib/types'
import { sortSchedule } from '../lib/schedule'
import { formatTimeLabel } from '../lib/utils'

interface ScheduleChartProps {
  schedule: SchedulePoint[]
}

interface ChartRow {
  hourValue: number
  label: string
  ch1: number
  ch2: number
  ch3: number
  ch4: number
  ch5: number
  ch6: number
  n1: boolean
  n2: boolean
  n3: boolean
  n4: boolean
  n5: boolean
  n6: boolean
}

function toChartRows(schedule: SchedulePoint[]): ChartRow[] {
  const sorted = sortSchedule(schedule)
  return sorted.map((point) => ({
    hourValue: point.hour + point.minute / 60,
    label: formatTimeLabel(point.hour, point.minute),
    ch1: point.channels[0]?.level ?? 0,
    ch2: point.channels[1]?.level ?? 0,
    ch3: point.channels[2]?.level ?? 0,
    ch4: point.channels[3]?.level ?? 0,
    ch5: point.channels[4]?.level ?? 0,
    ch6: point.channels[5]?.level ?? 0,
    n1: point.channels[0]?.night ?? false,
    n2: point.channels[1]?.night ?? false,
    n3: point.channels[2]?.night ?? false,
    n4: point.channels[3]?.night ?? false,
    n5: point.channels[4]?.night ?? false,
    n6: point.channels[5]?.night ?? false,
  }))
}

const channelKeys: Array<{
  dataKey: keyof ChartRow
  nightKey: keyof ChartRow
  label: string
  color: string
}> = Array.from({ length: USED_CHANNEL_COUNT }, (_, index) => ({
  dataKey: `ch${index + 1}` as keyof ChartRow,
  nightKey: `n${index + 1}` as keyof ChartRow,
  label: `CH${index + 1} ${CHANNEL_TITLES[index]}`,
  color: CHANNEL_COLORS[index],
}))

function dotFactory(nightKey: keyof ChartRow) {
  return function DotRenderer(props: {
    cx?: number
    cy?: number
    payload?: ChartRow
    stroke?: string
  }) {
    const { cx, cy, payload, stroke } = props
    if (cx === undefined || cy === undefined || !payload) {
      return null
    }

    const isNight = Boolean(payload[nightKey])
    return (
      <circle
        cx={cx}
        cy={cy}
        r={isNight ? 5.5 : 3}
        fill={stroke ?? '#0f172a'}
        stroke="#0b1220"
        strokeWidth={isNight ? 2 : 1}
      />
    )
  }
}

function xTickFormatter(value: number): string {
  const clamped = Math.max(0, Math.min(24, value))
  const hour = Math.floor(clamped)
  return `${String(hour).padStart(2, '0')}:00`
}

export function ScheduleChart({ schedule }: ScheduleChartProps) {
  const rows = toChartRows(schedule)

  if (rows.length === 0) {
    return <p className="chart-empty">No schedule points yet. Add points in the Schedule tab.</p>
  }

  return (
    <div className="chart-wrap" aria-label="Schedule graph">
      <ResponsiveContainer width="100%" height={420}>
        <LineChart data={rows} margin={{ top: 16, right: 24, left: 0, bottom: 20 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#2a3446" opacity={0.55} />
          <XAxis
            dataKey="hourValue"
            type="number"
            domain={[0, 24]}
            ticks={[0, 2, 4, 6, 8, 10, 12, 14, 16, 18, 20, 22, 24]}
            tickFormatter={xTickFormatter}
            stroke="#b6c3d3"
          />
          <YAxis domain={[0, 100]} tickCount={11} stroke="#b6c3d3" />
          <Tooltip
            formatter={(value, name) => [`${String(value ?? 0)}%`, String(name ?? '')]}
            labelFormatter={(_, payload) => {
              const row = payload?.[0]?.payload as ChartRow | undefined
              return row ? `Time ${row.label}` : 'Time'
            }}
          />
          <Legend verticalAlign="bottom" height={48} />

          {channelKeys.map((channel) => (
            <Line
              key={channel.label}
              type="monotone"
              dataKey={channel.dataKey}
              name={channel.label}
              stroke={channel.color}
              strokeWidth={2.5}
              isAnimationActive={false}
              dot={dotFactory(channel.nightKey)}
            />
          ))}
        </LineChart>
      </ResponsiveContainer>
    </div>
  )
}
