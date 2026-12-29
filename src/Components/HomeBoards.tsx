import { useState } from 'react'
import { ArrowDown, ArrowUp, Settings } from 'lucide-react'
import { boards } from '../data'
import type { Post, User, View } from '../types'
import { boardLabel, defaultBoardOrder, moveBoard, type HomeBoardId } from '../lib/boardOrder'
import { useBoardOrder } from '../hooks/useBoardOrder'
import BoardCard, { type PostPreview } from './BoardCard'
import HomeFeedCard from './HomeFeedCard'
import Modal from './Modal'
import './home-boards.css'

export default function HomeBoards({
  user,
  sessionReady,
  topics,
  interestsReady,
  now,
  posts,
  onBoard,
  onPost,
}: {
  user: User | null
  sessionReady: boolean
  topics: string[]
  interestsReady: boolean
  now: number
  posts: Post[]
  onBoard: (view: View) => void
  onPost: (post: PostPreview) => void
}) {
  const layout = useBoardOrder(user?.id, sessionReady)
  const [editor, setEditor] = useState<{ owner: string; order: HomeBoardId[] } | null>(null)
  const owner = user?.id || 'guest'
  const currentEditor = editor?.owner === owner ? editor : null
  const canEdit = layout.ready && !layout.busy && (!user || (user.profileCompleted && !user.banned))
  return (
    <>
      <div className="section-title board-section-title">
        <h2>게시판</h2>
      </div>
      {layout.error && (
        <div className="board-order-error" role="alert">
          <span>{layout.error}</span>
          <button
            type="button"
            disabled={layout.busy}
            onClick={() => (layout.failedSave ? void layout.save(layout.order) : layout.reload())}
          >
            다시 시도
          </button>
        </div>
      )}
      <div className="board-grid">
        {layout.order.map((id) => {
          if (id === 'friends-board' || id === 'interests')
            return (
              <HomeFeedCard
                key={id}
                kind={id === 'friends-board' ? 'friends' : 'interests'}
                user={user}
                sessionReady={sessionReady}
                topics={id === 'interests' ? topics : []}
                interestsReady={interestsReady}
                now={now}
                onBoard={() => onBoard(id)}
                onPost={onPost}
              />
            )
          const board = boards.find((item) => item.id === id)!
          return (
            <BoardCard
              key={id}
              board={board}
              now={now}
              posts={posts.filter((post) => post.board === id)}
              onBoard={() => onBoard(id)}
              onPost={onPost}
              headingAction={
                id === 'ai' ? (
                  <button
                    type="button"
                    className="board-order-trigger"
                    title="게시판 순서 설정"
                    aria-label="게시판 순서 설정"
                    aria-haspopup="dialog"
                    disabled={!canEdit}
                    onClick={() => setEditor({ owner, order: [...layout.order] })}
                  >
                    <Settings size={18} />
                  </button>
                ) : undefined
              }
            />
          )
        })}
      </div>
      {currentEditor && (
        <Modal title="게시판 순서 설정" onClose={() => setEditor(null)}>
          <div className="board-order-editor">
            <p>위·아래 버튼으로 순서를 바꾸세요. 두 칸 화면에서는 왼쪽부터 배치됩니다.</p>
            <p className="board-order-hint">
              {user
                ? '내 계정에 저장되어 다른 기기에서도 적용됩니다.'
                : '로그인하지 않으면 이 브라우저에만 저장됩니다.'}
            </p>
            <ol className="board-order-list">
              {currentEditor.order.map((id, index) => (
                <li key={id}>
                  <span>
                    {index + 1}. {boardLabel(id)}
                  </span>
                  <div>
                    <button
                      type="button"
                      disabled={index === 0}
                      aria-label={`${boardLabel(id)} 위로 이동`}
                      onClick={() =>
                        setEditor({
                          ...currentEditor,
                          order: moveBoard(currentEditor.order, index, -1),
                        })
                      }
                    >
                      <ArrowUp size={18} />
                    </button>
                    <button
                      type="button"
                      disabled={index === currentEditor.order.length - 1}
                      aria-label={`${boardLabel(id)} 아래로 이동`}
                      onClick={() =>
                        setEditor({
                          ...currentEditor,
                          order: moveBoard(currentEditor.order, index, 1),
                        })
                      }
                    >
                      <ArrowDown size={18} />
                    </button>
                  </div>
                </li>
              ))}
            </ol>
            <div className="board-order-actions">
              <button
                type="button"
                className="text-button"
                onClick={() => setEditor({ owner, order: [...defaultBoardOrder] })}
              >
                기본 순서
              </button>
              <button type="button" className="text-button" onClick={() => setEditor(null)}>
                취소
              </button>
              <button
                type="button"
                className="primary-button"
                disabled={!canEdit}
                onClick={() => {
                  void layout.save(currentEditor.order)
                  setEditor(null)
                }}
              >
                적용
              </button>
            </div>
          </div>
        </Modal>
      )}
    </>
  )
}
