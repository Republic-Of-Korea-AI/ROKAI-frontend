import { backendUrl } from './backend'
import { timed } from './performance'
import {
  boardPath,
  readBoardCache,
  writeBoardCache,
  boardCacheGeneration,
  identifyBoardCache,
  resetBoardCache,
  invalidateBoardWrite,
} from './boardCache'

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
      resetSessionRequests()
      sessionChannel?.postMessage('invalid')
      if (typeof window !== 'undefined') window.dispatchEvent(new Event('rokai-session-invalid'))
    }
    const setupMessage =
      import.meta.env.DEV && body.code === 'DATABASE_SCHEMA_MISSING'
        ? 'Neon DB 구조를 업데이트해 주세요. 기존 DB는 미적용된 sql/002~013 마이그레이션을 순서대로 실행해 주세요. 신규 DB 설정은 백엔드 README를 확인해 주세요.'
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

type Csrf = { headerName: string; token: string }
let sessionGeneration = 0
let csrfRequest: Promise<Csrf> | undefined
const reads = new Map<string, Promise<unknown>>()
const sessionChannel =
  typeof window !== 'undefined' && typeof BroadcastChannel !== 'undefined'
    ? new BroadcastChannel('rokai-session-invalid')
    : null
if (sessionChannel)
  sessionChannel.onmessage = () => {
    resetSessionRequests()
    window.dispatchEvent(new Event('rokai-session-invalid'))
  }
function resetSessionRequests() {
  sessionGeneration++
  csrfRequest = undefined
  reads.clear()
  resetBoardCache()
}
if (typeof window !== 'undefined')
  window.addEventListener('rokai-session-invalid', resetSessionRequests)

function csrf(): Promise<Csrf> {
  const request = () =>
    timed('csrf', async () =>
      responseData<Csrf>(
        await fetch(backendUrl('/api/auth/csrf'), { credentials: 'include', cache: 'no-store' }),
      ),
    )
  // Never share a visitor's token or requests between SSR requests.
  if (typeof window === 'undefined') return request()
  if (!csrfRequest) {
    const pending = request()
    csrfRequest = pending
    void pending.catch(() => {
      if (csrfRequest === pending) csrfRequest = undefined
    })
  }
  return csrfRequest
}

export function api<T>(
  path: string,
  options: {
    method?: string
    body?: unknown
    cache?: 'board' | 'reload'
    isCurrent?: () => boolean
  } = {},
): Promise<T> {
  const method = (options.method || 'GET').toUpperCase()
  const read = method === 'GET' || method === 'HEAD'
  const browser = typeof window !== 'undefined'
  const cacheable = method === 'GET' && boardPath(path) && !!options.cache
  if (cacheable && options.cache !== 'reload') {
    const cached = readBoardCache<T>(path)
    if (cached !== undefined) return Promise.resolve(cached)
  }
  const cacheGeneration = boardCacheGeneration()
  const sessionVersion = sessionGeneration
  const key = `${method}:${path}`
  if (read && browser && reads.has(key)) return reads.get(key) as Promise<T>
  if (!read) {
    reads.clear()
    invalidateBoardWrite(path)
  }
  const request = timed(
    path.startsWith('/posts')
      ? `posts:${method}`
      : path === '/attachments'
        ? `attachments:${method}`
        : `api:${method}`,
    async () => {
      try {
        let tokenRequest = read ? undefined : csrf()
        const send = async () => {
          const headers: Record<string, string> = {}
          if (tokenRequest) {
            const token = await tokenRequest
            headers[token.headerName] = token.token
          }
          if ((!read && sessionVersion !== sessionGeneration) || options.isCurrent?.() === false)
            throw new Error('로그인 상태가 변경되어 요청을 취소했습니다.')
          const multipart = options.body instanceof FormData
          if (options.body !== undefined && !multipart) headers['Content-Type'] = 'application/json'
          return fetch(backendUrl(`/api${path}`), {
            method,
            headers,
            credentials: 'include',
            cache: 'no-store',
            body: multipart
              ? (options.body as FormData)
              : options.body === undefined
                ? undefined
                : JSON.stringify(options.body),
          })
        }
        let response = await send()
        // Retry only a rejection from Spring's CSRF filter, before any controller side effects.
        // Permission errors, network failures and server errors must never replay a write.
        if (
          !read &&
          response.status === 403 &&
          (
            await response
              .clone()
              .json()
              .catch(() => ({}))
          ).code === 'CSRF_INVALID'
        ) {
          if (csrfRequest === tokenRequest) csrfRequest = undefined
          tokenRequest = csrf()
          response = await send()
        }
        const data = await responseData<T>(response)
        if (path === '/auth/me' && browser && sessionVersion === sessionGeneration)
          identifyBoardCache((data as { user: { id: string; role?: string } | null }).user)
        if (path === '/auth/logout') sessionChannel?.postMessage('invalid')
        if (cacheable) writeBoardCache(path, data, cacheGeneration)
        return data
      } catch (error) {
        if (error instanceof ApiError) throw error
        throw new Error('서버에 연결할 수 없습니다. 잠시 후 다시 시도해 주세요.')
      } finally {
        if (!read) {
          reads.clear()
          invalidateBoardWrite(path)
        }
        if (path === '/auth/logout') resetSessionRequests()
      }
    },
  )
  if (read && browser) {
    reads.set(key, request)
    const clear = () => {
      if (reads.get(key) === request) reads.delete(key)
    }
    void request.then(clear, clear)
  }
  return request
}
