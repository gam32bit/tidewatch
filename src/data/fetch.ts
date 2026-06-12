import type { Datum, ForecastPoint, ObsPoint, ObsRange, Station } from './types'
import stationsJson from './stations.json'

export const stations = stationsJson as Station[]
export const stationByCode = new Map(stations.map((s) => [s.code, s]))

// In dev the Vite server proxies /twdata -> https://web4.vims.edu/physical/tidewatch
// (which serves no CORS headers). Deployments can point this at any equivalent
// proxy — or directly at web4 once VIMS adds an Access-Control-Allow-Origin header.
const DATA_BASE: string = import.meta.env.VITE_TW_DATA_BASE ?? '/twdata'

const FORECAST_TTL = 15 * 60_000
const OBS_TTL = 5 * 60_000

const cache = new Map<string, { expires: number; value: Promise<unknown> }>()

function cached<T>(key: string, ttl: number, load: () => Promise<T>): Promise<T> {
  const hit = cache.get(key)
  if (hit && hit.expires > Date.now()) return hit.value as Promise<T>
  const value = load()
  cache.set(key, { expires: Date.now() + ttl, value })
  value.catch(() => cache.delete(key)) // don't cache failures
  return value
}

async function fetchCsv(file: string): Promise<string[][]> {
  const res = await fetch(`${DATA_BASE}/${file}`)
  if (!res.ok) throw new Error(`HTTP ${res.status} fetching ${file}`)
  const text = await res.text()
  // simple split is safe: these files are plain numeric CSV without quoting
  return text
    .split('\n')
    .slice(1)
    .filter((l) => l.length > 0)
    .map((l) => l.split(','))
}

const num = (s: string | undefined): number | null => {
  const v = Number(s)
  return Number.isFinite(v) ? v : null
}

export function fetchForecast(code: string, datum: Datum): Promise<ForecastPoint[]> {
  return cached(`f36:${code}:${datum}`, FORECAST_TTL, async () => {
    const rows = await fetchCsv(`${code}_2018_f36_${datum}.csv`)
    return rows
      .map(([time, pa30, anom, px30]) => ({
        t: Date.parse(time),
        tide: num(pa30),
        surge: num(anom),
        total: num(px30),
      }))
      .filter((p) => Number.isFinite(p.t))
  })
}

export function fetchObs(code: string, range: ObsRange, datum: Datum): Promise<ObsPoint[]> {
  return cached(`${range}:${code}:${datum}`, OBS_TTL, async () => {
    const rows = await fetchCsv(`${code}_2018_${range}_${datum}.csv`)
    return rows
      .map(([time, feet]) => ({ t: Date.parse(time), ft: num(feet) }))
      .filter((p): p is ObsPoint => Number.isFinite(p.t) && p.ft !== null)
  })
}

/**
 * Background-load every station's forecast (for map severity coloring).
 * Resolves per station via the callback so dots can color in as data arrives.
 */
export function prefetchForecasts(
  datum: Datum,
  onLoaded: (code: string, points: ForecastPoint[] | null) => void,
  concurrency = 6,
): void {
  const queue = stations.filter((s) => !s.forecastStale).map((s) => s.code)
  let i = 0
  const next = async () => {
    while (i < queue.length) {
      const code = queue[i++]
      try {
        onLoaded(code, await fetchForecast(code, datum))
      } catch {
        onLoaded(code, null)
      }
    }
  }
  for (let k = 0; k < concurrency; k++) void next()
}

/** Original VIMS CSV download URL (for the download buttons). */
export function sourceCsvUrl(code: string, product: 'f36' | ObsRange, datum: Datum): string {
  return `https://web4.vims.edu/physical/tidewatch/${code}_2018_${product}_${datum}.csv`
}
