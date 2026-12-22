import { BrainCircuit, MessagesSquare, Megaphone, Newspaper } from 'lucide-react'
import type { BoardId } from '../types'
const icons = { ai: BrainCircuit, news: Newspaper, promo: Megaphone, free: MessagesSquare }
export default function BoardIcon({ id, size = 20 }: { id: BoardId; size?: number }) {
  const Icon = icons[id]
  return <Icon size={size} strokeWidth={1.8} />
}
