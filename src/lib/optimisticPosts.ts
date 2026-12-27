import type { Post } from '../types'
type Change = { apply: (post: Post) => Post }

/** Serialize writes per post, but render every queued intent immediately over confirmed data. */
export class OptimisticPosts {
  private base = new Map<string, Post>()
  private details = new Set<string>()
  private pending = new Map<string, Change[]>()
  private tails = new Map<string, Promise<unknown>>()
  private revisions = new Map<string, number>()
  private epoch = 0
  version = 0
  constructor(private publish: (post: Post) => void) {}
  clear() {
    for (const [id, changes] of this.pending) {
      const post = this.base.get(id)
      if (post && changes.length) this.publish(post)
    }
    this.details.clear()
    this.epoch++
    this.version++
    this.base.clear()
    this.pending.clear()
    this.tails.clear()
    this.revisions.clear()
  }
  remember(post: Post, requestVersion = this.version, detail = true): Post {
    if (!detail && this.details.has(post.id) && this.base.has(post.id))
      post = { ...post, comments: this.base.get(post.id)!.comments }
    if (detail) this.details.add(post.id)
    if (
      !this.base.has(post.id) ||
      (!this.pending.get(post.id)?.length && (this.revisions.get(post.id) || 0) <= requestVersion)
    )
      this.base.set(post.id, post)
    return this.current(post.id)!
  }
  current(id: string): Post | undefined {
    const post = this.base.get(id)
    return post && (this.pending.get(id) || []).reduce((value, change) => change.apply(value), post)
  }
  run(post: Post, apply: Change['apply'], send: () => Promise<Post>): Promise<Post> {
    this.remember(post)
    const id = post.id,
      epoch = this.epoch,
      change = { apply }
    this.pending.set(id, [...(this.pending.get(id) || []), change])
    this.revisions.set(id, ++this.version)
    this.publish(this.current(id)!)
    const previous = this.tails.get(id) || Promise.resolve()
    const result = previous
      .catch(() => {})
      .then(async () => {
        if (epoch !== this.epoch) throw new Error('로그인 상태가 변경되었습니다.')
        try {
          const saved = await send()
          if (epoch === this.epoch) this.base.set(id, saved)
          return saved
        } finally {
          if (epoch === this.epoch) {
            this.pending.set(
              id,
              (this.pending.get(id) || []).filter((item) => item !== change),
            )
            this.revisions.set(id, ++this.version)
            this.publish(this.current(id)!)
          }
        }
      })
    this.tails.set(id, result)
    const clear = () => {
      if (this.tails.get(id) === result) this.tails.delete(id)
    }
    void result.then(clear, clear)
    return result
  }
}
