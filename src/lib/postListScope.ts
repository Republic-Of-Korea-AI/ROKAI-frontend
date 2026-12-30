import { boards } from '../data'
import type { View } from '../types'

// Apply the scope on the server before pagination, not to a global latest-50 page.
export function postListPath(view: View, query = '') {
  if (boards.some((board) => board.id === view)) return `/posts?board=${view}`
  if (['mine', 'comments', 'bookmarks'].includes(view)) return `/posts?collection=${view}`
  if (view === 'search') return `/posts?query=${encodeURIComponent(query)}`
  return '/posts?home=true'
}
