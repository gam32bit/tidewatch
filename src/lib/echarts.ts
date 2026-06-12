// Modular ECharts registration — keeps only what the dashboard uses,
// roughly halving the embed bundle vs `import * as echarts from 'echarts'`.
import * as echarts from 'echarts/core'
import { LineChart } from 'echarts/charts'
import {
  DataZoomComponent,
  GridComponent,
  LegendComponent,
  MarkAreaComponent,
  MarkLineComponent,
  MarkPointComponent,
  TooltipComponent,
  VisualMapComponent,
} from 'echarts/components'
import { CanvasRenderer } from 'echarts/renderers'

echarts.use([
  LineChart,
  GridComponent,
  TooltipComponent,
  LegendComponent,
  MarkLineComponent,
  MarkAreaComponent,
  MarkPointComponent,
  DataZoomComponent,
  VisualMapComponent,
  CanvasRenderer,
])

export { echarts }
// type-only imports are erased at build time and add no bundle weight
export type { EChartsOption, ECharts, MarkAreaComponentOption, MarkLineComponentOption, SeriesOption } from 'echarts'
