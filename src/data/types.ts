export type Datum = 'MLLW' | 'NAVD'

export interface FloodLevels {
  action: number | null
  minor: number | null
  moderate: number | null
  major: number | null
  record: number | null
}

export interface Station {
  code: string
  name: string
  network: 'NOAA' | 'USGS' | 'StormSense' | string
  jurisdiction: string | null
  lat: number
  lon: number
  noaaId: string | null
  usgsId?: string
  lid: string | null
  gaugeUrl: string | null
  pageUrl: string | null
  forecastStale?: boolean
  lastForecast: string | null
  /** a level in feet-MLLW minus the same level in feet-NAVD88 */
  mllwMinusNavd?: number
  floodLevels?: Partial<Record<Datum, FloodLevels>>
  datums?: Partial<Record<Datum, { MHHW: number | null; HAT: number | null }>>
}

/** one 6-minute step of the 36-hour forecast */
export interface ForecastPoint {
  t: number // epoch ms (UTC)
  tide: number | null // pa30: predicted astronomic tide incl. 30-day mean offset
  surge: number | null // anom: forecast wind/pressure residual
  total: number | null // px30 = tide + surge
}

/** one 6-minute observation */
export interface ObsPoint {
  t: number
  ft: number
}

export type ObsRange = '3d' | '30d'
