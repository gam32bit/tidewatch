import { useEffect, useMemo, useRef, useState } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { stations } from '../data/fetch'
import type { Severity } from '../data/severity'
import { SEVERITY_LABEL } from '../data/severity'
import { INK, SEVERITY_COLOR } from '../lib/colors'

interface Props {
  selected: string
  severities: Record<string, Severity>
  onSelect: (code: string) => void
}

const NETWORK_ORDER = ['NOAA', 'USGS', 'StormSense']

export default function StationPicker({ selected, severities, onSelect }: Props) {
  const mapEl = useRef<HTMLDivElement>(null)
  const mapRef = useRef<L.Map | null>(null)
  const markersRef = useRef<Map<string, L.CircleMarker>>(new Map())
  const [query, setQuery] = useState('')

  useEffect(() => {
    if (!mapEl.current || mapRef.current) return
    const markers = markersRef.current
    const map = L.map(mapEl.current, { scrollWheelZoom: false })
    L.tileLayer('https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png', {
      attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://carto.com/attributions">CARTO</a>',
      maxZoom: 18,
    }).addTo(map)
    const bounds = L.latLngBounds(stations.map((s) => [s.lat, s.lon] as [number, number]))
    map.fitBounds(bounds.pad(0.06))
    for (const s of stations) {
      const m = L.circleMarker([s.lat, s.lon], {
        radius: 7,
        weight: 1.5,
        color: INK,
        fillColor: SEVERITY_COLOR.unavailable,
        fillOpacity: 0.92,
      }).addTo(map)
      m.on('click', () => onSelect(s.code))
      m.bindTooltip(s.name, { direction: 'top', offset: [0, -6] })
      markers.set(s.code, m)
    }
    mapRef.current = map
    return () => {
      map.remove()
      mapRef.current = null
      markers.clear()
    }
    // map is created once; selection/severity updates happen in the effect below
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    for (const [code, marker] of markersRef.current) {
      const sev = severities[code] ?? 'unavailable'
      const isSel = code === selected
      marker.setStyle({
        fillColor: SEVERITY_COLOR[sev],
        radius: isSel ? 10 : 7,
        weight: isSel ? 3 : 1.5,
      })
      if (isSel) marker.bringToFront()
    }
  }, [severities, selected])

  const groups = useMemo(() => {
    const q = query.trim().toLowerCase()
    const match = (s: (typeof stations)[number]) =>
      !q ||
      s.name.toLowerCase().includes(q) ||
      s.code.toLowerCase().includes(q) ||
      (s.jurisdiction ?? '').toLowerCase().includes(q)
    const nets = [...new Set(stations.map((s) => s.network))].sort(
      (a, b) =>
        (NETWORK_ORDER.indexOf(a) + 99) % 99 - (NETWORK_ORDER.indexOf(b) + 99) % 99 ||
        a.localeCompare(b),
    )
    return nets
      .map((net) => ({
        net,
        items: stations
          .filter((s) => s.network === net && match(s))
          .sort((a, b) => a.name.localeCompare(b.name)),
      }))
      .filter((g) => g.items.length > 0)
  }, [query])

  return (
    <aside className="twd-picker" aria-label="Choose a station">
      <div ref={mapEl} className="twd-map" aria-hidden="true" />
      <input
        type="search"
        className="twd-search"
        placeholder="Search stations or places…"
        aria-label="Search stations"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      <ul className="twd-station-list">
        {groups.map((g) => (
          <li key={g.net}>
            <div className="twd-station-group">{g.net} gauges</div>
            <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
              {g.items.map((s) => {
                const sev = severities[s.code] ?? 'unavailable'
                return (
                  <li key={s.code}>
                    <button
                      type="button"
                      className="twd-station-btn"
                      aria-pressed={s.code === selected}
                      onClick={() => onSelect(s.code)}
                    >
                      <span
                        className={`twd-dot${s.forecastStale ? ' twd-dot--stale' : ''}`}
                        style={
                          s.forecastStale ? undefined : { background: SEVERITY_COLOR[sev] }
                        }
                      />
                      <span>
                        {s.name}
                        <span className="twd-station-sub">
                          {s.jurisdiction ? `${s.jurisdiction} · ` : ''}
                          {SEVERITY_LABEL[sev]}
                        </span>
                      </span>
                    </button>
                  </li>
                )
              })}
            </ul>
          </li>
        ))}
      </ul>
    </aside>
  )
}
