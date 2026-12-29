import {
  BrainCircuit,
  MessagesSquare,
  Megaphone,
  CodeXml,
  Trophy,
  BriefcaseBusiness,
} from 'lucide-react'
import type { BoardId } from '../types'
const icons = {
  ai: BrainCircuit,
  news: CodeXml,
  promo: Megaphone,
  free: MessagesSquare,
  contests: Trophy,
  jobs: BriefcaseBusiness,
}
export default function BoardIcon({ id, size = 20 }: { id: BoardId; size?: number }) {
  const Icon = icons[id]
  return <Icon size={size} strokeWidth={1.8} />
}
