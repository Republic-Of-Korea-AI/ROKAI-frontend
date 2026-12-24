// Pages calls the API subdomain directly; local/Node hosting keeps its same-origin proxy.
const origin = (import.meta.env.VITE_API_ORIGIN || '').replace(/\/+$/, '')

export function backendUrl(path: string): string {
  if (!/^\/(api(?:\/|\?|$)|oauth2\/)/.test(path)) {
    throw new Error('Expected a backend API or login path')
  }
  return origin + path
}

export function mediaUrl(value: string): string {
  return value.startsWith('/api/') ? backendUrl(value) : value
}
