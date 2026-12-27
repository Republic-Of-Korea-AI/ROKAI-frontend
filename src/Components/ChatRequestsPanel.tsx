import { useEffect, useState } from 'react'
import { api } from '../lib/api'
import type { ChatAccess, ChatRequest, ChatRequestPage } from '../lib/chatRequests'
import { useChat } from './ChatProvider'
import MemberAvatar from './MemberAvatar'
import LoadingSpinner from './LoadingSpinner'

export default function ChatRequestsPanel({ direction }: { direction: 'incoming' | 'outgoing' }) {
  const chat = useChat()!
  const [page, setPage] = useState(0)
  const [data, setData] = useState<ChatRequestPage | null>(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  useEffect(() => {
    let live = true
    setLoading(true)
    void api<ChatRequestPage>(`/chat/requests?direction=${direction}&page=${page}`)
      .then((result) => {
        if (live) {
          setData(result)
          setError('')
        }
      })
      .catch((error: Error) => {
        if (live) setError(error.message)
      })
      .finally(() => {
        if (live) setLoading(false)
      })
    return () => {
      live = false
    }
  }, [direction, page, chat.requestRevision, chat.revision])
  async function act(request: ChatRequest, action: 'accept' | 'decline' | 'cancel') {
    if (busy) return
    setBusy(request.id)
    setError('')
    try {
      const result = await api<ChatAccess>(`/chat/requests/${request.peer.id}`, {
        method: 'PUT',
        body: { action, requestId: request.id },
      })
      setData((old) =>
        old ? { ...old, requests: old.requests.filter((row) => row.id !== request.id) } : old,
      )
      chat.refreshRequests()
      if (action === 'accept') {
        chat.refresh()
        chat.open(result.peer)
      }
    } catch (error) {
      setError((error as Error).message)
    } finally {
      setBusy('')
    }
  }
  return (
    <>
      {busy && <LoadingSpinner label="채팅 신청을 처리하는 중…" />}
      <div
        className="chat-request-list"
        role="tabpanel"
        aria-label={direction === 'incoming' ? '받은 채팅 신청' : '보낸 채팅 신청'}
      >
        <p className="chat-request-help">
          {direction === 'incoming'
            ? '수락한 상대와만 메시지와 사진을 주고받습니다. 친구로 자동 추가되지는 않습니다.'
            : '상대방이 수락하면 친구가 아니어도 대화할 수 있습니다.'}
        </p>
        {error && (
          <p className="chat-error" role="alert">
            {error}
            <button onClick={chat.refreshRequests}>다시 불러오기</button>
          </p>
        )}
        {loading && (
          <div className="chat-empty">
            <LoadingSpinner label="채팅 신청을 불러오는 중…" />
          </div>
        )}
        {!loading && !error && !data?.requests.length && (
          <p className="chat-empty">
            {direction === 'incoming' ? '받은 채팅 신청이 없습니다.' : '보낸 채팅 신청이 없습니다.'}
          </p>
        )}
        {data?.requests.map((request) => (
          <div className="chat-request" key={request.id}>
            <span className="chat-avatar">
              <MemberAvatar src={request.peer.avatarUrl} />
            </span>
            <div className="chat-request-copy">
              <strong>{request.peer.nickname}</strong>
              <small>{new Date(request.createdAt).toLocaleDateString('ko-KR')}</small>
              <div className="chat-request-actions">
                {direction === 'incoming' ? (
                  <>
                    <button
                      disabled={!!busy || loading}
                      onClick={() => void act(request, 'accept')}
                    >
                      수락하고 대화
                    </button>
                    <button
                      disabled={!!busy || loading}
                      onClick={() => void act(request, 'decline')}
                    >
                      거절
                    </button>
                  </>
                ) : (
                  <button disabled={!!busy || loading} onClick={() => void act(request, 'cancel')}>
                    신청 취소
                  </button>
                )}
              </div>
            </div>
          </div>
        ))}
      </div>
      <footer className="chat-list-footer">
        <button
          disabled={loading || !!busy || page === 0}
          onClick={() => setPage((value) => value - 1)}
        >
          이전
        </button>
        <span>{page + 1}</span>
        <button
          disabled={loading || !!busy || !data?.hasMore}
          onClick={() => setPage((value) => value + 1)}
        >
          다음
        </button>
      </footer>
    </>
  )
}
