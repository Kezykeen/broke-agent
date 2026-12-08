import { handleBookStateApi } from '../../packages/server/src/bookState'
import {
  apiPath,
  bodyText,
  headerMap,
  requestUrl,
  sendError,
  sendJson,
  type VercelReq,
  type VercelRes,
} from '../_lib/respond'

/** Durable book state on Vercel — /api/book/state + /api/book/budget/deposit */
export default async function handler(req: VercelReq, res: VercelRes) {
  try {
    const pathname = apiPath(req, '/api/book')
    const url = requestUrl(req, pathname)
    const result = await handleBookStateApi(
      req.method ?? 'GET',
      pathname,
      url.searchParams,
      bodyText(req),
      headerMap(req),
    )
    if (!result) {
      sendJson(res, 404, { error: `unknown book route ${pathname}` })
      return
    }
    sendJson(res, result.status, result.body)
  } catch (err) {
    sendError(res, err)
  }
}
