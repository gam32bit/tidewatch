// All Tidewatch data is UTC; everything shown to users is US Eastern time.
const ET = 'America/New_York'

const full = new Intl.DateTimeFormat('en-US', {
  weekday: 'short',
  month: 'short',
  day: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
  timeZone: ET,
})
const dayHour = new Intl.DateTimeFormat('en-US', {
  weekday: 'short',
  hour: 'numeric',
  timeZone: ET,
})
const hourOnly = new Intl.DateTimeFormat('en-US', { hour: 'numeric', timeZone: ET })
const dayOnly = new Intl.DateTimeFormat('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: ET })
const monthDay = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: ET })

export const fmtFull = (t: number) => full.format(t)
export const fmtDayHour = (t: number) => dayHour.format(t)

/** axis label: hour for most ticks, day name at local midnight */
export function fmtAxisTick(t: number, spanMs: number): string {
  if (spanMs > 5 * 86400_000) return monthDay.format(t)
  const parts = new Intl.DateTimeFormat('en-US', {
    hour: 'numeric',
    hour12: false,
    timeZone: ET,
  }).formatToParts(t)
  const hr = Number(parts.find((p) => p.type === 'hour')?.value ?? 0)
  return hr === 0 || hr === 24 ? dayOnly.format(t) : hourOnly.format(t)
}
