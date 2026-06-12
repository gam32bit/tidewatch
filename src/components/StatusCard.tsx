import type { Assessment } from '../data/severity'
import { SEVERITY_LABEL } from '../data/severity'
import type { Datum, Station } from '../data/types'
import { SEVERITY_COLOR } from '../lib/colors'
import { fmtDayHour } from '../lib/time'

interface Props {
  station: Station
  assessment: Assessment | null
  datum: Datum
}

const DATUM_NOUN: Record<Datum, string> = {
  MLLW: 'above the average lowest tide (MLLW)',
  NAVD: 'above the fixed land-survey reference (NAVD88)',
}

export default function StatusCard({ station, assessment, datum }: Props) {
  const sev = assessment?.severity ?? 'unavailable'
  return (
    <section
      className="twd-status"
      style={{ ['--twd-sev' as string]: SEVERITY_COLOR[sev] }}
      aria-live="polite"
    >
      <div className="twd-status-topline">
        <span className="twd-badge">{SEVERITY_LABEL[sev]}</span>
        <span className="twd-status-where">
          {station.network} gauge
          {station.jurisdiction ? ` · ${station.jurisdiction}` : ''}
        </span>
      </div>
      <h2 className="twd-status-station">{station.name}</h2>
      {assessment ? (
        <>
          <p className="twd-headline">{assessment.headline}</p>
          {assessment.detail && <p className="twd-detail">{assessment.detail}</p>}
          {assessment.peak && (
            <dl className="twd-peak-figures">
              <div className="twd-figure">
                <dt>Highest water</dt>
                <dd>
                  {assessment.peak.ft.toFixed(1)} ft <small>{DATUM_NOUN[datum]}</small>
                </dd>
              </div>
              <div className="twd-figure">
                <dt>When</dt>
                <dd>{fmtDayHour(assessment.peak.t)}</dd>
              </div>
              {assessment.surgeAtPeak != null && Math.abs(assessment.surgeAtPeak) >= 0.05 && (
                <div
                  className="twd-figure"
                  title="How much of the highest water is weather rather than tide: the VIMS forecast minus the normal predicted tide at that moment."
                >
                  <dt>Weather’s share</dt>
                  <dd>
                    {assessment.surgeAtPeak > 0 ? '+' : '−'}
                    {Math.abs(assessment.surgeAtPeak).toFixed(1)} ft{' '}
                    <small>
                      {assessment.surgeAtPeak > 0
                        ? 'extra water pushed in by wind & weather'
                        : 'water pushed out by wind & weather'}
                    </small>
                  </dd>
                </div>
              )}
            </dl>
          )}
        </>
      ) : (
        <p className="twd-headline">Loading forecast…</p>
      )}
    </section>
  )
}
