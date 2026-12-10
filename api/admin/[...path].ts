import {
  apiPath,
  bodyText,
  headerMap,
  requestUrl,
  sendError,
  sendJson,
  type VercelReq,
  type VercelRes,
} from '../_lib/respond.js'

/** Admin monitoring (wallet allowlist) — /api/admin */
export default async function handler(req: VercelReq, res: VercelRes) {
  try {
    const { handleAdminApi } = await import(
      '../../packages/server/src/admin.js'
    )
    const pathname = apiPath(req, '/api/admin')
    const url = requestUrl(req, pathname)
    const result = await handleAdminApi(
      req.method ?? 'GET',
      pathname,
      url.searchParams,
      bodyText(req),
      headerMap(req),
    )
    if (!result) {
      sendJson(res, 404, { error: `unknown admin route ${pathname}` })
      return
    }
    sendJson(res, result.status, result.body)
  } catch (err) {
    sendError(res, err)
  }
}
