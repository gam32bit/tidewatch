import type { Datum, ForecastPoint, Station } from './types'

export type Severity =
  | 'unavailable'
  | 'normal'
  | 'elevated'
  | 'action'
  | 'minor'
  | 'moderate'
  | 'major'

export const SEVERITY_RANK: Record<Severity, number> = {
  unavailable: -1,
  normal: 0,
  elevated: 1,
  action: 2,
  minor: 3,
  moderate: 4,
  major: 5,
}

export const SEVERITY_LABEL: Record<Severity, string> = {
  unavailable: 'No current forecast',
  normal: 'Normal tides',
  elevated: 'Higher than normal',
  action: 'Near flood stage',
  minor: 'Minor flooding possible',
  moderate: 'Moderate flooding possible',
  major: 'Major flooding possible',
}

export interface Assessment {
  severity: Severity
  /** one plain-language sentence answering "what should I expect?" */
  headline: string
  /** optional supporting sentence (surge contribution, flood window, low water) */
  detail: string | null
  peak: { t: number; ft: number } | null
  /** peak total minus the highest predicted tide in the window (ft) */
  excessAboveNormalHigh: number | null
  /** surge component at the time of the peak (ft) */
  surgeAtPeak: number | null
  /** time range the forecast stays at/above the headline flood level */
  floodWindow: { from: number; to: number } | null
}

/** water must beat the predicted high tide by this much to count as "higher than normal" */
const ELEVATED_MARGIN_FT = 0.5
/** how far the forecast must extend past `now` to be considered current */
const MIN_HORIZON_MS = 6 * 3600_000

const timeFmt = new Intl.DateTimeFormat('en-US', {
  weekday: 'short',
  hour: 'numeric',
  minute: '2-digit',
  timeZone: 'America/New_York',
})
export const fmtTime = (t: number) => timeFmt.format(t)
const fmtFt = (v: number) => `${Math.round(v * 10) / 10} ft`

export function assess(
  station: Station,
  forecast: ForecastPoint[] | null,
  datum: Datum,
  now = Date.now(),
): Assessment {
  const points = (forecast ?? []).filter(
    (p) => p.t >= now - 30 * 60_000 && p.total != null && p.tide != null,
  )
  const last = points[points.length - 1]
  if (!last || last.t < now + MIN_HORIZON_MS) {
    const issued = station.lastForecast
      ? new Date(station.lastForecast).toLocaleDateString('en-US', {
          year: 'numeric',
          month: 'short',
          day: 'numeric',
        })
      : null
    return {
      severity: 'unavailable',
      headline: 'No current forecast is available for this station.',
      detail: issued ? `VIMS last issued a forecast for this gauge on ${issued}.` : null,
      peak: null,
      excessAboveNormalHigh: null,
      surgeAtPeak: null,
      floodWindow: null,
    }
  }

  let peak = points[0]
  let maxTide = -Infinity
  let minTotal = points[0]
  let minTide = Infinity
  for (const p of points) {
    if (p.total! > peak.total!) peak = p
    if (p.total! < minTotal.total!) minTotal = p
    if (p.tide! > maxTide) maxTide = p.tide!
    if (p.tide! < minTide) minTide = p.tide!
  }
  const excess = peak.total! - maxTide
  const surgeAtPeak = peak.surge ?? peak.total! - peak.tide!

  const levels = station.floodLevels?.[datum]
  const hat = station.datums?.[datum]?.HAT ?? null

  let severity: Severity = 'normal'
  let headlineLevel: number | null = null
  if (levels) {
    for (const k of ['major', 'moderate', 'minor', 'action'] as const) {
      const lv = levels[k]
      if (lv != null && peak.total! >= lv) {
        severity = k
        headlineLevel = lv
        break
      }
    }
  }
  if (severity === 'normal' && excess >= ELEVATED_MARGIN_FT) severity = 'elevated'
  if (severity === 'normal' && hat != null && peak.total! > hat) severity = 'elevated'

  // window where forecast stays at/above the level that drove the severity
  let floodWindow: Assessment['floodWindow'] = null
  if (headlineLevel != null) {
    const above = points.filter((p) => p.total! >= headlineLevel)
    if (above.length > 0) floodWindow = { from: above[0].t, to: above[above.length - 1].t }
  }

  const peakTime = fmtTime(peak.t)
  const endTime = fmtTime(last.t)
  let headline: string
  switch (severity) {
    case 'major':
      headline = `Major coastal flooding is forecast, peaking around ${peakTime} — expect widespread flooding of streets and properties near the water.`
      break
    case 'moderate':
      headline = `Moderate coastal flooding is forecast, peaking around ${peakTime} — some shoreline roads may become impassable.`
      break
    case 'minor':
      headline = `Minor coastal flooding is possible around ${peakTime} — low-lying streets, yards, and docks near the water may take on water.`
      break
    case 'action':
      headline = `Water is forecast to come close to flood stage around ${peakTime} — flood-prone spots are worth watching.`
      break
    case 'elevated':
      headline = `Higher water than a normal tide: up to ${fmtFt(excess)} above the usual high tide, peaking around ${peakTime}.`
      break
    default:
      headline = `Tides should stay in their normal range through ${endTime}.`
  }

  const details: string[] = []
  if (Math.abs(surgeAtPeak) >= 0.25) {
    details.push(
      surgeAtPeak > 0
        ? `Wind and weather are adding about ${fmtFt(surgeAtPeak)} on top of the normal tide.`
        : `Wind and weather are holding water about ${fmtFt(-surgeAtPeak)} below the normal tide.`,
    )
  }
  if (floodWindow && floodWindow.to > floodWindow.from) {
    details.push(
      `Water stays above that level from about ${fmtTime(floodWindow.from)} to ${fmtTime(floodWindow.to)}.`,
    )
  }
  // unusually low water matters to boaters even when nothing floods
  if (severity === 'normal' && minTotal.total! - minTide <= -0.75) {
    details.push(
      `Unusually low water (about ${fmtFt(minTide - minTotal.total!)} below the normal low tide) is expected around ${fmtTime(minTotal.t)}.`,
    )
  }

  return {
    severity,
    headline,
    detail: details.length ? details.join(' ') : null,
    peak: { t: peak.t, ft: peak.total! },
    excessAboveNormalHigh: excess,
    surgeAtPeak,
    floodWindow,
  }
}
