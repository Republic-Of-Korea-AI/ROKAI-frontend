// Memory only: never persist private posts or share them across server-side render requests.
export const BOARD_CACHE_TTL = 30_000
const entries = new Map<string, { value: unknown; expires: number }>()
let identity: string | null = null
let generation = 0
export const boardCacheGeneration = () => generation
export function clearBoardCache() {
  generation++
  entries.clear()
}
export function resetBoardCache() {
  identity = null
  clearBoardCache()
}
export function identifyBoardCache(user: { id: string; role?: string } | null) {
  const next = user ? `${user.id}:${user.role || ''}` : 'guest'
  if (identity !== next) {
    clearBoardCache()
    identity = next
  }
}
export function boardPath(path: string) {
  return (
    /^\/posts\/(friends|interests)\/preview(?:\?|$)/.test(path) ||
    /^\/posts(?:\?|$|\/[^/?]+(?:\?|$))/.test(path) ||
    /^\/profiles\/[^/]+\/posts(?:\?|$)/.test(path)
  )
}
export function readBoardCache<T>(path: string): T | undefined {
  if (typeof window === 'undefined' || identity === null) return
  const entry = entries.get(path)
  if (!entry) return
  if (entry.expires <= Date.now()) {
    entries.delete(path)
    return
  }
  entries.delete(path)
  entries.set(path, entry)
  return entry.value as T
}
export function writeBoardCache(path: string, value: unknown, expectedGeneration: number) {
  if (typeof window === 'undefined' || identity === null || generation !== expectedGeneration)
    return
  entries.set(path, { value, expires: Date.now() + BOARD_CACHE_TTL })
  if (entries.size > 100) entries.delete(entries.keys().next().value!)
}
export function invalidateBoardWrite(path: string) {
  if (/^\/(posts|profiles|admin|auth\/interests|auth\/profile)(?:\/|$)/.test(path))
    clearBoardCache()
}
