import type { Comment } from '../types'

/** The API supplies chronological comments. Keep replies with their root in linear time.
 * Missing/deleted parents fall back to standalone comments so no reply is hidden. */
export function commentThreads(comments: Comment[]) {
  const roots = new Set(
    comments.filter((comment) => !comment.parentId).map((comment) => comment.id),
  )
  const replies = new Map<string, Comment[]>()
  const topLevel: Comment[] = []
  for (const comment of comments) {
    if (comment.parentId && roots.has(comment.parentId)) {
      const group = replies.get(comment.parentId) || []
      group.push(comment)
      replies.set(comment.parentId, group)
    } else topLevel.push(comment)
  }
  return topLevel.map((comment) => ({ comment, replies: replies.get(comment.id) || [] }))
}
