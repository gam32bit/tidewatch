// Serves the embed-test fixture + dist-embed bundle, proxying /twdata to VIMS.
// This is also the minimal example of "any tiny proxy" a deployment needs
// until web4.vims.edu serves CORS headers.
// Run: node scripts/serve-embed.mjs   then open http://localhost:5190/embed-test.html

import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'

const PORT = 5190
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' }

createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`)
  try {
    if (url.pathname.startsWith('/twdata/')) {
      const upstream = await fetch(
        `https://web4.vims.edu/physical/tidewatch/${url.pathname.slice(8)}`,
      )
      res.writeHead(upstream.status, { 'content-type': 'text/csv' })
      res.end(Buffer.from(await upstream.arrayBuffer()))
      return
    }
    const path = url.pathname === '/' ? '/embed-test.html' : url.pathname
    const file = path.startsWith('/dist-embed/')
      ? new URL(`..${path}`, import.meta.url)
      : new URL(`../test${path}`, import.meta.url)
    const body = await readFile(file)
    res.writeHead(200, { 'content-type': MIME[path.slice(path.lastIndexOf('.'))] ?? 'text/plain' })
    res.end(body)
  } catch {
    res.writeHead(404)
    res.end('not found')
  }
}).listen(PORT, () => console.log(`http://localhost:${PORT}/embed-test.html`))
