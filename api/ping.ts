import { sendError, sendJson, type VercelReq, type VercelRes } from './_lib/respond.js'

/** Tiny health probe with no workspace imports — isolates Vercel function boot issues. */
export default async function handler(_req: VercelReq, res: VercelRes) {
  try {
    sendJson(res, 200, {
      ok: true,
      service: 'broke-agent-ping',
      asOf: new Date().toISOString(),
    })
  } catch (err) {
    sendError(res, err)
  }
}
