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
    throw new ApiError(
      response.status,
      body.code || 'REQUEST_FAILED',
      body.message || '요청을 처리하지 못했습니다. 다시 시도해 주세요.',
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
      // 로그인·로그아웃으로 교체되는 서버 세션의 CSRF 토큰을 매 요청마다 받습니다.
      const csrf = await responseData<{ headerName: string; token: string }>(
        await fetch('/api/auth/csrf', { credentials: 'include', cache: 'no-store' }),
      )
      headers[csrf.headerName] = csrf.token
    }
    if (options.body !== undefined) headers['Content-Type'] = 'application/json'
    return await responseData<T>(
      await fetch(`/api${path}`, {
        method,
        headers,
        credentials: 'include',
        cache: 'no-store',
        body: options.body === undefined ? undefined : JSON.stringify(options.body),
      }),
    )
  } catch (error) {
    if (error instanceof ApiError) throw error
    throw new Error('서버에 연결할 수 없습니다. 잠시 후 다시 시도해 주세요.')
  }
}
