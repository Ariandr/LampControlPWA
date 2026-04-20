import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ScheduleChart } from './components/ScheduleChart'
import {
  CHANNEL_COUNT,
  CHANNEL_TITLES,
  DEFAULT_BLE_CONFIG,
  DEFAULT_LOAD_POINT_COUNT,
  MAX_SCHEDULE_POINTS,
  USED_CHANNEL_COUNT,
} from './lib/constants'
import {
  checkTimeCommand,
  computeGeneral,
  decodeChannel,
  decodeControllerConfig,
  decodeControllerProgramPoint,
  encodePointChannels,
  getProgramCommand,
  previewPointCommand,
  sendProgramPointCommand,
  startCommand,
} from './lib/protocol'
import {
  createDefaultChannels,
  createSchedulePoint,
  formatPointLabel,
  sortSchedule,
  summarizePoint,
} from './lib/schedule'
import {
  createPointAtTime,
  loadBleConfig,
  loadLastAddress,
  loadLoadPointCount,
  loadRfcommChannel,
  loadScheduleFromStorage,
  saveBleConfig,
  saveLastAddress,
  saveLoadPointCount,
  saveRfcommChannel,
  saveScheduleToStorage,
} from './lib/storage'
import type {
  BleConfig,
  ControllerProgramPointFrame,
  LampFrame,
  SchedulePoint,
  TransportAdapter,
  TransportStatus,
} from './lib/types'
import { formatTimeLabel, sleep, toHexString } from './lib/utils'
import { WebBluetoothTransport } from './transport/WebBluetoothTransport'
import './App.css'

type DesktopView = 'editor' | 'graph' | 'logs'
type MobileView = 'connect' | 'schedule' | 'graph' | 'logs'

interface LampControlAppProps {
  transport?: TransportAdapter
  commandDelayMs?: number
}

function useIsMobile(maxWidth = 960): boolean {
  const [isMobile, setIsMobile] = useState(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return false
    }
    return window.matchMedia(`(max-width: ${maxWidth}px)`).matches
  })

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return
    }

    const mediaQuery = window.matchMedia(`(max-width: ${maxWidth}px)`)
    const listener = (event: MediaQueryListEvent): void => {
      setIsMobile(event.matches)
    }

    mediaQuery.addEventListener('change', listener)
    return () => {
      mediaQuery.removeEventListener('change', listener)
    }
  }, [maxWidth])

  return isMobile
}

function makeRemotePoint(remote: ControllerProgramPointFrame): SchedulePoint {
  const channels = createDefaultChannels()
  for (let index = 0; index < CHANNEL_COUNT; index += 1) {
    const decoded = decodeChannel(remote.channels[index] ?? 0)
    channels[index].level = decoded.level
    channels[index].night = decoded.night
  }

  return {
    id: crypto.randomUUID(),
    hour: remote.hour,
    minute: remote.minute,
    channels,
  }
}

function channelLabel(index: number): string {
  return `CH${index + 1} ${CHANNEL_TITLES[index]}`
}

function defaultNewPointTime(): string {
  const now = new Date()
  return formatTimeLabel(now.getHours(), now.getMinutes())
}

export default function LampControlApp({
  transport,
  commandDelayMs = 360,
}: LampControlAppProps) {
  const transportRef = useRef<TransportAdapter>(transport ?? new WebBluetoothTransport())
  const isMobile = useIsMobile()

  const [schedule, setSchedule] = useState<SchedulePoint[]>(() => loadScheduleFromStorage())
  const [selectedPointId, setSelectedPointId] = useState<string | null>(() => {
    const initial = loadScheduleFromStorage()
    return initial[0]?.id ?? null
  })
  const [newPointTime, setNewPointTime] = useState<string>(defaultNewPointTime)

  const [frames, setFrames] = useState<LampFrame[]>([])
  const [logs, setLogs] = useState<string[]>([])
  const [status, setStatus] = useState<TransportStatus>({ state: 'idle', message: 'Idle' })

  const [bleConfig, setBleConfig] = useState<BleConfig>(() => loadBleConfig())
  const [lastAddress, setLastAddress] = useState<string>(() => loadLastAddress())
  const [loadPointCount, setLoadPointCount] = useState<number>(() => loadLoadPointCount())
  const [rfcommChannel, setRfcommChannel] = useState<number>(() => loadRfcommChannel())

  const [desktopView, setDesktopView] = useState<DesktopView>('editor')
  const [mobileView, setMobileView] = useState<MobileView>('schedule')
  const [isLoadingFromController, setIsLoadingFromController] = useState(false)

  const loadedPointsRef = useRef<Map<number, SchedulePoint>>(new Map())
  const isLoadingRef = useRef(false)

  const appendLog = useCallback((line: string) => {
    const ts = new Date().toISOString()
    setLogs((current) => {
      const next = [...current, `[${ts}] ${line}`]
      return next.slice(-260)
    })
  }, [])

  const selectedPointIndex = useMemo(() => {
    if (!selectedPointId) {
      return -1
    }
    return schedule.findIndex((point) => point.id === selectedPointId)
  }, [schedule, selectedPointId])

  const selectedPoint = selectedPointIndex >= 0 ? schedule[selectedPointIndex] : null

  const isConnected = status.state === 'connected'
  const isUnsupported = status.state === 'unsupported_ble'

  const saveScheduleSelectionSafe = useCallback(
    (nextSchedule: SchedulePoint[], preferredId?: string | null) => {
      const sorted = sortSchedule(nextSchedule)
      setSchedule(sorted)

      if (sorted.length === 0) {
        setSelectedPointId(null)
        return
      }

      if (preferredId && sorted.some((point) => point.id === preferredId)) {
        setSelectedPointId(preferredId)
        return
      }

      if (selectedPointId && sorted.some((point) => point.id === selectedPointId)) {
        setSelectedPointId(selectedPointId)
        return
      }

      setSelectedPointId(sorted[0].id)
    },
    [selectedPointId],
  )

  const handleRemotePoint = useCallback(
    (remote: ControllerProgramPointFrame) => {
      const remotePoint = makeRemotePoint(remote)

      if (isLoadingRef.current) {
        const map = loadedPointsRef.current
        const existing = map.get(remote.pointIndex)
        if (existing) {
          remotePoint.id = existing.id
        }
        map.set(remote.pointIndex, remotePoint)

        const merged = Array.from(map.entries())
          .sort((left, right) => left[0] - right[0])
          .map((entry) => entry[1])

        saveScheduleSelectionSafe(merged)
        return
      }

      setSchedule((current) => {
        const sortedCurrent = sortSchedule(current)
        const existingIndex = sortedCurrent.findIndex(
          (point) => point.hour === remotePoint.hour && point.minute === remotePoint.minute,
        )

        if (existingIndex >= 0) {
          remotePoint.id = sortedCurrent[existingIndex].id
          const next = [...sortedCurrent]
          next[existingIndex] = remotePoint
          const sortedNext = sortSchedule(next)
          setSelectedPointId(remotePoint.id)
          return sortedNext
        }

        const next = sortSchedule([...sortedCurrent, remotePoint])
        setSelectedPointId(remotePoint.id)
        return next
      })

      if (remote.totalPoints > 0) {
        setLoadPointCount(Math.min(MAX_SCHEDULE_POINTS, Math.max(1, remote.totalPoints)))
      }
    },
    [saveScheduleSelectionSafe],
  )

  useEffect(() => {
    const activeTransport = transportRef.current

    const stopFrame = activeTransport.onFrame((frame) => {
      setFrames((current) => [...current, frame].slice(-120))
      appendLog(`RX ${frame.summary} ${frame.hexString}`)

      const config = decodeControllerConfig(frame)
      if (config) {
        if (config.points > 0) {
          setLoadPointCount(Math.min(MAX_SCHEDULE_POINTS, Math.max(1, config.points)))
        }
        return
      }

      const remotePoint = decodeControllerProgramPoint(frame)
      if (remotePoint) {
        handleRemotePoint(remotePoint)
      }
    })

    const stopStatus = activeTransport.onStatus((nextStatus) => {
      setStatus(nextStatus)
      appendLog(`STATUS ${nextStatus.state}: ${nextStatus.message}`)
      if (nextStatus.deviceId) {
        setLastAddress(nextStatus.deviceId)
      }
    })

    return () => {
      stopFrame()
      stopStatus()
      void activeTransport.disconnect()
    }
  }, [appendLog, handleRemotePoint])

  useEffect(() => {
    saveScheduleToStorage(schedule)
  }, [schedule])

  useEffect(() => {
    saveBleConfig(bleConfig)
  }, [bleConfig])

  useEffect(() => {
    saveLastAddress(lastAddress)
  }, [lastAddress])

  useEffect(() => {
    saveLoadPointCount(loadPointCount)
  }, [loadPointCount])

  useEffect(() => {
    saveRfcommChannel(rfcommChannel)
  }, [rfcommChannel])

  const sendPacket = useCallback(
    async (label: string, packet: Uint8Array) => {
      try {
        appendLog(`TX ${label}: ${toHexString(packet)}`)
        await transportRef.current.send(packet, label)
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        appendLog(`TX ${label} failed: ${message}`)
      }
    },
    [appendLog],
  )

  const addPoint = useCallback(() => {
    if (schedule.length >= MAX_SCHEDULE_POINTS) {
      return
    }
    const point = createPointAtTime(newPointTime)
    saveScheduleSelectionSafe([...schedule, point], point.id)
  }, [newPointTime, saveScheduleSelectionSafe, schedule])

  const deleteSelectedPoint = useCallback(() => {
    if (!selectedPoint) {
      return
    }

    const filtered = schedule.filter((point) => point.id !== selectedPoint.id)
    saveScheduleSelectionSafe(filtered)
  }, [saveScheduleSelectionSafe, schedule, selectedPoint])

  const moveSelection = useCallback(
    (step: number) => {
      if (selectedPointIndex < 0 || schedule.length < 2) {
        return
      }
      const nextIndex = (selectedPointIndex + step + schedule.length) % schedule.length
      setSelectedPointId(schedule[nextIndex].id)
    },
    [schedule, selectedPointIndex],
  )

  const updateSelectedPointTime = useCallback(
    (value: string) => {
      if (!selectedPoint) {
        return
      }
      const [hourRaw, minuteRaw] = value.split(':')
      const hour = Number.parseInt(hourRaw ?? '0', 10)
      const minute = Number.parseInt(minuteRaw ?? '0', 10)

      const next = schedule.map((point) =>
        point.id === selectedPoint.id
          ? {
              ...point,
              hour: Number.isFinite(hour) ? Math.max(0, Math.min(23, hour)) : 0,
              minute: Number.isFinite(minute) ? Math.max(0, Math.min(59, minute)) : 0,
            }
          : point,
      )

      saveScheduleSelectionSafe(next, selectedPoint.id)
    },
    [saveScheduleSelectionSafe, schedule, selectedPoint],
  )

  const updateSelectedChannel = useCallback(
    (channelIndex: number, patch: Partial<{ level: number; night: boolean }>) => {
      if (!selectedPoint) {
        return
      }

      const next = schedule.map((point) => {
        if (point.id !== selectedPoint.id) {
          return point
        }

        const channels = point.channels.map((channel, index) => {
          if (index !== channelIndex) {
            return channel
          }

          return {
            level:
              patch.level !== undefined
                ? Math.max(0, Math.min(100, Math.round(patch.level)))
                : channel.level,
            night: patch.night !== undefined ? patch.night : channel.night,
          }
        })

        return { ...point, channels }
      })

      setSchedule(sortSchedule(next))
    },
    [schedule, selectedPoint],
  )

  const previewSelectedPoint = useCallback(async () => {
    if (!selectedPoint) {
      return
    }

    const channels = encodePointChannels(selectedPoint, USED_CHANNEL_COUNT)
    await sendPacket('PREVIEW_POINT', previewPointCommand(channels))
  }, [selectedPoint, sendPacket])

  const syncTimeNow = useCallback(async () => {
    await sendPacket('CHECK_TIME', checkTimeCommand())
  }, [sendPacket])

  const saveScheduleToController = useCallback(async () => {
    const sorted = sortSchedule(schedule)
    if (sorted.length === 0) {
      return
    }

    for (let index = 0; index < sorted.length; index += 1) {
      const point = sorted[index]
      const channels = encodePointChannels(point, USED_CHANNEL_COUNT)
      const general = computeGeneral(channels, USED_CHANNEL_COUNT)
      const packet = sendProgramPointCommand({
        pointIndex: index + 1,
        totalPoints: sorted.length,
        hour: point.hour,
        minute: point.minute,
        channels,
        general,
      })
      await sendPacket(`SEND_PROGRAM_POINT_${index + 1}`, packet)
      if (commandDelayMs > 0) {
        await sleep(commandDelayMs)
      }
    }

    await sendPacket('START', startCommand())
  }, [commandDelayMs, schedule, sendPacket])

  const loadScheduleFromController = useCallback(async () => {
    const count = Math.max(1, Math.min(MAX_SCHEDULE_POINTS, loadPointCount || DEFAULT_LOAD_POINT_COUNT))

    loadedPointsRef.current = new Map()
    isLoadingRef.current = true
    setIsLoadingFromController(true)

    for (let index = 1; index <= count; index += 1) {
      await sendPacket(`GET_PROGRAM_${index}`, getProgramCommand(index))
      if (commandDelayMs > 0) {
        await sleep(commandDelayMs)
      }
    }

    if (commandDelayMs > 0) {
      await sleep(Math.floor(commandDelayMs * 1.5))
    }

    isLoadingRef.current = false
    setIsLoadingFromController(false)
  }, [commandDelayMs, loadPointCount, sendPacket])

  const exportScheduleJson = useCallback(() => {
    const payload = JSON.stringify(sortSchedule(schedule), null, 2)
    const blob = new Blob([payload], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = 'lampcontrol-schedule.json'
    anchor.click()
    URL.revokeObjectURL(url)
  }, [schedule])

  const importScheduleJson = useCallback(
    async (file: File) => {
      try {
        const text = await file.text()
        const parsed = JSON.parse(text) as SchedulePoint[]

        if (!Array.isArray(parsed)) {
          throw new Error('File does not contain an array of schedule points.')
        }

        const normalized = parsed.slice(0, MAX_SCHEDULE_POINTS).map((raw) =>
          createSchedulePoint(raw.hour, raw.minute, raw.channels),
        )

        saveScheduleSelectionSafe(normalized, normalized[0]?.id ?? null)
        appendLog(`Imported ${normalized.length} schedule point(s) from JSON.`)
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        appendLog(`Import failed: ${message}`)
      }
    },
    [appendLog, saveScheduleSelectionSafe],
  )

  const connectDevice = useCallback(async () => {
    await transportRef.current.connect(bleConfig)
  }, [bleConfig])

  const disconnectDevice = useCallback(async () => {
    await transportRef.current.disconnect()
  }, [])

  const mainSection = (
    <>
      <section className="panel">
        <div className="panel-head">
          <h2>Schedule</h2>
          <p>{schedule.length}/24 points</p>
        </div>

        <div className="toolbar">
          <label>
            New point time
            <input
              type="time"
              value={newPointTime}
              onChange={(event) => {
                setNewPointTime(event.target.value)
              }}
            />
          </label>

          <button type="button" onClick={addPoint} disabled={schedule.length >= MAX_SCHEDULE_POINTS}>
            Add Point
          </button>
          <button type="button" onClick={deleteSelectedPoint} disabled={!selectedPoint}>
            Delete Selected
          </button>
          <button type="button" onClick={() => moveSelection(-1)} disabled={schedule.length < 2}>
            Prev
          </button>
          <button type="button" onClick={() => moveSelection(1)} disabled={schedule.length < 2}>
            Next
          </button>
        </div>

        <div className="schedule-layout">
          <div className="point-list" role="listbox" aria-label="Schedule points">
            {schedule.length === 0 ? (
              <p className="muted">No points yet.</p>
            ) : (
              schedule.map((point, index) => (
                <button
                  type="button"
                  key={point.id}
                  className={`point-item ${point.id === selectedPointId ? 'selected' : ''}`}
                  onClick={() => {
                    setSelectedPointId(point.id)
                  }}
                >
                  <span>{`#${String(index + 1).padStart(2, '0')}`}</span>
                  <span>{formatPointLabel(point)}</span>
                  <span>{summarizePoint(point)}</span>
                </button>
              ))
            )}
          </div>

          <div className="editor">
            {selectedPoint ? (
              <>
                <div className="editor-header">
                  <h3>Selected Point</h3>
                  <label>
                    Time
                    <input
                      type="time"
                      value={formatTimeLabel(selectedPoint.hour, selectedPoint.minute)}
                      onChange={(event) => {
                        updateSelectedPointTime(event.target.value)
                      }}
                    />
                  </label>
                </div>

                <div className="channels-grid">
                  {Array.from({ length: USED_CHANNEL_COUNT }, (_, channelIndex) => {
                    const channel = selectedPoint.channels[channelIndex]
                    return (
                      <div className="channel-row" key={channelLabel(channelIndex)}>
                        <div>
                          <strong>{`CH${channelIndex + 1}`}</strong>
                          <p>{CHANNEL_TITLES[channelIndex]}</p>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={100}
                          step={1}
                          value={channel.level}
                          onChange={(event) => {
                            updateSelectedChannel(channelIndex, {
                              level: Number.parseInt(event.target.value, 10),
                            })
                          }}
                        />
                        <output>{channel.night ? `${(channel.level / 10).toFixed(1)}%` : `${channel.level}%`}</output>
                        <label className="night-toggle">
                          <input
                            type="checkbox"
                            checked={channel.night}
                            onChange={(event) => {
                              updateSelectedChannel(channelIndex, { night: event.target.checked })
                            }}
                          />
                          Night
                        </label>
                      </div>
                    )
                  })}
                </div>

                <p className="muted">CH7-CH12 are unused for this controller and are always sent as 0.</p>
              </>
            ) : (
              <p className="muted">Add or select a point to edit channel settings.</p>
            )}
          </div>
        </div>
      </section>

      <section className="panel">
        <div className="panel-head">
          <h2>Controller Actions</h2>
          <p>{isConnected ? 'Connected' : 'Offline'}</p>
        </div>

        <div className="toolbar">
          <button type="button" onClick={syncTimeNow} disabled={!isConnected}>
            Sync Time Now
          </button>
          <button type="button" onClick={previewSelectedPoint} disabled={!isConnected || !selectedPoint}>
            Preview Selected Point
          </button>
          <button type="button" onClick={loadScheduleFromController} disabled={!isConnected || isLoadingFromController}>
            {isLoadingFromController ? 'Loading…' : 'Load from Controller'}
          </button>
          <button type="button" onClick={saveScheduleToController} disabled={!isConnected || schedule.length === 0}>
            Save Schedule to Controller
          </button>
        </div>

        <div className="toolbar">
          <label>
            Load points
            <input
              type="number"
              min={1}
              max={MAX_SCHEDULE_POINTS}
              value={loadPointCount}
              onChange={(event) => {
                const value = Number.parseInt(event.target.value, 10)
                setLoadPointCount(Number.isFinite(value) ? Math.max(1, Math.min(MAX_SCHEDULE_POINTS, value)) : 1)
              }}
            />
          </label>

          <label>
            RFCOMM channel (stored for parity)
            <input
              type="number"
              min={1}
              max={30}
              value={rfcommChannel}
              onChange={(event) => {
                const value = Number.parseInt(event.target.value, 10)
                setRfcommChannel(Number.isFinite(value) ? Math.max(1, Math.min(30, value)) : 1)
              }}
            />
          </label>

          <button type="button" onClick={exportScheduleJson}>
            Export JSON
          </button>
          <label className="import-file">
            Import JSON
            <input
              type="file"
              accept="application/json"
              onChange={(event) => {
                const file = event.target.files?.[0]
                if (file) {
                  void importScheduleJson(file)
                }
                event.target.value = ''
              }}
            />
          </label>
        </div>
      </section>
    </>
  )

  const graphSection = (
    <section className="panel">
      <div className="panel-head">
        <h2>Schedule Graph</h2>
        <p>Intensity vs Time (00:00-24:00)</p>
      </div>
      <p className="muted">Larger markers indicate Night mode points.</p>
      <ScheduleChart schedule={schedule} />
    </section>
  )

  const logsSection = (
    <section className="panel">
      <div className="panel-head">
        <h2>Logs & Frames</h2>
        <p>{logs.length} log lines</p>
      </div>
      <div className="logs-grid">
        <div>
          <h3>Recent Logs</h3>
          <div className="console">
            {logs.length === 0 ? <p className="muted">No logs yet.</p> : logs.slice(-160).map((line) => <p key={line}>{line}</p>)}
          </div>
        </div>
        <div>
          <h3>Received Frames</h3>
          <div className="console">
            {frames.length === 0 ? (
              <p className="muted">No RX frames yet.</p>
            ) : (
              frames.slice(-40).map((frame) => <p key={`${frame.hexString}-${frame.summary}`}>{`${frame.summary} ${frame.hexString}`}</p>)
            )}
          </div>
        </div>
      </div>
    </section>
  )

  const connectSections = (
    <>
      <section className="panel">
        <div className="panel-head">
          <h2>Connection</h2>
          <p>Chrome/Edge + HTTPS or localhost</p>
        </div>
        <div className="toolbar vertical">
          <button type="button" onClick={() => void connectDevice()}>
            Connect Device
          </button>
          <button type="button" onClick={() => void disconnectDevice()} disabled={!isConnected}>
            Disconnect
          </button>
        </div>

        <div className="status-list">
          <p>
            <strong>Connected:</strong> {isConnected ? 'Yes' : 'No'}
          </p>
          <p>
            <strong>Device ID:</strong> {lastAddress || '—'}
          </p>
        </div>
      </section>

      <section className="panel">
        <div className="panel-head">
          <h2>BLE Settings</h2>
          <p>Persisted in localStorage</p>
        </div>
        <div className="form-grid">
          <label>
            Service UUID
            <input
              type="text"
              value={bleConfig.serviceUuid}
              onChange={(event) => {
                setBleConfig((current) => ({ ...current, serviceUuid: event.target.value.trim() }))
              }}
            />
          </label>
          <label>
            TX Characteristic UUID
            <input
              type="text"
              value={bleConfig.txCharacteristicUuid}
              onChange={(event) => {
                setBleConfig((current) => ({ ...current, txCharacteristicUuid: event.target.value.trim() }))
              }}
            />
          </label>
          <label>
            RX Characteristic UUID
            <input
              type="text"
              value={bleConfig.rxCharacteristicUuid}
              onChange={(event) => {
                setBleConfig((current) => ({ ...current, rxCharacteristicUuid: event.target.value.trim() }))
              }}
            />
          </label>
          <label>
            Write mode
            <select
              value={bleConfig.writeMode}
              onChange={(event) => {
                const nextValue = event.target.value === 'with-response' ? 'with-response' : 'without-response'
                setBleConfig((current) => ({ ...current, writeMode: nextValue }))
              }}
            >
              <option value="without-response">writeWithoutResponse</option>
              <option value="with-response">writeWithResponse</option>
            </select>
          </label>
        </div>
        <button
          type="button"
          onClick={() => {
            setBleConfig({ ...DEFAULT_BLE_CONFIG })
          }}
        >
          Reset BLE Defaults
        </button>
      </section>
    </>
  )

  return (
    <div className="app-root">
      <header className="app-header">
        <div>
          <h1>LampControlPWA</h1>
          <p>Web control for LightAquarium protocol, with offline schedule fallback.</p>
        </div>
        <div className={`status-pill status-${status.state}`}>
          <strong>{status.state.replace('_', ' ')}</strong>
          <span>{status.message}</span>
        </div>
      </header>

      {isUnsupported ? (
        <div className="warning">
          This device/browser does not expose required BLE services. Schedule editor and local storage still work in offline mode.
        </div>
      ) : null}

      <div className="app-shell">
        {!isMobile ? (
          <aside className="sidebar">
            {connectSections}

            <section className="panel compact-panel">
              <div className="panel-head">
                <h2>Quick Logs</h2>
                <p>{frames.length} frames</p>
              </div>
              <div className="console mini">
                {logs.length === 0 ? <p className="muted">No logs yet.</p> : logs.slice(-20).map((line) => <p key={line}>{line}</p>)}
              </div>
            </section>
          </aside>
        ) : null}

        <main className="content">
          {isMobile ? (
            <nav className="top-tabs" aria-label="Mobile sections">
              <button
                type="button"
                className={mobileView === 'connect' ? 'active' : ''}
                onClick={() => {
                  setMobileView('connect')
                }}
              >
                Connect
              </button>
              <button
                type="button"
                className={mobileView === 'schedule' ? 'active' : ''}
                onClick={() => {
                  setMobileView('schedule')
                }}
              >
                Schedule
              </button>
              <button
                type="button"
                className={mobileView === 'graph' ? 'active' : ''}
                onClick={() => {
                  setMobileView('graph')
                }}
              >
                Graph
              </button>
              <button
                type="button"
                className={mobileView === 'logs' ? 'active' : ''}
                onClick={() => {
                  setMobileView('logs')
                }}
              >
                Logs
              </button>
            </nav>
          ) : (
            <nav className="top-tabs" aria-label="Desktop sections">
              <button
                type="button"
                className={desktopView === 'editor' ? 'active' : ''}
                onClick={() => {
                  setDesktopView('editor')
                }}
              >
                Editor
              </button>
              <button
                type="button"
                className={desktopView === 'graph' ? 'active' : ''}
                onClick={() => {
                  setDesktopView('graph')
                }}
              >
                Graph
              </button>
              <button
                type="button"
                className={desktopView === 'logs' ? 'active' : ''}
                onClick={() => {
                  setDesktopView('logs')
                }}
              >
                Logs
              </button>
            </nav>
          )}

          {isMobile ? (
            <>
              {mobileView === 'connect' ? connectSections : null}
              {mobileView === 'schedule' ? mainSection : null}
              {mobileView === 'graph' ? graphSection : null}
              {mobileView === 'logs' ? logsSection : null}
            </>
          ) : (
            <>
              {desktopView === 'editor' ? mainSection : null}
              {desktopView === 'graph' ? graphSection : null}
              {desktopView === 'logs' ? logsSection : null}
            </>
          )}
        </main>
      </div>
    </div>
  )
}
