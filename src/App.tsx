import { useCallback, useEffect, useMemo, useState } from 'react'
import ForecastChart, { type Range } from './components/ForecastChart'
import ForecastTable from './components/ForecastTable'
import StationPicker from './components/StationPicker'
import StatusCard from './components/StatusCard'
import SurgeStrip from './components/SurgeStrip'
import { fetchForecast, fetchObs, prefetchForecasts, sourceCsvUrl, stationByCode, stations } from './data/fetch'
import { assess, type Severity } from './data/severity'
import type { Datum, ForecastPoint, ObsPoint } from './data/types'
import { fmtFull } from './lib/time'

const DEFAULT_STATION = 'SWPT'

function readHash(): { station?: string; datum?: Datum } {
  const m = new URLSearchParams(window.location.hash.replace(/^#\??/, ''))
  const station = m.get('station')?.toUpperCase()
  const datum = m.get('datum')?.toUpperCase()
  return {
    station: station && stationByCode.has(station) ? station : undefined,
    datum: datum === 'NAVD' ? 'NAVD' : datum === 'MLLW' ? 'MLLW' : undefined,
  }
}

interface StationData {
  key: string
  forecast: ForecastPoint[] | null
  obs: ObsPoint[] | null
  error: string | null
  now: number
}

export default function App() {
  const init = useMemo(() => readHash(), [])
  const [code, setCode] = useState(init.station ?? DEFAULT_STATION)
  const [datum, setDatum] = useState<Datum>(init.datum ?? 'MLLW')
  const [range, setRange] = useState<Range>('f36')
  const [severities, setSeverities] = useState<Record<string, Severity>>({})
  const [data, setData] = useState<StationData | null>(null)

  const station = stationByCode.get(code) ?? stations[0]
  const obsRange = range === '30d' ? '30d' : '3d'
  const dataKey = `${code}:${datum}:${obsRange}`
  // keyed state: data from a previous station/datum is never shown for the current one
  const current = data?.key === dataKey ? data : null
  const { forecast, obs, error, now } = current ?? {
    forecast: null,
    obs: null,
    error: null,
    now: 0,
  }

  // map dots: assess every station once (severity class is datum-independent)
  useEffect(() => {
    prefetchForecasts('MLLW', (c, points) => {
      const s = stationByCode.get(c)
      if (!s) return
      const a = assess(s, points, 'MLLW')
      setSeverities((prev) => ({ ...prev, [c]: a.severity }))
    })
  }, [])

  // selected station data
  useEffect(() => {
    let cancelled = false
    Promise.allSettled([fetchForecast(code, datum), fetchObs(code, obsRange, datum)]).then(
      ([f, o]) => {
        if (cancelled) return
        setData({
          key: `${code}:${datum}:${obsRange}`,
          forecast: f.status === 'fulfilled' ? f.value : null,
          obs: o.status === 'fulfilled' ? o.value : null,
          error:
            f.status === 'rejected' && o.status === 'rejected'
              ? 'Could not load data for this station right now.'
              : null,
          now: Date.now(),
        })
      },
    )
    return () => {
      cancelled = true
    }
  }, [code, datum, obsRange])

  // shareable URL state
  useEffect(() => {
    const h = `#station=${code}&datum=${datum}`
    if (window.location.hash !== h) window.history.replaceState(null, '', h)
  }, [code, datum])

  const assessment = useMemo(
    () => (forecast && now ? assess(station, forecast, datum, now) : null),
    [forecast, station, datum, now],
  )

  const onSelect = useCallback((c: string) => setCode(c), [])

  const issued = station.lastForecast ? fmtFull(Date.parse(station.lastForecast)) : null

  return (
    <div className="twd-shell">
      <header className="twd-masthead">
        <h1 className="twd-wordmark">
          Tidewatch <span className="twd-wordmark-num">36h</span>
        </h1>
        <span className="twd-masthead-sub">
          Chesapeake Bay water-level forecasts · Virginia Institute of Marine Science
        </span>
        {issued && <span className="twd-masthead-updated">Forecast issued {issued} ET</span>}
      </header>

      <div className="twd-layout">
        <StationPicker selected={code} severities={severities} onSelect={onSelect} />

        <main aria-label={`Forecast for ${station.name}`}>
          <StatusCard station={station} assessment={assessment} datum={datum} />

          <section className="twd-panel" aria-label="Water level chart">
            <div className="twd-controls">
              <div className="twd-tabs" role="group" aria-label="Time range">
                {(
                  [
                    ['f36', 'Next 36 hours'],
                    ['3d', 'Last 3 days'],
                    ['30d', 'Last 30 days'],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    className="twd-tab"
                    aria-pressed={range === key}
                    onClick={() => setRange(key)}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <div className="twd-tabs" role="group" aria-label="Reference level">
                {(['MLLW', 'NAVD'] as const).map((d) => (
                  <button
                    key={d}
                    type="button"
                    className="twd-tab"
                    aria-pressed={datum === d}
                    onClick={() => setDatum(d)}
                  >
                    {d === 'NAVD' ? 'NAVD88' : d}
                  </button>
                ))}
              </div>
              <span className="twd-datum-hint">
                {datum === 'MLLW'
                  ? 'MLLW means heights above the average lowest tide — what boaters and tide tables use.'
                  : 'NAVD88 means heights above a fixed land-survey benchmark — what flood maps and elevation certificates use.'}
              </span>
            </div>

            {error ? (
              <p className="twd-loading">{error}</p>
            ) : forecast || obs ? (
              <>
                <ForecastChart
                  station={station}
                  datum={datum}
                  range={range}
                  forecast={forecast}
                  obs={obs}
                  assessment={assessment}
                  now={now}
                />
                {range === 'f36' && forecast && forecast.length > 0 && (
                  <SurgeStrip forecast={forecast} now={now} />
                )}
                {forecast && forecast.length > 0 && (
                  <ForecastTable station={station} datum={datum} forecast={forecast} />
                )}
              </>
            ) : (
              <p className="twd-loading">Reading the tide gauges…</p>
            )}
          </section>

          <footer className="twd-foot">
            <span className="twd-foot-label">Download original VIMS data (CSV):</span>
            <a className="twd-linkbtn" href={sourceCsvUrl(code, 'f36', datum)}>
              36-hour forecast
            </a>
            <a className="twd-linkbtn" href={sourceCsvUrl(code, '3d', datum)}>
              Last 3 days
            </a>
            <a className="twd-linkbtn" href={sourceCsvUrl(code, '30d', datum)}>
              Last 30 days
            </a>
            {station.pageUrl && (
              <a className="twd-linkbtn" href={station.pageUrl} target="_blank" rel="noreferrer">
                Official station page ↗
              </a>
            )}
            {station.gaugeUrl && (
              <a className="twd-linkbtn" href={station.gaugeUrl} target="_blank" rel="noreferrer">
                NWS gauge ↗
              </a>
            )}
          </footer>

          <p className="twd-credit">
            Forecasts by the{' '}
            <a href="https://www.vims.edu/bayinfo/tidewatch/" target="_blank" rel="noreferrer">
              VIMS Tidewatch
            </a>{' '}
            storm-tide system. Flood stages from NWS/NOAA. This view is an unofficial prototype —
            verify against official sources before making safety decisions.
          </p>
        </main>
      </div>
    </div>
  )
}
