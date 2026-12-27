import { useEffect } from 'react'
import { changeFriend, dismissFriendError, useFriendChanges } from '../lib/optimisticFriends'
import { useChat } from './ChatProvider'
import './friend-sync.css'

export default function FriendSyncFeedback({ userId }: { userId?: string }) {
  const changes = useFriendChanges(userId)
  const chat = useChat()
  useEffect(() => {
    const update = () => {
      chat?.refresh()
      chat?.refreshRequests()
    }
    window.addEventListener('rokai-friends-updated', update)
    return () => window.removeEventListener('rokai-friends-updated', update)
  }, [chat])
  const failures = [...changes.values()].filter((change) => change.error)
  if (!userId || !failures.length) return null
  return (
    <aside className="friend-sync-feedback" aria-label="친구 요청 처리 결과">
      {failures.map((change) => (
        <div role="alert" key={change.person.id}>
          <p>
            {change.person.nickname}님: {change.error} 변경 전 상태로 복구했습니다.
          </p>
          <button
            type="button"
            onClick={() =>
              changeFriend(userId, change.person, change.retryAction, change.confirmed)
            }
          >
            다시 시도
          </button>
          <button type="button" onClick={() => dismissFriendError(change.person.id)}>
            닫기
          </button>
        </div>
      ))}
    </aside>
  )
}
