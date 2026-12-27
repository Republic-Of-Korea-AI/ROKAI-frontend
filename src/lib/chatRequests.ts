import type { ChatPeer } from '../Components/ChatProvider'

export type ChatAccess = {
  peer: ChatPeer
  friendship: 'NONE' | 'INCOMING' | 'OUTGOING' | 'FRIEND'
  status: 'NONE' | 'INCOMING' | 'OUTGOING' | 'FRIEND' | 'ACCEPTED'
  requestId: string | null
}
export type ChatRequest = { id: string; peer: ChatPeer; createdAt: string }
export type ChatRequestPage = { requests: ChatRequest[]; hasMore: boolean; incomingCount: number }
