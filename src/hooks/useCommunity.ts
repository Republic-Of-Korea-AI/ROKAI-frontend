import { useCallback, useEffect, useState } from 'react'
import { api } from '../lib/api'
import type { Post, PostInput, ProfileInput, User } from '../types'
interface Page {
  posts: Post[]
  total: number
}

export function useCommunity() {
  const [user, setUser] = useState<User | null>(null)
  const [posts, setPosts] = useState<Post[]>([])
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const refresh = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const session = await api<{ user: User | null }>('/auth/me')
      setUser(session.user)
      const page = await api<Page>('/posts')
      setPosts(page.posts)
      setTotal(page.total)
    } catch (error) {
      setError(error instanceof Error ? error.message : '데이터를 불러오지 못했습니다.')
    } finally {
      setLoading(false)
    }
  }, [])
  useEffect(() => {
    void refresh()
    const invalidate = () => {
      setUser(null)
      setPosts((posts) =>
        posts.map((p) => ({ ...p, liked: false, saved: false, commented: false })),
      )
    }
    window.addEventListener('rokai-session-invalid', invalidate)
    return () => window.removeEventListener('rokai-session-invalid', invalidate)
  }, [refresh])
  function upsert(post: Post) {
    setPosts((posts) =>
      posts.some((p) => p.id === post.id)
        ? posts.map((p) => (p.id === post.id ? post : p))
        : [post, ...posts],
    )
    return post
  }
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
  async function fetchPost(id: string) {
    return upsert(await api<Post>(`/posts/${id}`))
  }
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
    setPosts((posts) => posts.filter((p) => p.id !== id))
    setTotal((count) => Math.max(0, count - 1))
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
    return upsert(
      await api<Post>(`/posts/${id}/like`, {
        method: 'PUT',
        body: { enabled: !posts.find((p) => p.id === id)?.liked },
      }),
    )
  }
  async function toggleSave(id: string) {
    return upsert(
      await api<Post>(`/posts/${id}/bookmark`, {
        method: 'PUT',
        body: { enabled: !posts.find((p) => p.id === id)?.saved },
      }),
    )
  }
  async function logout() {
    await api('/auth/logout', { method: 'POST' })
    setUser(null)
    await refresh()
  }
  async function completeProfile(input: ProfileInput) {
    const result = await api<{ user: User }>('/auth/profile', { method: 'POST', body: input })
    setUser(result.user)
  }
  return {
    user,
    posts,
    total,
    loading,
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
