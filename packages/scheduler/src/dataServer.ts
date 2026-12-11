// A small HTTP server for /data/* (F14), run by the worker process. Vercel
// functions cannot hold a Postgres pool or run pg-boss, so the data endpoints
// live next to the worker.
import { createServer, type Server } from 'node:http';
import type { SystemDb } from '@broke-agent/db/pg';
import { handleDataApi, type Paywall } from '@broke-agent/research';

export function serveDataApi(db: SystemDb, port: number, paywall?: Paywall): Server {
  const server = createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', 'http://localhost');
    const out = url.pathname === '/health'
      ? { status: 200, body: { ok: true } }
      : await handleDataApi(db, req.method ?? 'GET', url.pathname, url.searchParams, { paywall });
    res.writeHead(out.status, { 'content-type': 'application/json' });
    res.end(JSON.stringify(out.body));
  });
  // 0.0.0.0 is required by hosts that scan for a public port (Render free web services).
  server.listen(port, '0.0.0.0');
  return server;
}
