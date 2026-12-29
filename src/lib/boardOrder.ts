import { boards } from '../data'
import type { BoardId } from '../types'

export type HomeBoardId = BoardId | 'friends-board' | 'interests'
export const defaultBoardOrder: HomeBoardId[] = [
  ...boards.map((board) => board.id),
  'friends-board',
  'interests',
]
export function isBoardOrder(value: unknown): value is HomeBoardId[] {
  return (
    Array.isArray(value) &&
    value.length === defaultBoardOrder.length &&
    new Set(value).size === defaultBoardOrder.length &&
    value.every((id) => defaultBoardOrder.includes(id))
  )
}
export function boardLabel(id: HomeBoardId) {
  return (
    boards.find((board) => board.id === id)?.name ||
    (id === 'friends-board' ? '친구 게시판' : '개인 관심분야 게시판')
  )
}
export function moveBoard(order: HomeBoardId[], index: number, step: number) {
  const next = [...order]
  const target = index + step
  if (index >= 0 && index < next.length && target >= 0 && target < next.length)
    [next[index], next[target]] = [next[target], next[index]]
  return next
}
