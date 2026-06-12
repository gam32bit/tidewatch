import type { Severity } from '../data/severity'

// literal values for ECharts/Leaflet; keep in sync with the CSS variables in styles.css
export const SEVERITY_COLOR: Record<Severity, string> = {
  unavailable: '#8a8678',
  normal: '#2f7a55',
  elevated: '#b08714',
  action: '#d99a27',
  minor: '#c96f24',
  moderate: '#b13d3d',
  major: '#8c4a98',
}

export const INK = '#16324a'
export const INK_SOFT = '#46607a'
export const WATER = '#2d6e8d'
export const TIDE = '#7d8fa3'
export const RULE = '#d8cdb4'
export const PAPER = '#fffdf6'
