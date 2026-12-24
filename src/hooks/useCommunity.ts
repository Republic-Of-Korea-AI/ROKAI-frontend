import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from '../lib/api'
import type { Post, PostInput, ProfileInput, User } from '../types'
import type { InitialPage } from '../seo/types'
interface Page {
  posts: Post[]
  total: number
}

export function useCommunity(initial?: InitialPage) {
  const sessionRequest = useRef(0)
  const postRequest = useRef(0)
  const popularRequest = useRef(0)
  const [sessionReady, setSessionReady] = useState(false)
  const [user, setUser] = useState<User | null>(null)
  const [posts, setPosts] = useState<Post[]>(initial?.posts || [])
  const [total, setTotal] = useState(initial?.total || 0)
  const [activePost, setActivePost] = useState<Post | null>(initial?.post || null)
  const [loading, setLoading] = useState(!initial || !!initial.staticShell)
  const [error, setError] = useState(initial?.error || '')
  const [popularPosts, setPopularPosts] = useState<Post[]>(initial?.popularPosts || [])
  const [popularTotal, setPopularTotal] = useState(initial?.popularTotal || 0)
  const [popularLoading, setPopularLoading] = useState(false)
  const [popularError, setPopularError] = useState('')
  const refreshPopular = useCallback(async (offset = 0) => {
    const request = ++popularRequest.current
    setPopularLoading(true)
    setPopularError('')
    try {
      const page = await api<Page>(`/posts?popular=true&offset=${offset}`)
      if (request !== popularRequest.current) return
      setPopularPosts((current) =>
        offset === 0
          ? page.posts
          : [
              ...current,
              ...page.posts.filter((post) => !current.some((existing) => existing.id === post.id)),
            ],
      )
      setPopularTotal(page.total)
    } catch (error) {
      if (request === popularRequest.current)
        setPopularError(
          error instanceof Error ? error.message : '인기게시판을 불러오지 못했습니다.',
        )
    } finally {
      if (request === popularRequest.current) setPopularLoading(false)
    }
  }, [])
  const refresh = useCallback(async () => {
    const request = ++sessionRequest.current
    setLoading(true)
    setError('')
    try {
      const session = await api<{ user: User | null }>('/auth/me')
      if (request !== sessionRequest.current) return
      setUser(session.user)
      void refreshPopular()
      const page = await api<Page>('/posts')
      if (request !== sessionRequest.current) return
      setPosts(page.posts)
      setTotal(page.total)
    } catch (error) {
      setError(error instanceof Error ? error.message : '데이터를 불러오지 못했습니다.')
    } finally {
      setSessionReady(true)
      setLoading(false)
    }
  }, [refreshPopular])
  useEffect(() => {
    void refresh()
    const invalidate = () => {
      sessionRequest.current++
      postRequest.current++
      popularRequest.current++
      setUser(null)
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
    window.addEventListener('rokai-session-invalid', invalidate)
    return () => window.removeEventListener('rokai-session-invalid', invalidate)
  }, [refresh])
  const upsert = useCallback((post: Post) => {
    setPopularPosts((posts) =>
      posts
        .map((current) => (current.id === post.id ? post : current))
        .filter((current) => current.likes >= 10),
    )
    setActivePost((current) => (current?.id === post.id ? post : current))
    setPosts((posts) =>
      posts.some((p) => p.id === post.id)
        ? posts.map((p) => (p.id === post.id ? post : p))
        : [post, ...posts],
    )
    return post
  }, [])
  async function loadMore() {
    setLoading(true)
    try {
      const page = await api<Page>(`/posts?offset=${posts.length}`)
      setPosts((current) => [
        ...current,
        ...page.posts.filter((p) => !current.some((existing) => existing.id === p.id)),
      ])
      setTotal(page.total)
      setError('')
    } catch (error) {
      setError(error instanceof Error ? error.message : '글을 불러오지 못했습니다.')
    } finally {
      setLoading(false)
    }
  }
  const fetchPost = useCallback(
    async (id: string) => {
      const request = ++postRequest.current
      const post = await api<Post>(`/posts/${encodeURIComponent(id)}`)
      if (request !== postRequest.current) return post
      setActivePost(post)
      return upsert(post)
    },
    [upsert],
  )
  async function addPost(input: PostInput) {
    const post = upsert(await api<Post>('/posts', { method: 'POST', body: input }))
    setTotal((count) => count + 1)
    return post
  }
  async function editPost(id: string, input: PostInput) {
    return upsert(await api<Post>(`/posts/${id}`, { method: 'PATCH', body: input }))
  }
  async function deletePost(id: string) {
    await api(`/posts/${id}`, { method: 'DELETE' })
    setActivePost((current) => (current?.id === id ? null : current))
    setPosts((posts) => posts.filter((p) => p.id !== id))
    setTotal((count) => Math.max(0, count - 1))
    setPopularPosts((posts) => posts.filter((post) => post.id !== id))
    await refreshPopular()
  }
  async function addComment(id: string, content: string) {
    return upsert(await api<Post>(`/posts/${id}/comments`, { method: 'POST', body: { content } }))
  }
  async function editComment(id: string, commentId: string, content: string) {
    return upsert(
      await api<Post>(`/posts/${id}/comments/${commentId}`, { method: 'PATCH', body: { content } }),
    )
  }
  async function deleteComment(id: string, commentId: string) {
    return upsert(await api<Post>(`/posts/${id}/comments/${commentId}`, { method: 'DELETE' }))
  }
  async function toggleLike(id: string) {
    const post = upsert(
      await api<Post>(`/posts/${id}/like`, {
        method: 'PUT',
        body: {
          enabled: !(posts.find((p) => p.id === id) || (activePost?.id === id ? activePost : null))
            ?.liked,
        },
      }),
    )
    await refreshPopular()
    return post
  }
  async function toggleSave(id: string) {
    return upsert(
      await api<Post>(`/posts/${id}/bookmark`, {
        method: 'PUT',
        body: {
          enabled: !(posts.find((p) => p.id === id) || (activePost?.id === id ? activePost : null))
            ?.saved,
        },
      }),
    )
  }
  async function logout() {
    await api('/auth/logout', { method: 'POST' })
    sessionRequest.current++
    postRequest.current++
    popularRequest.current++
    setUser(null)
    setActivePost(null)
    setPosts([])
    setPopularPosts([])
    await refresh()
  }
  async function completeProfile(input: ProfileInput) {
    const result = await api<{ user: User }>('/auth/profile', { method: 'POST', body: input })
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
    posts: posts.filter((post) => !post.hidden || post.authorId === user?.id),
    total,
    loading,
    sessionReady,
    error,
    refresh,
    loadMore,
    fetchPost,
    addPost,
    editPost,
    deletePost,
    addComment,
    editComment,
    deleteComment,
    toggleLike,
    toggleSave,
    logout,
    completeProfile,
    nickname: user?.nickname || '',
    liked: posts.filter((p) => p.liked).map((p) => p.id),
    saved: posts.filter((p) => p.saved).map((p) => p.id),
  }
}
export type Community = ReturnType<typeof useCommunity>
