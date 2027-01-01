import { clearPushDevice } from '../pwa/push'
import { identifyFriendSession } from '../lib/optimisticFriends'
import { useCallback, useEffect, useRef, useState } from 'react'
import { api, ApiError } from '../lib/api'
import { OptimisticPosts } from '../lib/optimisticPosts'
import {
  clearBoardCache,
  writeBoardCache,
  boardCacheGeneration,
  resetBoardCache,
} from '../lib/boardCache'
import type { Attachment, Post, PostInput, ProfileInput, SelfProfile, User } from '../types'
import type { InitialPage } from '../seo/types'
interface ActivityCounts {
  mine: number
  comments: number
  bookmarks: number
}
interface Page {
  posts: Post[]
  total: number
  activity?: ActivityCounts
}

export interface PostSave {
  requestId: string
  postId?: string
  input: PostInput
  attachments: Attachment[]
  snapshot: Post
  original?: Post
  state: 'pending' | 'failed'
  error?: string
}

export function useCommunity(initial?: InitialPage, listPath = '/posts?home=true') {
  const sessionIdentity = useRef<string | undefined>(undefined)
  const sessionRequest = useRef(0)
  const postRequest = useRef(0)
  const listPathRef = useRef(listPath)
  listPathRef.current = listPath
  const [loadedPath, setLoadedPath] = useState(listPath)
  const nextOffset = useRef(initial?.posts.length || 0)
  const moreRequest = useRef(false)
  const activityRequest = useRef(0)
  const [activity, setActivity] = useState<ActivityCounts | null>(null)
  const refreshActivity = useCallback(async () => {
    const request = ++activityRequest.current
    const identity = sessionIdentity.current
    try {
      const value = await api<ActivityCounts>('/posts/activity')
      if (request === activityRequest.current && identity === sessionIdentity.current)
        setActivity(value)
    } catch {
      // Keep the last confirmed counts on transient failures; never display a false zero.
    }
  }, [])
  const popularRequest = useRef(0)
  const [sessionReady, setSessionReady] = useState(false)
  const [user, setUser] = useState<User | null>(null)
  useEffect(() => {
    // Persistence is a device preference; server-side authentication and CSRF still apply.
    if (!user?.id || !/Android|iPhone|iPad|iPod/i.test(navigator.userAgent)) return
    let active = true
    void api('/auth/mobile-session', { method: 'POST', isCurrent: () => active }).catch(() => {
      // A transient enrollment failure must not interrupt existing short-lived access.
      // Google login also establishes the mobile session, and next app launch retries this.
    })
    return () => {
      active = false
    }
  }, [user?.id])
  const [posts, setPosts] = useState<Post[]>(initial?.posts || [])
  const [total, setTotal] = useState(initial?.total || 0)
  const [activePost, setActivePost] = useState<Post | null>(initial?.post || null)
  const [loading, setLoading] = useState(!initial || !!initial.staticShell)
  const [error, setError] = useState(initial?.error || '')
  const [popularPosts, setPopularPosts] = useState<Post[]>(initial?.popularPosts || [])
  const [popularTotal, setPopularTotal] = useState(initial?.popularTotal || 0)
  const [popularLoading, setPopularLoading] = useState(false)
  const [popularError, setPopularError] = useState('')
  const [postSaves, setPostSaves] = useState<PostSave[]>([])
  const [postCooldownNotice, setPostCooldownNotice] = useState('')
  const nextPostAt = useRef(0)
  const saves = useRef(new Map<string, PostSave>())
  const saveEpoch = useRef(0)
  const clearSaves = useCallback(() => {
    saveEpoch.current++
    saves.current.clear()
    nextPostAt.current = 0
    setPostCooldownNotice('')
    setPostSaves([])
  }, [])
  const known = useRef(new Map<string, Post>())
  const publish = useCallback((post: Post) => {
    const before = known.current.get(post.id)
    known.current.set(post.id, post)
    if (before && before.likes >= 10 !== post.likes >= 10)
      setPopularTotal((count) => Math.max(0, count + (post.likes >= 10 ? 1 : -1)))
    setPopularPosts((current) => {
      const next = current.filter((item) => item.id !== post.id)
      if (post.likes >= 10) next.push(post)
      return next.sort(
        (a, b) =>
          b.likes - a.likes || b.createdAt.localeCompare(a.createdAt) || a.id.localeCompare(b.id),
      )
    })
    setActivePost((current) => (current?.id === post.id ? post : current))
    setPosts((current) =>
      current.some((item) => item.id === post.id)
        ? current.map((item) => (item.id === post.id ? post : item))
        : [post, ...current],
    )
  }, [])
  const optimistic = useRef<OptimisticPosts | null>(null)
  if (!optimistic.current) optimistic.current = new OptimisticPosts(publish)
  useEffect(
    () => () => {
      optimistic.current!.clear(false)
      saveEpoch.current++
      saves.current.clear()
    },
    [],
  )
  const remember = useCallback((post: Post, version?: number, detail = true) => {
    const value = optimistic.current!.remember(post, version, detail)
    known.current.set(value.id, value)
    return value
  }, [])
  const upsert = useCallback(
    (post: Post) => {
      const value = remember(post)
      publish(value)
      return value
    },
    [remember, publish],
  )
  const refreshPopular = useCallback(
    async (offset = 0, force = false) => {
      const request = ++popularRequest.current
      const version = optimistic.current!.version
      setPopularLoading(true)
      setPopularError('')
      try {
        const page = await api<Page>(`/posts?popular=true&offset=${offset}`, {
          cache: force ? 'reload' : 'board',
        })
        if (request !== popularRequest.current) return
        const received = page.posts.map((post) => remember(post, version, false))
        const pending = optimistic.current!.pendingValues()
        const values = [
          ...received.filter((post) => !pending.some((item) => item.id === post.id)),
          ...pending,
        ]
          .filter((post) => post.likes >= 10)
          .sort((a, b) => b.likes - a.likes || b.createdAt.localeCompare(a.createdAt))
        setPopularPosts((current) =>
          offset === 0
            ? values
            : [
                ...current,
                ...values.filter((post) => !current.some((item) => item.id === post.id)),
              ],
        )
        if (!optimistic.current!.hasPending) setPopularTotal(page.total)
      } catch (error) {
        if (request === popularRequest.current)
          setPopularError(
            error instanceof Error ? error.message : '인기게시판을 불러오지 못했습니다.',
          )
      } finally {
        if (request === popularRequest.current) setPopularLoading(false)
      }
    },
    [remember],
  )
  const refresh = useCallback(async () => {
    const request = ++sessionRequest.current
    let activityVersion = activityRequest.current
    const version = optimistic.current!.version
    setLoading(true)
    setError('')
    void refreshPopular(0, true)
    try {
      const [session, page] = await Promise.allSettled([
        api<{ user: User | null }>('/auth/me'),
        api<Page>(listPath, { cache: 'reload' }),
      ])
      if (request !== sessionRequest.current || listPath !== listPathRef.current) return
      if (session.status === 'rejected') throw session.reason
      const identity = session.value.user?.id || 'guest'
      if (sessionIdentity.current !== undefined && sessionIdentity.current !== identity) {
        clearSaves()
        optimistic.current!.clear()
        known.current.clear()
        setActivePost(null)
        setActivity(null)
        activityVersion = ++activityRequest.current
      }
      sessionIdentity.current = identity
      identifyFriendSession(session.value.user?.id)
      setUser(session.value.user)
      if (page.status === 'rejected') throw page.reason
      const values = page.value.posts.map((post) => remember(post, version, false))
      setPosts(values)
      setLoadedPath(listPath)
      nextOffset.current = page.value.posts.length
      if (page.value.activity && activityVersion === activityRequest.current)
        setActivity(page.value.activity)
      writeBoardCache(listPath, { ...page.value, posts: values }, boardCacheGeneration())
      setTotal(page.value.total)
    } catch (error) {
      if (request === sessionRequest.current)
        setError(error instanceof Error ? error.message : '데이터를 불러오지 못했습니다.')
    } finally {
      if (request === sessionRequest.current) {
        setSessionReady(true)
        setLoading(false)
      }
    }
  }, [refreshPopular, remember, clearSaves, listPath])
  useEffect(() => {
    void refresh()
    const invalidate = () => {
      sessionIdentity.current = 'guest'
      clearSaves()
      optimistic.current!.clear()
      known.current.clear()
      clearBoardCache()
      setSessionReady(true)
      setLoading(false)
      sessionRequest.current++
      postRequest.current++
      popularRequest.current++
      identifyFriendSession()
      setUser(null)
      setActivity(null)
      activityRequest.current++
      setActivePost((post) =>
        post && !post.hidden ? { ...post, liked: false, saved: false, commented: false } : null,
      )
      setPopularPosts((posts) =>
        posts
          .filter((post) => !post.hidden)
          .map((post) => ({ ...post, liked: false, saved: false, commented: false })),
      )
      setPosts((posts) =>
        posts
          .filter((post) => !post.hidden)
          .map((p) => ({ ...p, liked: false, saved: false, commented: false })),
      )
    }
    const focus = async () => {
      resetBoardCache()
      try {
        const session = await api<{ user: User | null }>('/auth/me')
        if ((session.user?.id || 'guest') !== sessionIdentity.current) void refresh()
      } catch {
        /* Authentication failures already emit session-invalid. */
      }
    }
    const preventDataLoss = (event: BeforeUnloadEvent) => {
      if (!optimistic.current!.hasPending && saves.current.size === 0) return
      event.preventDefault()
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', preventDataLoss)
    window.addEventListener('rokai-session-invalid', invalidate)
    window.addEventListener('focus', focus)
    return () => {
      window.removeEventListener('beforeunload', preventDataLoss)
      window.removeEventListener('rokai-session-invalid', invalidate)
      window.removeEventListener('focus', focus)
    }
  }, [refresh, clearSaves])
  async function loadMore() {
    if (loading || moreRequest.current || loadedPath !== listPath) return
    moreRequest.current = true
    const version = optimistic.current!.version
    const session = sessionRequest.current
    const activityVersion = activityRequest.current
    const path = listPath
    setLoading(true)
    try {
      const page = await api<Page>(
        `${path}${path.includes('?') ? '&' : '?'}offset=${nextOffset.current}`,
        { cache: 'board' },
      )
      if (session !== sessionRequest.current || path !== listPathRef.current) return
      const values = page.posts.map((post) => remember(post, version, false))
      nextOffset.current += page.posts.length
      setPosts((current) => [
        ...current,
        ...values.filter((p) => !current.some((existing) => existing.id === p.id)),
      ])
      setTotal(page.total)
      if (page.activity && activityVersion === activityRequest.current) setActivity(page.activity)
      setError('')
    } catch (error) {
      if (session === sessionRequest.current && path === listPathRef.current)
        setError(error instanceof Error ? error.message : '글을 불러오지 못했습니다.')
    } finally {
      moreRequest.current = false
      if (session === sessionRequest.current && path === listPathRef.current) setLoading(false)
    }
  }
  const fetchPost = useCallback(
    async (id: string) => {
      const version = optimistic.current!.version
      const request = ++postRequest.current
      // Count detail opens even when a list/detail snapshot is already cached.
      // api() coalesces simultaneous identical reads (including StrictMode effects).
      const received = await api<Post>(`/posts/${encodeURIComponent(id)}?view=true`)
      if (request !== postRequest.current) return received
      const post = remember(received, version)
      setActivePost(post)
      return upsert(post)
    },
    [upsert, remember],
  )
  // Requests continue at app level after the composer closes or the user changes boards.
  function savePost(
    input: PostInput,
    attachments: Attachment[],
    postId?: string,
    requestId: string = crypto.randomUUID(),
  ): Post {
    if (!user) throw new Error('로그인이 필요합니다.')
    const running = saves.current.get(requestId)
    if (running?.state === 'pending') return running.snapshot
    // Failed request retries go to the server, which can recover an already saved post
    // by clientRequestId. Only a new submission is stopped by this local UX hint.
    if (!postId && !running && nextPostAt.current > Date.now()) {
      const seconds = Math.ceil((nextPostAt.current - Date.now()) / 1000)
      const wait = `${seconds >= 60 ? `${Math.floor(seconds / 60)}분 ` : ''}${seconds % 60}초`
      const message = `게시글은 5분에 한 번 등록할 수 있습니다. ${wait} 후 다시 등록해 주세요.`
      setPostCooldownNotice(message)
      throw new ApiError(429, 'POST_COOLDOWN', message)
    }
    const original = postId ? optimistic.current!.current(postId) : undefined
    if (postId && !original) throw new Error('글을 다시 불러온 후 시도해 주세요.')
    if (
      postId &&
      [...saves.current.values()].some((job) => job.postId === postId && job.state === 'pending')
    )
      throw new Error('이 글을 저장하고 있습니다.')
    const snapshot: Post = {
      ...(original || {
        id: `local-${requestId}`,
        authorId: user.id,
        author: user.nickname,
        avatarUrl: user.avatarUrl,
        createdAt: new Date().toISOString(),
        likes: 0,
        commentCount: 0,
        comments: [],
      }),
      ...input,
      attachments,
      saveState: 'pending',
    }
    const job: PostSave = {
      requestId,
      postId,
      input: { ...input },
      attachments: [...attachments],
      snapshot,
      original,
      state: 'pending',
    }
    const epoch = saveEpoch.current
    saves.current.set(requestId, job)
    setPostSaves([...saves.current.values()])
    clearBoardCache()
    const request = postId
      ? mutatePost(
          postId,
          (post) => ({ ...post, ...input, attachments, saveState: 'pending' }),
          () => api<Post>(`/posts/${postId}`, { method: 'PATCH', body: input }),
        )
      : api<Post>('/posts', { method: 'POST', body: { ...input, clientRequestId: requestId } })
    void request.then(
      (saved) => {
        if (epoch !== saveEpoch.current) return
        if (!postId) {
          nextPostAt.current = Math.max(
            nextPostAt.current,
            Date.parse(saved.createdAt) + 5 * 60 * 1000,
          )
          upsert(saved)
          setTotal((count) => count + 1)
        }
        void refreshActivity()
        // Cache only the confirmed, server-sanitized post.
        writeBoardCache(`/posts/${saved.id}`, saved, boardCacheGeneration())
        saves.current.delete(requestId)
        setPostSaves([...saves.current.values()])
      },
      (error: unknown) => {
        if (epoch !== saveEpoch.current) return
        if (error instanceof ApiError && error.code === 'POST_COOLDOWN')
          setPostCooldownNotice(error.message)
        const failed: PostSave = {
          ...job,
          state: 'failed',
          snapshot: { ...snapshot, saveState: 'failed' },
          error: error instanceof Error ? error.message : '글을 저장하지 못했습니다.',
        }
        saves.current.set(requestId, failed)
        setPostSaves([...saves.current.values()])
      },
    )
    return snapshot
  }
  function restorePostSave(requestId: string) {
    const job = saves.current.get(requestId)
    if (!job || job.state !== 'failed') return
    // Keep the draft until it is successfully resubmitted or explicitly discarded.
    return job
  }
  function discardPostSave(requestId: string) {
    if (saves.current.get(requestId)?.state !== 'failed') return
    saves.current.delete(requestId)
    setPostSaves([...saves.current.values()])
  }
  async function deletePost(id: string) {
    await api(`/posts/${id}`, { method: 'DELETE' })
    setActivePost((current) => (current?.id === id ? null : current))
    setPosts((posts) => posts.filter((p) => p.id !== id))
    setTotal((count) => Math.max(0, count - 1))
    setPopularPosts((posts) => posts.filter((post) => post.id !== id))
    // The delete has committed. Do not keep the deleted detail open while refreshing the sidebar.
    void refreshPopular(0, true)
    void refreshActivity()
  }
  function mutatePost(id: string, apply: (post: Post) => Post, send: () => Promise<Post>) {
    const post =
      optimistic.current!.current(id) || activePost || posts.find((item) => item.id === id)
    if (!user || !post || post.id !== id)
      return Promise.reject(new Error('글을 다시 불러온 후 시도해 주세요.'))
    postRequest.current++
    popularRequest.current++
    setPopularLoading(false)
    clearBoardCache()
    return optimistic.current!.run(post, apply, send).then((saved) => {
      void refreshActivity()
      return saved
    })
  }
  async function addComment(id: string, content: string, parentId?: string) {
    if (!user) throw new Error('로그인이 필요합니다.')
    if (parentId) {
      const parent = optimistic.current!.current(id)?.comments.find((item) => item.id === parentId)
      if (!parent || parent.parentId || parent.status === 'pending')
        throw new Error('답장할 원댓글을 확인한 후 다시 시도해 주세요.')
    }
    const comment = {
      id: `local:${crypto.randomUUID()}`,
      parentId: parentId || null,
      avatarUrl: user.avatarUrl,
      authorId: user.id,
      likes: 0,
      liked: false,
      author: user.nickname,
      content,
      createdAt: new Date().toISOString(),
      status: 'pending' as const,
    }
    return mutatePost(
      id,
      (post) => ({
        ...post,
        comments: [...post.comments, comment],
        commentCount: post.commentCount + 1,
        commented: true,
      }),
      () => api<Post>(`/posts/${id}/comments`, { method: 'POST', body: { content, parentId } }),
    )
  }
  async function editComment(id: string, commentId: string, content: string) {
    return mutatePost(
      id,
      (post) => ({
        ...post,
        comments: post.comments.map((comment) =>
          comment.id === commentId ? { ...comment, content, status: 'pending' } : comment,
        ),
      }),
      () => api<Post>(`/posts/${id}/comments/${commentId}`, { method: 'PATCH', body: { content } }),
    )
  }
  async function deleteComment(id: string, commentId: string) {
    return mutatePost(
      id,
      (post) => ({
        ...post,
        comments: post.comments
          .filter((comment) => comment.id !== commentId)
          .map((comment) =>
            comment.parentId === commentId ? { ...comment, parentId: null } : comment,
          ),
        commentCount: Math.max(0, post.commentCount - 1),
        commented: post.comments.some(
          (comment) => comment.id !== commentId && comment.authorId === user?.id,
        ),
      }),
      () => api<Post>(`/posts/${id}/comments/${commentId}`, { method: 'DELETE' }),
    )
  }
  function reaction(id: string, kind: 'liked' | 'saved') {
    const post = optimistic.current!.current(id)
    if (!user || !post) return Promise.reject(new Error('글을 다시 불러온 후 시도해 주세요.'))
    if (post.authorId === user.id)
      return Promise.reject(new Error('내 글에는 좋아요와 스크랩을 할 수 없습니다.'))
    postRequest.current++
    popularRequest.current++
    setPopularLoading(false)
    clearBoardCache()
    return optimistic.current!.reaction(post, kind, (enabled) =>
      api<Post>(`/posts/${id}/${kind === 'liked' ? 'like' : 'bookmark'}`, {
        method: 'PUT',
        body: { enabled },
      }),
    )
  }
  function toggleCommentLike(id: string, commentId: string) {
    const comment = optimistic.current!.current(id)?.comments.find((item) => item.id === commentId)
    if (!user || !comment || comment.status || commentId.startsWith('local:'))
      return Promise.reject(new Error('댓글을 다시 불러온 후 시도해 주세요.'))
    const enabled = !comment.liked
    return mutatePost(
      id,
      (post) => ({
        ...post,
        comments: post.comments.map((item) =>
          item.id === commentId
            ? {
                ...item,
                liked: enabled,
                likes: Math.max(
                  0,
                  (item.likes || 0) + (enabled === !!item.liked ? 0 : enabled ? 1 : -1),
                ),
              }
            : item,
        ),
      }),
      () =>
        api<Post>(`/posts/${id}/comments/${commentId}/like`, { method: 'PUT', body: { enabled } }),
    )
  }
  function toggleLike(id: string) {
    return reaction(id, 'liked')
  }
  function toggleSave(id: string) {
    return reaction(id, 'saved').then((saved) => {
      void refreshActivity()
      return saved
    })
  }
  async function logout() {
    identifyFriendSession()
    clearSaves()
    optimistic.current!.clear()
    known.current.clear()
    clearBoardCache()
    try {
      await api('/auth/logout', { method: 'POST' })
    } catch (error) {
      identifyFriendSession(user?.id)
      throw error
    }
    await clearPushDevice().catch(() => {})
    sessionRequest.current++
    postRequest.current++
    popularRequest.current++
    identifyFriendSession()
    setUser(null)
    setActivity(null)
    activityRequest.current++
    setActivePost(null)
    setPosts([])
    setPopularPosts([])
    await refresh()
  }
  async function updateProfile(input: ProfileInput): Promise<SelfProfile | null> {
    const owner = user?.id
    if (!owner) return null
    const current = () => sessionIdentity.current === owner
    const result = await api<SelfProfile>('/auth/profile', {
      method: 'PATCH',
      body: input,
      isCurrent: current,
    })
    if (!current() || result.user.id !== owner) return null
    setUser(result.user)
    clearBoardCache()
    const rename = (post: Post): Post => ({
      ...post,
      author: post.authorId === owner ? result.user.nickname : post.author,
      comments: post.comments.map((comment) =>
        comment.authorId === owner ? { ...comment, author: result.user.nickname } : comment,
      ),
    })
    setPosts((values) => values.map(rename))
    setPopularPosts((values) => values.map(rename))
    setActivePost((value) => (value ? rename(value) : null))
    return result
  }
  async function completeProfile(input: ProfileInput) {
    const result = await api<{ user: User }>('/auth/profile', { method: 'POST', body: input })
    identifyFriendSession(result.user?.id)
    setUser(result.user)
  }
  return {
    user,
    activePost:
      activePost && (!activePost.hidden || activePost.authorId === user?.id) ? activePost : null,
    popularPosts: popularPosts.filter((post) => !post.hidden || post.authorId === user?.id),
    popularTotal,
    popularError,
    popularLoading,
    refreshPopular,
    activity,
    hasMore:
      loadedPath === listPath && nextOffset.current < total && !listPath.includes('home=true'),
    posts: [
      ...postSaves.filter((job) => !job.postId).map((job) => job.snapshot),
      ...(loadedPath === listPath ? posts : []),
    ].filter((post) => !post.hidden || post.authorId === user?.id),
    total: total + postSaves.filter((job) => !job.postId).length,
    postSaves,
    postCooldownNotice,
    dismissPostCooldown: () => setPostCooldownNotice(''),
    savePost,
    restorePostSave,
    discardPostSave,
    loading: loading || (loadedPath !== listPath && !error),
    sessionReady,
    error,
    refresh,
    loadMore,
    fetchPost,
    deletePost,
    addComment,
    editComment,
    deleteComment,
    toggleCommentLike,
    toggleLike,
    toggleSave,
    logout,
    completeProfile,
    updateProfile,
    nickname: user?.nickname || '',
    liked: posts.filter((p) => p.liked).map((p) => p.id),
    saved: posts.filter((p) => p.saved).map((p) => p.id),
  }
}
export type Community = ReturnType<typeof useCommunity>
