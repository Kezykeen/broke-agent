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

/** Research signals — /api/research/signals */
export default async function handler(req: VercelReq, res: VercelRes) {
  try {
    const { handleInsightsApi } = await import(
      '../../packages/server/src/news.js'
    )
    const pathname = apiPath(req, '/api/research')
    const url = requestUrl(req, pathname)
    const result = await handleInsightsApi(
      req.method ?? 'GET',
      pathname,
      url.searchParams,
      bodyText(req),
      headerMap(req),
    )
    if (!result) {
      sendJson(res, 404, { error: `unknown research route ${pathname}` })
      return
    }
    sendJson(res, result.status, result.body)
  } catch (err) {
    sendError(res, err)
  }
}
