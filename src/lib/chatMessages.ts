import type { ChatMessage } from '../Components/ChatProvider'

export type LocalMessage = ChatMessage & { status: 'pending' | 'sent' | 'failed'; error?: string }
export function latestMessage(a: ChatMessage | undefined, b: ChatMessage): ChatMessage {
  if (!a) return b
  if (a.deletedAt && !b.deletedAt) return a
  return BigInt(a.revision || '0') > BigInt(b.revision || '0') ? a : b
}
export function mergeMessages(previous: LocalMessage[], incoming: LocalMessage[]): LocalMessage[] {
  const byId = new Map(previous.map((m) => [m.id, m]))
  for (const message of incoming) {
    const same = [...byId.values()].find(
      (m) => m.senderId === message.senderId && m.clientId === message.clientId,
    )
    if (
      same?.status === 'sent' &&
      message.status === 'sent' &&
      latestMessage(same, message) === same
    )
      continue
    if (same?.status === 'sent' && message.status !== 'sent') continue
    if (same) byId.delete(same.id)
    byId.set(message.id, message)
  }
  return [...byId.values()].sort((a, b) => {
    if (a.status === 'sent' && b.status === 'sent')
      return BigInt(a.id) < BigInt(b.id) ? -1 : BigInt(a.id) > BigInt(b.id) ? 1 : 0
    if (a.status === 'sent') return -1
    if (b.status === 'sent') return 1
    return a.createdAt.localeCompare(b.createdAt)
  })
}
