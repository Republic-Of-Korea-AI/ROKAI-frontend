import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from '../lib/api'
import { clearBoardCache } from '../lib/boardCache'
import type { Post, User } from '../types'

export const defaultInterests = [
  '자연어처리',
  '컴퓨터비전',
  'LLM',
  '강화학습',
  '머신러닝',
  'RAG',
  '추천시스템',
]
const guestKey = 'rokai-guest-interests-v1'
function clean(value: string) {
  const text = value.normalize('NFKC').trim().replace(/^#+/, '').trim().replace(/\s+/g, ' ')
  return (
    defaultInterests.find(
      (item) => item.toLowerCase().replaceAll(' ', '') === text.toLowerCase().replaceAll(' ', ''),
    ) || text
  )
}
const identityKey = (value: string) => value.toLowerCase().replaceAll(' ', '')
function valid(value: unknown): value is string[] {
  return (
    Array.isArray(value) &&
    value.length <= 20 &&
    value.every(
      (item) =>
        typeof item === 'string' &&
        item.trim().length > 0 &&
        [...item].length <= 30 &&
        !/[\u0000-\u001f\u007f]/.test(item),
    )
  )
}
export function useInterests(user: User | null, active: boolean) {
  const identity = user?.id || 'guest'
  const identityRef = useRef(identity)
  identityRef.current = identity
  const requestRef = useRef(0)
  const [reload, setReload] = useState(0)
  const [applied, setApplied] = useState(0)
  const [preferences, setPreferences] = useState({
    owner: identity,
    saved: [] as string[],
    draft: [] as string[],
    ready: false,
    busy: false,
    error: '',
    notice: '',
  })
  const [feed, setFeed] = useState({ posts: [] as Post[], total: 0, loading: false, error: '' })
  const current = preferences.owner === identity
  const saved = current ? preferences.saved : []
  const draft = current ? preferences.draft : []
  const ready = current && preferences.ready
  const savedKey = JSON.stringify(saved)
  useEffect(() => {
    let active = true
    ++requestRef.current
    setFeed({ posts: [], total: 0, loading: false, error: '' })
    setPreferences({
      owner: identity,
      saved: [],
      draft: [],
      ready: false,
      busy: false,
      error: '',
      notice: '',
    })
    async function load() {
      try {
        let interests: string[] = []
        if (identity === 'guest') {
          try {
            const parsed: unknown = JSON.parse(localStorage.getItem(guestKey) || '[]')
            if (valid(parsed))
              interests = [
                ...new Map(parsed.map((item) => [identityKey(clean(item)), clean(item)])).values(),
              ]
          } catch {
            /* A restricted browser can still use interests for the current visit. */
          }
        } else {
          const result = await api<{ interests: string[] }>('/auth/interests')
          if (!valid(result.interests)) throw new Error('관심분야를 불러오지 못했습니다.')
          interests = result.interests
        }
        if (active && identityRef.current === identity)
          setPreferences({
            owner: identity,
            saved: interests,
            draft: interests,
            ready: true,
            busy: false,
            error: '',
            notice: '',
          })
      } catch (error) {
        if (active && identityRef.current === identity)
          setPreferences((state) => ({
            ...state,
            error: error instanceof Error ? error.message : '관심분야를 불러오지 못했습니다.',
          }))
      }
    }
    void load()
    return () => {
      active = false
    }
  }, [identity, reload])
  const loadFeed = useCallback(
    async (offset = 0) => {
      const topics = JSON.parse(savedKey) as string[]
      const request = ++requestRef.current
      if (!ready || topics.length === 0) {
        setFeed({ posts: [], total: 0, loading: false, error: '' })
        return
      }
      setFeed((current) => ({
        posts: offset ? current.posts : [],
        total: offset ? current.total : 0,
        loading: true,
        error: '',
      }))
      try {
        const query = new URLSearchParams(topics.map((topic) => ['interest', topic]))
        query.set('offset', String(offset))
        const page = await api<{ posts: Post[]; total: number }>(`/posts/interests?${query}`, {
          cache: 'board',
        })
        if (requestRef.current === request && identityRef.current === identity)
          setFeed((current) => ({
            posts: offset
              ? [
                  ...current.posts,
                  ...page.posts.filter(
                    (post) => !current.posts.some((existing) => existing.id === post.id),
                  ),
                ]
              : page.posts,
            total: page.total,
            loading: false,
            error: '',
          }))
      } catch (error) {
        if (requestRef.current === request && identityRef.current === identity)
          setFeed((current) => ({
            ...current,
            loading: false,
            error: error instanceof Error ? error.message : '관련 게시글을 불러오지 못했습니다.',
          }))
      }
    },
    [savedKey, ready, identity],
  )
  useEffect(() => {
    if (active) void loadFeed()
    return () => {
      ++requestRef.current
    }
  }, [active, loadFeed, applied])
  function change(next: string[]) {
    if (!ready || preferences.busy) return
    setPreferences((state) => ({ ...state, draft: next, error: '', notice: '' }))
  }
  function add(raw: string) {
    const value = clean(raw)
    if (!value || [...value].length > 30 || /[\u0000-\u001f\u007f]/.test(raw))
      return '관심분야를 1~30자로 입력해 주세요.'
    if (draft.some((item) => identityKey(item) === identityKey(value)))
      return '이미 선택한 관심분야입니다.'
    if (draft.length >= 20) return '관심분야는 최대 20개까지 선택할 수 있습니다.'
    change([...draft, value])
    return ''
  }
  function toggle(value: string) {
    if (draft.includes(value)) change(draft.filter((item) => item !== value))
    else {
      const error = add(value)
      if (error) setPreferences((state) => ({ ...state, error }))
    }
  }
  async function apply() {
    if (!ready || preferences.busy) return false
    clearBoardCache()
    setPreferences((state) => ({ ...state, busy: true, error: '', notice: '' }))
    try {
      let interests = [...draft]
      let notice = '관심분야를 적용했습니다.'
      if (identity === 'guest') {
        try {
          localStorage.setItem(guestKey, JSON.stringify(interests))
        } catch {
          notice = '현재 화면에 적용했습니다. 브라우저 저장은 사용할 수 없습니다.'
        }
      } else
        interests = (
          await api<{ interests: string[] }>('/auth/interests', {
            method: 'PUT',
            body: { interests },
          })
        ).interests
      if (identityRef.current !== identity) return false
      setPreferences({
        owner: identity,
        saved: interests,
        draft: interests,
        ready: true,
        busy: false,
        error: '',
        notice,
      })
      setApplied((value) => value + 1)
      return true
    } catch (error) {
      if (identityRef.current === identity)
        setPreferences((state) => ({
          ...state,
          busy: false,
          error: error instanceof Error ? error.message : '관심분야를 저장하지 못했습니다.',
        }))
      return false
    }
  }
  return {
    draft,
    saved,
    ready,
    busy: current && preferences.busy,
    error: current ? preferences.error : '',
    notice: current ? preferences.notice : '',
    isMember: identity !== 'guest',
    add,
    toggle,
    clear: () => change([]),
    apply,
    retry: () => setReload((value) => value + 1),
    feed: current ? feed : { posts: [], total: 0, loading: false, error: '' },
    loadFeed,
  }
}
export type Interests = ReturnType<typeof useInterests>
