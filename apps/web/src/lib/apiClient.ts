export class ApiError extends Error {
  status: number
  code?: string
  body: unknown

  constructor(status: number, body: unknown) {
    const message =
      typeof body === 'object' &&
      body &&
      'error' in body &&
      typeof (body as { error: unknown }).error === 'string'
        ? (body as { error: string }).error
        : `api ${status}`
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.body = body
    if (
      typeof body === 'object' &&
      body &&
      'code' in body &&
      typeof (body as { code: unknown }).code === 'string'
    ) {
      this.code = (body as { code: string }).code
    }
  }
}

export async function apiFetch<T>(
  path: string,
  init?: RequestInit,
): Promise<T> {
  const res = await fetch(path, {
    ...init,
    credentials: init?.credentials ?? 'include',
    headers: {
      Accept: 'application/json',
      ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
      ...init?.headers,
    },
  })
  const body = (await res.json().catch(() => ({}))) as T
  if (!res.ok) throw new ApiError(res.status, body)
  return body
}
