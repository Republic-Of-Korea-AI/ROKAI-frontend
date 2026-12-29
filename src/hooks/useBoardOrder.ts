import { useEffect, useRef, useState } from 'react'
import { api } from '../lib/api'
import { defaultBoardOrder, isBoardOrder, type HomeBoardId } from '../lib/boardOrder'

const guestKey = 'rokai-guest-board-order-v1'
export function useBoardOrder(userId: string | undefined, sessionReady: boolean) {
  const owner = userId || 'guest'
  const currentOwner = useRef(owner)
  currentOwner.current = owner
  const version = useRef(0)
  const saving = useRef(false)
  const [retry, setRetry] = useState(0)
  const [state, setState] = useState({
    owner,
    order: defaultBoardOrder,
    ready: false,
    busy: false,
    error: '',
    failedSave: false,
  })
  useEffect(() => {
    const request = ++version.current
    saving.current = false
    setState({
      owner,
      order: defaultBoardOrder,
      ready: false,
      busy: false,
      error: '',
      failedSave: false,
    })
    if (!sessionReady) return
    const current = () => request === version.current && currentOwner.current === owner
    async function load() {
      try {
        let order = defaultBoardOrder
        if (userId) {
          const result = await api<{ order: HomeBoardId[] }>('/auth/board-order')
          if (!isBoardOrder(result.order)) throw new Error('게시판 순서를 확인할 수 없습니다.')
          order = result.order
        } else {
          try {
            const stored: unknown = JSON.parse(localStorage.getItem(guestKey) || 'null')
            if (isBoardOrder(stored)) order = stored
          } catch {
            /* Restricted storage still allows changing this visit's layout. */
          }
        }
        if (current())
          setState({ owner, order, ready: true, busy: false, error: '', failedSave: false })
      } catch (error) {
        if (current())
          setState((s) => ({
            ...s,
            error: error instanceof Error ? error.message : '게시판 순서를 불러오지 못했습니다.',
          }))
      }
    }
    void load()
    return () => {
      ++version.current
    }
  }, [owner, userId, sessionReady, retry])
  async function save(order: HomeBoardId[]) {
    if (saving.current || !state.ready || state.owner !== owner || !isBoardOrder(order)) return
    saving.current = true
    const request = ++version.current
    const current = () => request === version.current && currentOwner.current === owner
    // Render the chosen order immediately; a failed save remains visible with an explicit retry.
    setState((s) => ({ ...s, order: [...order], busy: true, error: '', failedSave: false }))
    try {
      if (userId) await api('/auth/board-order', { method: 'PUT', body: { order } })
      else localStorage.setItem(guestKey, JSON.stringify(order))
    } catch (error) {
      if (current())
        setState((s) => ({
          ...s,
          failedSave: true,
          error: userId
            ? `이 순서를 저장하지 못했습니다. ${error instanceof Error ? error.message : '다시 시도해 주세요.'}`
            : '브라우저 저장이 차단되어 이번 방문에만 적용됩니다.',
        }))
    } finally {
      if (current()) {
        saving.current = false
        setState((s) => ({ ...s, busy: false }))
      }
    }
  }
  return {
    ...(state.owner === owner
      ? state
      : {
          owner,
          order: defaultBoardOrder,
          ready: false,
          busy: false,
          error: '',
          failedSave: false,
        }),
    save,
    reload: () => setRetry((value) => value + 1),
  }
}
