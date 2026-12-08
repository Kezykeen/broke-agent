import { handleX402Api } from '../../packages/server/src/x402'
import {
  apiPath,
  bodyText,
  requestUrl,
  sendError,
  sendJson,
  type VercelReq,
  type VercelRes,
} from '../_lib/respond'

/** Production x402 API — status + paidFetch settlement with live market payloads. */
export default async function handler(req: VercelReq, res: VercelRes) {
  try {
    const pathname = apiPath(req, '/api/x402')
    const url = requestUrl(req, pathname)
    const result = await handleX402Api(
      req.method ?? 'GET',
      pathname,
      url.searchParams,
      bodyText(req),
    )
    sendJson(res, result.status, result.body)
  } catch (err) {
    sendError(res, err)
  }
}
