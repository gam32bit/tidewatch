import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Two build modes:
//  - default: standalone page (index.html)
//  - EMBED=1: single IIFE bundle that mounts into #tidewatch-dashboard,
//    for embedding in a Cascade CMS page via a <script> include
const embed = process.env.EMBED === '1'

export default defineConfig({
  plugins: [react()],
  // lib/IIFE builds don't get this replaced automatically, and React's
  // scheduler reads it at runtime
  define: embed ? { 'process.env.NODE_ENV': JSON.stringify('production') } : undefined,
  server: {
    proxy: {
      // web4.vims.edu serves the Tidewatch CSVs without CORS headers,
      // so the dev server proxies them same-origin
      '/twdata': {
        target: 'https://web4.vims.edu/physical/tidewatch',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/twdata/, ''),
      },
    },
  },
  build: embed
    ? {
        outDir: 'dist-embed',
        lib: {
          entry: 'src/embed.tsx',
          name: 'TidewatchDashboard',
          formats: ['iife'],
          fileName: () => 'tidewatch-dashboard.js',
        },
        rollupOptions: {
          output: { inlineDynamicImports: true },
        },
        cssCodeSplit: false,
      }
    : {},
})
