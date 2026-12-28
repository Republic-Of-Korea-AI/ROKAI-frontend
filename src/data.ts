import type { Board, Post } from './types'

export const boards: Board[] = [
  {
    id: 'free',
    name: '자유게시판',
    description: 'AI 밖의 이야기까지, 편하게 나누는 일상.',
    color: 'green',
  },
  {
    id: 'ai',
    name: 'AI 게시판',
    description: 'AI에 대한 질문과 발견, 함께 나눠요.',
    color: 'blue',
  },
  {
    id: 'news',
    name: '소프트웨어 게시판',
    description: '소프트웨어 개발 경험과 유용한 정보를 함께 나눠요.',
    color: 'violet',
  },
  {
    id: 'promo',
    name: '홍보게시판',
    description: '여러분의 서비스와 도전을 소개해 주세요.',
    color: 'orange',
  },
]
const titles: Record<string, { title: string; tag?: string }[]> = {
  ai: [
    { title: 'Transformer 이후의 아키텍처, 어떻게 생각하시나요?', tag: '토론' },
    { title: 'AI 개발자 취업 준비, 어디서부터 시작할까요?', tag: '질문' },
    { title: 'LLM 파인튜닝하면서 알게 된 것들 공유합니다', tag: '정보' },
    { title: '요즘 가장 자주 쓰는 AI 도구가 뭔가요?', tag: '토론' },
    { title: '로컬에서 LLM 돌려본 후기 (feat. 맥북)', tag: '후기' },
  ],
  news: [
    { title: '국내 AI 산업 동향, 함께 살펴볼 키워드', tag: '산업' },
    { title: '새로운 오픈소스 모델, 무엇을 확인해야 할까?', tag: '모델' },
    { title: 'AI 반도체 시장에서 주목하는 기술들', tag: '기술' },
    { title: '멀티모달 AI, 텍스트를 넘어서는 가능성', tag: '리서치' },
    { title: 'AI 에이전트의 현재와 앞으로의 과제', tag: '트렌드' },
  ],
  promo: [
    { title: '직접 만든 AI 회의록 서비스를 소개합니다 🚀', tag: '서비스' },
    { title: '함께 공부할 대학생 AI 학회 멤버를 모집해요', tag: '모집' },
    { title: '사이드 프로젝트 함께하실 프론트엔드 개발자!', tag: '팀빌딩' },
    { title: '주말에 같이 만드는 AI 프로젝트 스터디', tag: '스터디' },
    { title: '프롬프트를 모아 보는 작은 도구를 만들었어요', tag: '서비스' },
  ],
  free: [
    { title: '오늘 다들 뭐 하시나요? ☕', tag: '일상' },
    { title: '개발용 노트북 추천 부탁드립니다', tag: '질문' },
    { title: '졸업 앞두고 진로 고민이 많네요', tag: '고민' },
    { title: '집중 잘 되는 나만의 플레이리스트 공유', tag: '일상' },
    { title: '드디어 사이드 프로젝트 첫 배포 했어요!', tag: '일상' },
  ],
}
const names = ['텐서한스푼', '모델탐험가', '코딩하는감자', '뉴런', '개발새싹']
export const initialPosts: Post[] = boards.flatMap((board, b) =>
  titles[board.id].map((item, i) => ({
    id: `${board.id}-${i + 1}`,
    board: board.id,
    ...item,
    author: names[(b + i) % names.length],
    createdAt: new Date(Date.now() - (i * 23 + b * 7 + 5) * 60000).toISOString(),
    likes: [32, 18, 45, 27, 12][i] + b * 3,
    commentCount: [12, 8, 16, 24, 6][i],
    comments: [],
    content: `ROKAI에서 함께 이야기하고 싶은 주제입니다.\n\n${item.title}\n\n여러분은 어떻게 생각하시나요? 경험이나 유용한 자료가 있다면 댓글로 편하게 나눠 주세요. 함께 배우고 성장할 수 있으면 좋겠습니다.\n\n※ 화면 구성을 보여주기 위한 예시 게시글입니다. 실제 소식이나 모집 공고가 아닙니다.`,
  })),
)

export const featured: Post[] = [
  {
    id: 'feature-chip',
    title: 'AI 반도체 경쟁,\n차세대 인프라에 주목하다',
    tag: 'AI 인사이트',
    image: '/images/chip.jpg',
    content:
      'AI 모델이 발전할수록 이를 뒷받침하는 컴퓨팅 인프라에 대한 관심도 커지고 있습니다.\n\n반도체 설계부터 메모리, 전력 효율까지. AI를 움직이는 기술에는 어떤 것들이 있을까요? ROKAI에서 함께 이야기해 보세요.\n\n이 글은 메인 화면 시연을 위한 예시 콘텐츠이며, 실제 보도 기사가 아닙니다.',
  },
  {
    id: 'feature-server',
    title: 'AI 데이터센터의 미래',
    tag: '인프라',
    image: '/images/server.jpg',
    content:
      'AI를 위한 데이터센터에는 연산 성능뿐 아니라 냉각, 전력, 네트워크를 함께 고려하는 설계가 필요합니다. 여러분이 관심 있는 인프라 기술을 나눠 주세요.\n\n화면 시연을 위한 예시 콘텐츠입니다.',
  },
  {
    id: 'feature-robot',
    title: '로봇과 인공지능의 결합',
    tag: '로보틱스',
    image: '/images/robot.jpg',
    content:
      '디지털 세계를 넘어 현실에서 움직이는 AI. 로봇과 인공지능의 만남이 만들 수 있는 변화를 함께 이야기해 봅니다.\n\n화면 시연을 위한 예시 콘텐츠입니다.',
  },
  {
    id: 'feature-dev',
    title: 'AI 시대, 개발자의 역할',
    tag: '개발 이야기',
    image: '/images/developer.jpg',
    content:
      'AI와 함께 개발하는 일상에서 우리는 어떤 역량을 더 키워야 할까요? 문제를 정의하고 결과를 검증하는 자신만의 방법을 공유해 주세요.\n\n화면 시연을 위한 예시 콘텐츠입니다.',
  },
].map((item) => ({
  ...item,
  board: 'news',
  author: 'ROKAI 에디터',
  createdAt: new Date().toISOString(),
  likes: 0,
  commentCount: 0,
  comments: [],
}))

export function timeAgo(date: string, now = Date.now()) {
  const minutes = Math.max(0, Math.floor((now - new Date(date).getTime()) / 60000))
  if (minutes < 1) return '방금 전'
  if (minutes < 60) return `${minutes}분 전`
  if (minutes < 1440) return `${Math.floor(minutes / 60)}시간 전`
  return new Intl.DateTimeFormat('ko-KR', {
    month: 'numeric',
    day: 'numeric',
    timeZone: 'Asia/Seoul',
  }).format(new Date(date))
}
