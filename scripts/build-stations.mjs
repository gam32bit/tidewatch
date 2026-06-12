// Builds src/data/stations.json — the static station registry for the dashboard.
//
// The Tidewatch network is in transition (older StormSense NN*/VB* sensors have
// stale forecast files; a 2026 station set exists in VIMS's ArcGIS layers), so the
// registry is driven by which f36 forecast CSVs on web4.vims.edu are actually fresh,
// then enriched from several sources:
//
//  - web4 f36 listing + Last-Modified   -> live station codes (skip stale forecasts)
//  - ArcGIS TidewatchStations2026All     -> names, operator, NWS gauge lid, coords
//  - ArcGIS webmap TidewatchStations2025 -> NWS flood thresholds (verified MLLW-relative:
//    SWPT minor 4.5 == NOAA mdapi 8.88 STND - 4.38 MLLW), record flood, jurisdiction
//  - latestobs.csv                       -> long names + USGS site numbers
//  - vims.edu station pages              -> page URL + coords fallback (ArcGIS iframe extent)
//  - USGS NWIS site service              -> coords fallback by site number
//  - FCC census-block API                -> locality for stations the webmap doesn't name
//  - NOAA CO-OPS mdapi                   -> HAT/MHHW datums + flood levels (NOAA stations)
//  - f36 MLLW vs NAVD first rows         -> per-station MLLW->NAVD offset (works for ALL
//    stations: same series published in both datums, difference is the datum offset)
//
// Run: node scripts/build-stations.mjs   (rerun only when the network changes)

import { writeFile } from 'node:fs/promises'

const VIMS = 'https://www.vims.edu'
const DATA = 'https://web4.vims.edu/physical/tidewatch'
const ARCGIS =
  'https://services1.arcgis.com/QHK2l9cSYhemgg5s/arcgis/rest/services/TidewatchStations2026All/FeatureServer/0/query?where=1%3D1&outFields=*&returnGeometry=false&f=json'
const WEBMAP =
  'https://vims-wm.maps.arcgis.com/sharing/rest/content/items/688006879b8d49e69a132eff3a0757cd/data?f=json'
const FRESH_DAYS = 7

async function getText(url) {
  const res = await fetch(url, { redirect: 'follow' })
  if (!res.ok) throw new Error(`${res.status} ${url}`)
  return res.text()
}
async function getJson(url) {
  const res = await fetch(url, { redirect: 'follow' })
  if (!res.ok) return null
  return res.json()
}
async function mapLimit(items, limit, fn) {
  const out = []
  let i = 0
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (i < items.length) {
        const idx = i++
        out[idx] = await fn(items[idx])
      }
    }),
  )
  return out
}
const round2 = (v) => (v == null ? null : Number(v.toFixed(2)))

// ---------- 1. live forecast codes ----------
const dirHtml = await getText(`${DATA}/`)
const allCodes = [
  ...new Set(
    [...dirHtml.matchAll(/href="([A-Z0-9]+)_2018_f36_MLLW\.csv"/g)].map((m) => m[1]),
  ),
]
const now = Date.now()
const freshness = await mapLimit(allCodes, 8, async (code) => {
  const res = await fetch(`${DATA}/${code}_2018_f36_MLLW.csv`, { method: 'HEAD' })
  const lm = res.headers.get('last-modified')
  return { code, lastModified: lm ? new Date(lm) : null }
})
const lastModByCode = new Map(freshness.map((f) => [f.code, f.lastModified]))
const isFresh = (code) => {
  const lm = lastModByCode.get(code)
  return lm && now - lm < FRESH_DAYS * 864e5
}

// ---------- 2. ArcGIS 2026 master attributes ----------
const arc = await getJson(ARCGIS)
const arcByCode = new Map(
  arc.features.map((f) => {
    const a = f.attributes
    return [
      a.Tidewatch_,
      {
        name: a.Station_Na?.trim(),
        operator: a.Operator?.trim(),
        lid: a.Station_ID?.trim() || null,
        noaaId: a.Station__?.trim() || null,
        gaugeUrl: a.Station_UR?.trim() || null,
        lat: a.Latitude,
        lon: a.Longitude,
      },
    ]
  }),
)

// stations worth showing: fresh forecast, or part of the current (2026) network
// even if VIMS's forecast files for them are stale (e.g. CBBT/MNPT frozen since 2022) —
// the UI grays those out rather than hiding well-known gauges
const includedCodes = allCodes.filter((c) => isFresh(c) || arcByCode.has(c))
const skipped = allCodes.filter((c) => !includedCodes.includes(c))
console.log(
  `f36 codes: ${allCodes.length}, included: ${includedCodes.length} ` +
    `(${includedCodes.filter(isFresh).length} fresh), skipped: ${skipped.join(' ')}`,
)

// ---------- 3. webmap 2025 layer: flood thresholds (MLLW feet) ----------
const webmap = await getJson(WEBMAP)
const thresholdsByCode = new Map()
for (const ol of webmap.operationalLayers ?? []) {
  for (const layer of ol.featureCollection?.layers ?? []) {
    for (const f of layer.featureSet?.features ?? []) {
      const a = f.attributes
      if (!a.Tidewatch_ || thresholdsByCode.has(a.Tidewatch_)) continue
      if (!a.NWS_Minor) continue // null or 0 = placeholder, no real threshold
      const lv = (v) => (v ? v : null)
      thresholdsByCode.set(a.Tidewatch_, {
        action: lv(a.NWS_Action),
        minor: lv(a.NWS_Minor),
        moderate: lv(a.NWS_Modera),
        major: lv(a.NWS_Major),
        record: lv(a.Record_Flo),
        jurisdiction: a.Jurisdicti?.trim() || null,
        noaaId: a.Station_Nu?.trim() || null,
      })
    }
  }
}
console.log(`webmap thresholds for ${thresholdsByCode.size} codes`)

// ---------- 4. latestobs: long names + USGS site numbers ----------
const obsCsv = await getText(`${DATA}/latestobs.csv`)
const obsByCode = new Map()
{
  const lines = obsCsv.split('\n')
  const header = lines[0].split(',')
  const idx = (k) => header.indexOf(k)
  // crude CSV split is fine except long_name may contain commas inside quotes
  const parse = (line) => {
    const cells = []
    let cur = ''
    let q = false
    for (const ch of line) {
      if (ch === '"') q = !q
      else if (ch === ',' && !q) { cells.push(cur); cur = '' }
      else cur += ch
    }
    cells.push(cur)
    return cells
  }
  for (const line of lines.slice(1)) {
    if (!line.trim()) continue
    const c = parse(line)
    const code = c[idx('station_name')]
    if (code && !obsByCode.has(code)) {
      obsByCode.set(code, {
        longName: c[idx('long_name')],
        scheme: c[idx('scheme')] ?? '',
        schemeId: c[idx('scheme_id')] ?? '',
      })
    }
  }
}

// ---------- 5. vims.edu station pages: pageUrl + coords fallback ----------
const pageByCode = new Map()
for (const net of ['noaa', 'usgs', 'stormsense', 'vdem']) {
  const html = await getText(`${VIMS}/bayinfo/tidewatch/locations/${net}/index.php`)
  for (const m of html.matchAll(
    new RegExp(`href="(/bayinfo/tidewatch/locations/${net}/([a-z0-9_]+)/index\\.php)"`, 'g'),
  )) {
    pageByCode.set(m[2].toUpperCase(), { url: `${VIMS}${m[1]}`, network: net })
  }
}

// ---------- assemble ----------
const NETWORK_LABEL = { noaa: 'NOAA', usgs: 'USGS', stormsense: 'StormSense', vdem: 'VDEM' }
const stations = await mapLimit(includedCodes, 4, async (code) => {
  const arcA = arcByCode.get(code)
  const obs = obsByCode.get(code)
  const page = pageByCode.get(code)
  const thr = thresholdsByCode.get(code)

  const s = {
    code,
    name: arcA?.name || obs?.longName || code,
    network: arcA?.operator || NETWORK_LABEL[page?.network] || 'USGS',
    jurisdiction: thr?.jurisdiction ?? null,
    lat: arcA?.lat ?? null,
    lon: arcA?.lon ?? null,
    noaaId: null,
    lid: arcA?.lid ?? null,
    gaugeUrl: arcA?.gaugeUrl ?? null,
    pageUrl: page?.url ?? null,
    forecastStale: !isFresh(code) || undefined,
    lastForecast: lastModByCode.get(code)?.toISOString() ?? null,
  }
  // Station_Nu / Station__ hold a NOAA CO-OPS id (7 digits) only for NOAA gauges;
  // for USGS gauges they hold the NWIS site number
  const extId = arcA?.noaaId || thr?.noaaId || null
  if (extId && /^\d{7}$/.test(extId)) s.noaaId = extId
  else if (extId) s.usgsId = extId

  // coords fallback 1: station page's embedded ArcGIS map extent
  if (s.lat == null && s.pageUrl) {
    const html = await getText(s.pageUrl).catch(() => '')
    const ext = html.match(/extent=(-?[\d.]+),(-?[\d.]+),(-?[\d.]+),(-?[\d.]+)/)
    if (ext) {
      let lon = (Number(ext[1]) + Number(ext[3])) / 2
      let lat = (Number(ext[2]) + Number(ext[4])) / 2
      if (Math.abs(lat) > 90) {
        // some pages embed the extent in Web Mercator meters
        lon = (lon / 20037508.34) * 180
        lat = (Math.atan(Math.exp((lat / 20037508.34) * Math.PI)) * 360) / Math.PI - 90
      }
      s.lon = Number(lon.toFixed(5))
      s.lat = Number(lat.toFixed(5))
    }
  }
  // coords fallback 2: USGS NWIS site service by site number
  if (s.lat == null && obs?.scheme.includes('usgs.gov') && obs.schemeId) {
    for (const site of [obs.schemeId, '0' + obs.schemeId]) {
      const rdb = await getText(
        `https://waterservices.usgs.gov/nwis/site/?format=rdb&sites=${site}&siteStatus=all`,
      ).catch(() => '')
      const row = rdb.split('\n').find((l) => l.startsWith('USGS'))
      if (row) {
        const c = row.split('\t')
        s.lat = Number(c[4])
        s.lon = Number(c[5])
        s.usgsId = site
        break
      }
    }
  }

  // MLLW -> NAVD offset from the dual-datum forecast files themselves
  const [mllwCsv, navdCsv] = await Promise.all([
    getText(`${DATA}/${code}_2018_f36_MLLW.csv`).catch(() => null),
    getText(`${DATA}/${code}_2018_f36_NAVD.csv`).catch(() => null),
  ])
  const firstVal = (csv) => {
    for (const line of (csv ?? '').split('\n').slice(1)) {
      const v = Number(line.split(',')[1])
      if (Number.isFinite(v)) return v
    }
    return null
  }
  const vm = firstVal(mllwCsv)
  const vn = firstVal(navdCsv)
  // a level expressed in feet-MLLW minus the same level in feet-NAVD88
  if (vm != null && vn != null) s.mllwMinusNavd = round2(vm - vn)

  if (thr) {
    s.floodLevels = {
      MLLW: {
        action: round2(thr.action),
        minor: round2(thr.minor),
        moderate: round2(thr.moderate),
        major: round2(thr.major),
        record: round2(thr.record),
      },
    }
    if (s.mllwMinusNavd != null) {
      s.floodLevels.NAVD = Object.fromEntries(
        Object.entries(s.floodLevels.MLLW).map(([k, v]) => [
          k,
          v == null ? null : round2(v - s.mllwMinusNavd),
        ]),
      )
    }
  }
  return s
})

// ---------- NOAA mdapi: HAT/MHHW + authoritative flood levels ----------
await mapLimit(
  stations.filter((s) => s.noaaId && /^\d{7}$/.test(s.noaaId)),
  4,
  async (s) => {
    const base = `https://api.tidesandcurrents.noaa.gov/mdapi/prod/webapi/stations/${s.noaaId}`
    const [datums, floods] = await Promise.all([
      getJson(`${base}/datums.json?units=english`),
      getJson(`${base}/floodlevels.json?units=english`),
    ])
    if (!datums?.datums) return
    const d = Object.fromEntries(datums.datums.map((x) => [x.name, x.value]))
    if (d.MLLW == null) return
    s.datums = {
      MLLW: { MHHW: round2(d.MHHW - d.MLLW), HAT: round2(d.HAT - d.MLLW) },
    }
    if (d.NAVD88 != null) s.mllwMinusNavd = round2(d.NAVD88 - d.MLLW)
    if (floods?.nws_minor != null || floods?.nos_minor != null) {
      const lv = {
        action: floods.action ?? null,
        minor: floods.nws_minor ?? floods.nos_minor,
        moderate: floods.nws_moderate ?? floods.nos_moderate,
        major: floods.nws_major ?? floods.nos_major,
        record: s.floodLevels?.MLLW?.record ?? null,
      }
      s.floodLevels = {
        MLLW: Object.fromEntries(
          Object.entries(lv).map(([k, v]) => [
            k,
            k === 'record' ? v : v == null ? null : round2(v - d.MLLW),
          ]),
        ),
      }
    }
    if (s.mllwMinusNavd != null) {
      if (s.floodLevels) {
        s.floodLevels.NAVD = Object.fromEntries(
          Object.entries(s.floodLevels.MLLW).map(([k, v]) => [
            k,
            v == null ? null : round2(v - s.mllwMinusNavd),
          ]),
        )
      }
      if (s.datums) {
        s.datums.NAVD = Object.fromEntries(
          Object.entries(s.datums.MLLW).map(([k, v]) => [
            k,
            v == null ? null : round2(v - s.mllwMinusNavd),
          ]),
        )
      }
    }
  },
)

// ---------- jurisdiction backfill: locality from coordinates ----------
// the VIMS webmap only names a locality for stations with flood thresholds;
// for the rest (mostly USGS gauges) look up the census county. Works for
// over-water gauges too — census blocks extend over territorial water.
await mapLimit(
  stations.filter((s) => !s.jurisdiction && s.lat != null),
  4,
  async (s) => {
    const j = await getJson(
      `https://geo.fcc.gov/api/census/block/find?latitude=${s.lat}&longitude=${s.lon}&format=json`,
    )
    const county = j?.County?.name
    if (!county) return
    // match the VIMS style: "Hampton city" -> "City of Hampton"
    s.jurisdiction = /\bcity$/i.test(county)
      ? `City of ${county.replace(/\s+city$/i, '')}`
      : county
  },
)

stations.sort((a, b) => a.name.localeCompare(b.name))
await writeFile(
  new URL('../src/data/stations.json', import.meta.url),
  JSON.stringify(stations, null, 1),
)

const n = (pred) => stations.filter(pred).length
console.log(
  `wrote ${stations.length} stations | coords: ${n((s) => s.lat != null)} | ` +
    `flood thresholds: ${n((s) => s.floodLevels)} | NAVD offset: ${n((s) => s.mllwMinusNavd != null)} | ` +
    `HAT: ${n((s) => s.datums?.MLLW?.HAT != null)}`,
)
for (const s of stations.filter((s) => s.lat == null)) console.warn('NO COORDS:', s.code, s.name)
