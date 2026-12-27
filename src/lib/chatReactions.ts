import type { ChatMessage } from '../Components/ChatProvider'
export const reactions = [
  ['❤️', '하트'],
  ['😂', '웃음'],
  ['😮', '놀람'],
  ['😢', '슬픔'],
  ['😡', '화남'],
  ['👍', '좋아요'],
  ['🎉', '축하'],
  ['👏', '박수'],
  ['🔥', '불꽃'],
  ['🙏', '감사'],
  ['💯', '최고'],
  ['😊', '미소'],
  ['😎', '멋짐'],
  ['🤔', '생각'],
  ['👀', '관심'],
  ['🙌', '만세'],
  ['😅', '머쓱'],
  ['💪', '응원'],
] as const
export const reactionOf = (message: ChatMessage) =>
  message.reaction !== undefined ? message.reaction : message.hearted ? '❤️' : null
export const reactionName = (emoji: string) =>
  reactions.find(([value]) => value === emoji)?.[1] || '공감'
