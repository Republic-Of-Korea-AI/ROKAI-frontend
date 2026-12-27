import type { Post } from '../types'
type Change = { apply: (post: Post) => Post }
type Deferred = {
  change: Change
  send: () => Promise<Post>
  timer: ReturnType<typeof setTimeout>
  promise: Promise<Post>
  resolve: (post: Post) => void
  reject: (error: unknown) => void
}
export const REACTION_DELAY = 5000

/** Serialize writes per post, but render every queued intent immediately over confirmed data. */
export class OptimisticPosts {
  private base = new Map<string, Post>()
  private details = new Set<string>()
  private pending = new Map<string, Change[]>()
  private tails = new Map<string, Promise<unknown>>()
  private revisions = new Map<string, number>()
  private deferred = new Map<string, Deferred>()
  private epoch = 0
  get hasPending() {
    return [...this.pending.values()].some((changes) => changes.length > 0)
  }
  pendingValues(): Post[] {
    return [...this.pending]
      .filter(([, changes]) => changes.length > 0)
      .map(([id]) => this.current(id)!)
  }
  version = 0
  constructor(private publish: (post: Post) => void) {}
  clear(notify = true) {
    for (const entry of this.deferred.values()) {
      clearTimeout(entry.timer)
      entry.reject(new Error('로그인 상태가 변경되었습니다.'))
    }
    this.deferred.clear()
    for (const [id, changes] of this.pending) {
      const post = this.base.get(id)
      if (notify && post && changes.length) this.publish(post)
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

  /** One mutable optimistic intent per reaction until the last click has been idle for 5s.
   * Waiting intents do not block comments; actual writes remain serialized per post. */
  reaction(
    post: Post,
    kind: 'liked' | 'saved',
    send: (enabled: boolean) => Promise<Post>,
  ): Promise<Post> {
    this.remember(post)
    const id = post.id,
      key = `${id}:${kind}`
    const enabled = !this.current(id)![kind]
    const apply = (value: Post): Post => ({
      ...value,
      [kind]: enabled,
      likes:
        kind === 'liked'
          ? Math.max(0, value.likes + (enabled === !!value.liked ? 0 : enabled ? 1 : -1))
          : value.likes,
    })
    const commit = () => {
      const confirmed = this.base.get(id)!
      return !!confirmed[kind] === enabled ? Promise.resolve(confirmed) : send(enabled)
    }
    let entry = this.deferred.get(key)
    if (entry) {
      clearTimeout(entry.timer)
      entry.change.apply = apply
      entry.send = commit
    } else {
      let resolve!: Deferred['resolve'], reject!: Deferred['reject']
      const promise = new Promise<Post>((yes, no) => {
        resolve = yes
        reject = no
      })
      entry = { change: { apply }, send: commit, promise, resolve, reject, timer: undefined! }
      this.deferred.set(key, entry)
      this.pending.set(id, [...(this.pending.get(id) || []), entry.change])
    }
    const current = entry
    current.timer = setTimeout(() => {
      this.deferred.delete(key)
      void this.enqueue(id, current.change, current.send).then(current.resolve, current.reject)
    }, REACTION_DELAY)
    this.revisions.set(id, ++this.version)
    this.publish(this.current(id)!)
    return current.promise
  }
  run(post: Post, apply: Change['apply'], send: () => Promise<Post>): Promise<Post> {
    this.remember(post)
    const id = post.id,
      change = { apply }
    this.pending.set(id, [...(this.pending.get(id) || []), change])
    this.revisions.set(id, ++this.version)
    this.publish(this.current(id)!)
    return this.enqueue(id, change, send)
  }
  private enqueue(id: string, change: Change, send: () => Promise<Post>): Promise<Post> {
    const epoch = this.epoch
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
