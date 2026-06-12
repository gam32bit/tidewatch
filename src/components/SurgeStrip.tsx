import { useEffect, useMemo, useRef } from 'react'
import { echarts } from '../lib/echarts'
import type { EChartsOption, ECharts } from '../lib/echarts'
import type { ForecastPoint } from '../data/types'
import { INK_SOFT, RULE, WATER } from '../lib/colors'
import { fmtAxisTick, fmtFull } from '../lib/time'

const AMBER = '#b08714'

/** Small companion chart isolating the weather's contribution (`anom`). */
export default function SurgeStrip({ forecast, now }: { forecast: ForecastPoint[]; now: number }) {
  const el = useRef<HTMLDivElement>(null)
  const chart = useRef<ECharts | null>(null)

  const option = useMemo<EChartsOption | null>(() => {
    const data = forecast.filter((p) => p.surge != null).map((p) => [p.t, p.surge!] as [number, number])
    if (data.length === 0) return null
    const span = data[data.length - 1][0] - data[0][0]
    const maxAbs = Math.max(0.5, ...data.map((d) => Math.abs(d[1])))
    return {
      animationDuration: 350,
      grid: { left: 48, right: 18, top: 8, bottom: 20 },
      xAxis: {
        type: 'time',
        min: data[0][0],
        max: data[data.length - 1][0],
        axisLine: { lineStyle: { color: RULE } },
        axisLabel: {
          color: INK_SOFT,
          fontSize: 10,
          hideOverlap: true,
          formatter: (v: number) => fmtAxisTick(v, span),
        },
        splitLine: { show: false },
      },
      yAxis: {
        type: 'value',
        min: -Math.ceil(maxAbs * 2) / 2,
        max: Math.ceil(maxAbs * 2) / 2,
        name: 'ft',
        nameLocation: 'middle',
        nameGap: 30,
        nameTextStyle: { color: INK_SOFT, fontSize: 10 },
        axisLabel: { color: INK_SOFT, fontSize: 10 },
        splitLine: { lineStyle: { color: RULE } },
        splitNumber: 2,
      },
      visualMap: {
        show: false,
        // pieces must be bounded or ECharts' line-gradient pass produces
        // undefined stops and throws in getVisualGradient
        pieces: [
          { gt: 0, lte: 99, color: AMBER },
          { gte: -99, lte: 0, color: WATER },
        ],
        dimension: 1,
      },
      series: [
        {
          type: 'line',
          data,
          showSymbol: false,
          lineStyle: { width: 1.6 },
          areaStyle: { opacity: 0.25 },
          markLine: {
            silent: true,
            symbol: 'none',
            data: [
              { yAxis: 0, lineStyle: { color: INK_SOFT, width: 1 }, label: { show: false } },
              {
                xAxis: now,
                lineStyle: { color: INK_SOFT, type: 'solid', width: 1 },
                label: { show: false },
              },
            ],
          },
        },
      ],
      tooltip: {
        trigger: 'axis',
        backgroundColor: '#fffdf6',
        borderColor: INK_SOFT,
        textStyle: { fontSize: 12 },
        formatter: (params) => {
          const p = (Array.isArray(params) ? params[0] : params) as unknown as {
            value: [number, number]
          }
          const v = p.value[1]
          return `<b>${fmtFull(p.value[0])}</b><br/>Wind &amp; weather ${
            v >= 0 ? 'adding' : 'subtracting'
          } <b>${Math.abs(Math.round(v * 10) / 10)} ft</b>`
        },
      },
    }
  }, [forecast, now])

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

  if (!option) return null
  return (
    <div>
      <p className="twd-surge-caption">
        The storm-surge part alone: how much wind and air pressure are pushing water above (amber)
        or below (blue) the normal tide.
      </p>
      <div
        ref={el}
        className="twd-surge-chart"
        role="img"
        aria-label="Chart of the weather-driven surge component of the forecast"
      />
    </div>
  )
}
