import type { Datum, ForecastPoint, Station } from '../data/types'
import { fmtFull } from '../lib/time'

const r1 = (v: number | null) => (v == null ? '—' : (Math.round(v * 10) / 10).toFixed(1))

/** Accessible alternative to the chart: the forecast as an hourly table. */
export default function ForecastTable({
  station,
  datum,
  forecast,
}: {
  station: Station
  datum: Datum
  forecast: ForecastPoint[]
}) {
  const levels = station.floodLevels?.[datum]
  const hourly = forecast.filter((_, i) => i % 10 === 0) // 6-min data -> hourly
  const status = (total: number | null): string => {
    if (total == null || !levels) return ''
    if (levels.major != null && total >= levels.major) return 'Major flooding'
    if (levels.moderate != null && total >= levels.moderate) return 'Moderate flooding'
    if (levels.minor != null && total >= levels.minor) return 'Minor flooding'
    if (levels.action != null && total >= levels.action) return 'Near flood stage'
    return 'Below flood stage'
  }
  return (
    <details className="twd-table-details">
      <summary>View this forecast as a table</summary>
      <div className="twd-table-wrap" tabIndex={0}>
        <table className="twd-table">
          <caption className="twd-sr-only">
            Hourly 36-hour water level forecast for {station.name}, in feet {datum}
          </caption>
          <thead>
            <tr>
              <th scope="col">Time (ET)</th>
              <th scope="col">Normal tide (ft)</th>
              <th scope="col">Wind &amp; weather (ft)</th>
              <th scope="col">Forecast level (ft)</th>
              {levels && <th scope="col">Flood status</th>}
            </tr>
          </thead>
          <tbody>
            {hourly.map((p) => (
              <tr key={p.t}>
                <td>{fmtFull(p.t)}</td>
                <td>{r1(p.tide)}</td>
                <td>{r1(p.surge)}</td>
                <td>
                  <strong>{r1(p.total)}</strong>
                </td>
                {levels && <td>{status(p.total)}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  )
}
