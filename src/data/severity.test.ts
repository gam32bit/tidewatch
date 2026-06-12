import { describe, expect, it } from 'vitest'
import { assess } from './severity'
import type { ForecastPoint, Station } from './types'

const NOW = Date.parse('2026-06-11T12:00:00Z')

const baseStation: Station = {
  code: 'TEST',
  name: 'Test Station',
  network: 'NOAA',
  jurisdiction: null,
  lat: 37,
  lon: -76,
  noaaId: null,
  lid: null,
  gaugeUrl: null,
  pageUrl: null,
  lastForecast: '2026-06-11T08:00:00Z',
  mllwMinusNavd: 1.6,
}

const withThresholds: Station = {
  ...baseStation,
  floodLevels: {
    MLLW: { action: 4.0, minor: 4.5, moderate: 6.0, major: 7.0, record: 8.0 },
    NAVD: { action: 2.4, minor: 2.9, moderate: 4.4, major: 5.4, record: 6.4 },
  },
}

/** 36h of 6-min points: semidiurnal tide of given amplitude around `mid`, plus surge */
function series(opts: { mid?: number; amp?: number; surge?: (hours: number) => number }): ForecastPoint[] {
  const { mid = 2, amp = 1.5, surge = () => 0 } = opts
  const points: ForecastPoint[] = []
  for (let m = 0; m <= 36 * 60; m += 6) {
    const hours = m / 60
    const tide = mid + amp * Math.sin((2 * Math.PI * hours) / 12.42)
    const s = surge(hours)
    points.push({ t: NOW + m * 60_000, tide, surge: s, total: tide + s })
  }
  return points
}

describe('assess', () => {
  it('reports normal tides when forecast tracks the predicted tide', () => {
    const a = assess(baseStation, series({}), 'MLLW', NOW)
    expect(a.severity).toBe('normal')
    expect(a.headline).toMatch(/normal range/)
  })

  it('reports elevated water when surge pushes above the predicted high', () => {
    const a = assess(baseStation, series({ surge: () => 0.8 }), 'MLLW', NOW)
    expect(a.severity).toBe('elevated')
    expect(a.excessAboveNormalHigh).toBeCloseTo(0.8, 1)
    expect(a.headline).toMatch(/0.8 ft above the usual high tide/)
  })

  it('stays normal for small wiggles below the elevated margin', () => {
    const a = assess(baseStation, series({ surge: () => 0.3 }), 'MLLW', NOW)
    expect(a.severity).toBe('normal')
  })

  it('flags minor flooding when the peak crosses the minor threshold', () => {
    // peak tide 3.5 + surge 1.2 = 4.7 >= minor 4.5, < moderate 6.0
    const a = assess(withThresholds, series({ surge: () => 1.2 }), 'MLLW', NOW)
    expect(a.severity).toBe('minor')
    expect(a.floodWindow).not.toBeNull()
    expect(a.detail).toMatch(/adding about 1.2 ft/)
  })

  it('flags major flooding above the major threshold', () => {
    const a = assess(withThresholds, series({ surge: () => 3.6 }), 'MLLW', NOW)
    expect(a.severity).toBe('major')
  })

  it('uses the thresholds of the selected datum', () => {
    // total peaks at 3.5 in NAVD terms: above NAVD minor 2.9, below NAVD moderate 4.4
    const a = assess(withThresholds, series({ mid: 0.4, surge: () => 1.2 }), 'NAVD', NOW)
    expect(a.severity).toBe('minor')
  })

  it('reports unavailable when the forecast does not extend past now', () => {
    const old = series({}).map((p) => ({ ...p, t: p.t - 40 * 3600_000 }))
    const a = assess(baseStation, old, 'MLLW', NOW)
    expect(a.severity).toBe('unavailable')
  })

  it('notes unusually low water for strong negative surge', () => {
    const a = assess(baseStation, series({ surge: () => -1.0 }), 'MLLW', NOW)
    expect(a.severity).toBe('normal')
    expect(a.detail).toMatch(/Unusually low water/)
  })

  it('treats action stage as below minor', () => {
    // peak 3.5 + 0.6 = 4.1 >= action 4.0, < minor 4.5
    const a = assess(withThresholds, series({ surge: () => 0.6 }), 'MLLW', NOW)
    expect(a.severity).toBe('action')
  })
})
