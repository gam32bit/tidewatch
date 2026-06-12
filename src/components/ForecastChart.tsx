import { useEffect, useMemo, useRef } from 'react'
import { echarts } from '../lib/echarts'
import type {
  EChartsOption,
  ECharts,
  MarkAreaComponentOption,
  MarkLineComponentOption,
  SeriesOption,
} from '../lib/echarts'
import type { Assessment } from '../data/severity'
import type { Datum, ForecastPoint, ObsPoint, Station } from '../data/types'
import { INK, INK_SOFT, RULE, SEVERITY_COLOR, TIDE, WATER } from '../lib/colors'
import { fmtAxisTick, fmtFull } from '../lib/time'

export type Range = 'f36' | '3d' | '30d'

interface Props {
  station: Station
  datum: Datum
  range: Range
  forecast: ForecastPoint[] | null
  obs: ObsPoint[] | null
  assessment: Assessment | null
  /** timestamp captured when the data was loaded (avoids impure Date.now in render) */
  now: number
}

const DATUM_AXIS: Record<Datum, string> = {
  MLLW: 'feet above MLLW (avg. lowest tide)',
  NAVD: 'feet above NAVD88 (land reference)',
}

const r1 = (v: number) => Math.round(v * 10) / 10

export default function ForecastChart({
  station,
  datum,
  range,
  forecast,
  obs,
  assessment,
  now,
}: Props) {
  const el = useRef<HTMLDivElement>(null)
  const chart = useRef<ECharts | null>(null)

  const option = useMemo<EChartsOption | null>(() => {
    if (!forecast && !obs) return null

    const obsStart = range === 'f36' ? now - 18 * 3600_000 : -Infinity
    const obsData = (obs ?? [])
      .filter((p) => p.t >= obsStart)
      .map((p) => [p.t, p.ft] as [number, number])
    const fc = forecast ?? []
    const totalData = fc.filter((p) => p.total != null).map((p) => [p.t, p.total!] as [number, number])
    const tideData = fc.filter((p) => p.tide != null).map((p) => [p.t, p.tide!] as [number, number])
    const byTime = new Map(fc.map((p) => [p.t, p]))

    const values = [...obsData, ...totalData, ...tideData].map((d) => d[1])
    if (values.length === 0) return null
    let dataMax = Math.max(...values)
    const dataMin = Math.min(...values)

    const levels = station.floodLevels?.[datum]
    const hat = station.datums?.[datum]?.HAT ?? null
    // keep the minor-flood line in view even on calm days: the gap between the
    // forecast and that line is itself the answer to "how close to flooding?"
    if (levels?.minor != null) dataMax = Math.max(dataMax, levels.minor + 0.4)
    if (hat != null) dataMax = Math.max(dataMax, hat + 0.2)
    const yMax = Math.ceil((dataMax + 0.3) * 2) / 2
    const yMin = Math.floor(Math.min(dataMin - 0.3, datum === 'MLLW' ? 0 : dataMin - 0.3) * 2) / 2

    const bands: NonNullable<MarkAreaComponentOption['data']> = []
    const lines: NonNullable<MarkLineComponentOption['data']> = []
    if (levels) {
      type StepKey = 'action' | 'minor' | 'moderate' | 'major'
      const stepDefs: [StepKey, number | null, string][] = [
        ['action', levels.action, 'Near-flood (action) stage'],
        ['minor', levels.minor, 'Minor flooding'],
        ['moderate', levels.moderate, 'Moderate flooding'],
        ['major', levels.major, 'Major flooding'],
      ]
      const steps = stepDefs.filter(
        (s): s is [StepKey, number, string] => s[1] != null && s[1] < yMax,
      )
      for (let i = 0; i < steps.length; i++) {
        const [key, from, label] = steps[i]
        const to = i + 1 < steps.length ? steps[i + 1][1] : yMax
        bands.push([
          { yAxis: from, itemStyle: { color: SEVERITY_COLOR[key], opacity: 0.1 + 0.02 * i } },
          { yAxis: to },
        ])
        lines.push({
          yAxis: from,
          lineStyle: { color: SEVERITY_COLOR[key], type: 'dashed', width: 1.3 },
          label: {
            // left side: the peak pin lives at the forecast peak, usually
            // near the right edge and right at these levels when it matters
            formatter: `${label} · ${r1(from)} ft`,
            position: 'insideStartTop',
            color: SEVERITY_COLOR[key],
            fontSize: 11,
            fontWeight: 'bold',
          },
        })
      }
    }
    if (hat != null && (!levels || levels.minor == null)) {
      lines.push({
        yAxis: hat,
        lineStyle: { color: INK_SOFT, type: 'dotted', width: 1.3 },
        label: {
          formatter: `Highest astronomical tide · ${r1(hat)} ft`,
          position: 'insideStartTop',
          color: INK_SOFT,
          fontSize: 11,
        },
      })
    }
    // "now" marker
    lines.push({
      xAxis: now,
      lineStyle: { color: INK_SOFT, type: 'solid', width: 1 },
      label: { formatter: 'Now', position: 'insideEndTop', color: INK_SOFT, fontSize: 11 },
    })

    const tMin = Math.min(obsData[0]?.[0] ?? Infinity, totalData[0]?.[0] ?? Infinity)
    const tMax = Math.max(
      obsData[obsData.length - 1]?.[0] ?? -Infinity,
      totalData[totalData.length - 1]?.[0] ?? -Infinity,
    )
    const span = tMax - tMin

    const series: SeriesOption[] = [
      {
        name: 'Normal tide (predicted)',
        type: 'line',
        data: tideData,
        showSymbol: false,
        lineStyle: { color: TIDE, width: 1.6, type: [5, 4] },
        itemStyle: { color: TIDE },
        z: 3,
      },
      {
        name: 'Observed water level',
        type: 'line',
        data: obsData,
        showSymbol: false,
        lineStyle: { color: INK, width: 2 },
        itemStyle: { color: INK },
        z: 4,
      },
      {
        name: 'VIMS forecast',
        type: 'line',
        data: totalData,
        showSymbol: false,
        lineStyle: { color: WATER, width: 3 },
        itemStyle: { color: WATER },
        z: 5,
        markArea: { silent: true, data: bands },
        markLine: { silent: true, symbol: 'none', data: lines },
        markPoint:
          assessment?.peak && range !== '30d'
            ? {
                symbol: 'pin',
                symbolSize: 44,
                itemStyle: { color: SEVERITY_COLOR[assessment.severity] },
                label: {
                  formatter: `${assessment.peak.ft.toFixed(1)}′`,
                  color: '#fffdf6',
                  fontWeight: 'bold',
                  fontSize: 11,
                },
                data: [{ name: 'Peak', coord: [assessment.peak.t, assessment.peak.ft] }],
              }
            : undefined,
      },
    ]

    return {
      animationDuration: 350,
      series,
      grid: { left: 48, right: 18, top: 26, bottom: range === '30d' ? 80 : 58, containLabel: false },
      legend: {
        bottom: 0,
        icon: 'roundRect',
        itemWidth: 16,
        itemHeight: 4,
        data: [
          {
            // dashed swatch to match the dashed tide line on the chart
            name: 'Normal tide (predicted)',
            icon: 'path://M0,0 h8 v4 h-8 z M12,0 h8 v4 h-8 z M24,0 h8 v4 h-8 z',
          },
          { name: 'Observed water level' },
          { name: 'VIMS forecast' },
        ],
        textStyle: { color: INK, fontSize: 12, fontFamily: 'inherit' },
      },
      xAxis: {
        type: 'time',
        min: tMin,
        max: tMax,
        axisLine: { lineStyle: { color: INK } },
        axisLabel: {
          color: INK_SOFT,
          fontSize: 11,
          hideOverlap: true,
          formatter: (v: number) => fmtAxisTick(v, span),
        },
        splitLine: { show: false },
      },
      yAxis: {
        type: 'value',
        min: yMin,
        max: yMax,
        name: DATUM_AXIS[datum],
        nameLocation: 'middle',
        nameGap: 32,
        nameTextStyle: { color: INK_SOFT, fontSize: 11 },
        axisLabel: { color: INK_SOFT, fontSize: 11 },
        splitLine: { lineStyle: { color: RULE, width: 1 } },
      },
      tooltip: {
        trigger: 'axis',
        backgroundColor: '#fffdf6',
        borderColor: INK,
        textStyle: { color: INK, fontSize: 12 },
        formatter: (params) => {
          const list = (Array.isArray(params) ? params : [params]) as unknown as {
            seriesName?: string
            value: [number, number]
            marker?: string
          }[]
          if (list.length === 0) return ''
          let html = `<b>${fmtFull(list[0].value[0])}</b>`
          for (const p of list) {
            html += `<br/>${p.marker ?? ''}${p.seriesName}: <b>${r1(p.value[1])} ft</b>`
            if (p.seriesName === 'VIMS forecast') {
              const fp = byTime.get(p.value[0])
              if (fp?.tide != null && fp.surge != null) {
                html += `<br/><span style="font-size:11px;color:${INK_SOFT}">= ${r1(fp.tide)} normal tide ${
                  fp.surge >= 0 ? '+' : '−'
                } ${r1(Math.abs(fp.surge))} wind &amp; weather</span>`
              }
            }
          }
          return html
        },
      },
      dataZoom:
        range === '30d'
          ? [
              {
                type: 'slider',
                left: 48,
                right: 18,
                bottom: 24,
                height: 18,
                showDetail: false,
                brushSelect: false,
              },
            ]
          : undefined,
    }
  }, [station, datum, range, forecast, obs, assessment, now])

  useEffect(() => {
    if (!el.current) return
    const c = echarts.init(el.current)
    chart.current = c
    const ro = new ResizeObserver(() => c.resize())
    ro.observe(el.current)
    return () => {
      ro.disconnect()
      c.dispose()
      chart.current = null
    }
  }, [])

  useEffect(() => {
    if (chart.current && option) chart.current.setOption(option, { notMerge: true })
  }, [option])

  const ariaLabel = assessment
    ? `Water level chart for ${station.name}. ${assessment.headline} ${assessment.detail ?? ''}`
    : `Water level chart for ${station.name}.`

  return <div ref={el} className="twd-chart" role="img" aria-label={ariaLabel} />
}
