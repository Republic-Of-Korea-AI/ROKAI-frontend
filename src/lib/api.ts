export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message)
  }
}

async function responseData<T>(response: Response): Promise<T> {
  if (!response.ok) {
    const body = await response.json().catch(() => ({}))
    if (response.status === 401 || body.code === 'ACCOUNT_BANNED') {
      window.dispatchEvent(new Event('rokai-session-invalid'))
    }
    const setupMessage =
      import.meta.env.DEV && body.code === 'DATABASE_SCHEMA_MISSING'
        ? 'Neon DB 구조를 업데이트해 주세요. 신규 DB는 sql/001_initial_schema.sql과 sql/004_ai_news.sql 및 sql/005_member_interests.sql, sql/006_notifications.sql, sql/007_social_profiles.sql, 기존 DB는 미적용된 sql/002~007 마이그레이션을 순서대로 실행해 주세요.'
        : ''
    throw new ApiError(
      response.status,
      body.code || 'REQUEST_FAILED',
      setupMessage ||
        body.message ||
        (response.status >= 500
          ? '서버가 요청을 처리하지 못했습니다. 잠시 후 다시 시도해 주세요.'
          : '요청을 처리하지 못했습니다. 다시 시도해 주세요.'),
    )
  }
  if (response.status === 204) return undefined as T
  return response.json() as Promise<T>
}

export async function api<T>(
  path: string,
  options: { method?: string; body?: unknown } = {},
): Promise<T> {
  const method = options.method || 'GET'
  const headers: Record<string, string> = {}
  try {
    if (method !== 'GET') {
      // JWT 쿠키 인증에서도 CSRF 보호가 필요합니다. 마스킹 토큰을 매 요청마다 받습니다.
      const csrf = await responseData<{ headerName: string; token: string }>(
        await fetch('/api/auth/csrf', { credentials: 'include', cache: 'no-store' }),
      )
      headers[csrf.headerName] = csrf.token
    }
    const multipart = options.body instanceof FormData
    if (options.body !== undefined && !multipart) headers['Content-Type'] = 'application/json'
    return await responseData<T>(
      await fetch(`/api${path}`, {
        method,
        headers,
        credentials: 'include',
        cache: 'no-store',
        body: multipart
          ? (options.body as FormData)
          : options.body === undefined
            ? undefined
            : JSON.stringify(options.body),
      }),
    )
  } catch (error) {
    if (error instanceof ApiError) throw error
    throw new Error('서버에 연결할 수 없습니다. 잠시 후 다시 시도해 주세요.')
  }
}
