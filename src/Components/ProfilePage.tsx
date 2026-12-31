import {
  changeFriend as submitFriend,
  friendVersion,
  reconcileFriend,
  useFriendChanges,
  type FriendAction,
} from '../lib/optimisticFriends'
import LoadingSpinner from './LoadingSpinner'
import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, Camera, LockKeyhole } from 'lucide-react'
import type { Community } from '../hooks/useCommunity'
import type { Post } from '../types'
import { api } from '../lib/api'
import { mediaUrl } from '../lib/backend'
import { postPath } from '../seo/routes'
import { AuthContent } from './AuthDialog'
import AppLink from './AppLink'
import MemberAvatar from './MemberAvatar'
import ProfileFriends from './ProfileFriends'
import ProfileEditor from './ProfileEditor'
import { prepareImage } from '../lib/imageUpload'
import './profile-page.css'

type Profile = {
  id: string
  nickname: string
  role: string
  avatarUrl: string | null
  postCount: number
  followerCount: number
  followingCount: number
  following: boolean
  own: boolean
  coverUrl: string | null
  friendCount: number
  friendship: 'NONE' | 'OUTGOING' | 'INCOMING' | 'FRIEND'
}
type ProfileTab = 'posts' | 'info' | 'friends'

export default function ProfilePage({
  community,
  memberId,
  onHome,
  onManage,
  onProfile,
  onPost,
  onLogin,
}: {
  community: Community
  memberId?: string | null
  onHome: () => void
  onManage: () => void
  onProfile: (id: string) => void
  onPost: (id: string) => void
  onLogin: () => void
}) {
  const { user, sessionReady } = community
  const id = memberId || user?.id
  const activeId = useRef(id)
  activeId.current = id
  const own = !!user && id === user.id
  const [profileData, setProfile] = useState<Profile | null>(null)
  const friendChanges = useFriendChanges(user?.id)
  const friendChange = id ? friendChanges.get(id) : undefined
  const profile =
    profileData && friendChange
      ? {
          ...profileData,
          friendship: friendChange.state,
          friendCount: Math.max(
            0,
            (profileData.friendCount ?? 0) +
              Number(friendChange.state === 'FRIEND') -
              Number(profileData.friendship === 'FRIEND'),
          ),
        }
      : profileData
  const [posts, setPosts] = useState<Post[]>([])
  const [total, setTotal] = useState(0)
  const [tab, setTab] = useState<ProfileTab>('posts')
  const [editingInfo, setEditingInfo] = useState(false)
  const [infoNotice, setInfoNotice] = useState('')
  const [photoKind, setPhotoKind] = useState<'avatar' | 'cover'>('avatar')
  const [loading, setLoading] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [retry, setRetry] = useState(0)
  const [progress, setProgress] = useState<number | null>(null)
  const [photo, setPhoto] = useState<{ file: File; url: string; originalSize: number } | null>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  const coverInput = useRef<HTMLInputElement>(null)
  const friendRevision = useRef(0)
  const actionLock = useRef(false)
  const mounted = useRef(true)
  const generation = useRef(0)
  const compression = useRef<AbortController | null>(null)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      compression.current?.abort()
    }
  }, [])
  useEffect(() => {
    if (!own || !id) return
    let active = true
    const adjust = (event: Event) => {
      const detail = (event as CustomEvent<{ userId: string; delta: number }>).detail
      if (detail.userId !== user?.id) return
      friendRevision.current++
      setProfile((p) =>
        p ? { ...p, friendCount: Math.max(0, (p.friendCount ?? 0) + detail.delta) } : p,
      )
    }
    const sync = () => {
      const revision = friendRevision.current
      void api<Profile>(`/profiles/${id}`)
        .then((p) => {
          if (active && revision === friendRevision.current) setProfile(p)
        })
        .catch((error: Error) => {
          if (active) setError(error.message)
        })
    }
    window.addEventListener('rokai-friend-count-changed', adjust)
    window.addEventListener('rokai-friends-updated', sync)
    return () => {
      active = false
      window.removeEventListener('rokai-friend-count-changed', adjust)
      window.removeEventListener('rokai-friends-updated', sync)
    }
  }, [own, id, user?.id])
  useEffect(
    () => () => {
      if (photo) URL.revokeObjectURL(photo.url)
    },
    [photo],
  )

  useEffect(() => {
    if (!id || !sessionReady) return
    let active = true
    const readVersion = friendVersion()
    setProfile(null)
    api<Profile>(`/profiles/${id}`)
      .then((p) => {
        if (active) {
          reconcileFriend(user?.id, id, readVersion, p.friendship)
          setProfile(p)
        }
      })
      .catch((e) => {
        if (active) setError(e.message)
      })
    return () => {
      active = false
    }
  }, [id, sessionReady, retry])

  useEffect(() => {
    const current = ++generation.current
    if (!id || !sessionReady) return
    setLoading(true)
    setError('')
    setPosts([])
    setTotal(0)
    const request = api<{ posts: Post[]; total: number }>(`/profiles/${id}/posts`, {
      cache: 'board',
    }).then((data) => {
      if (current === generation.current && mounted.current) {
        setPosts(data.posts)
        setTotal(data.total)
      }
    })
    request
      .catch((e) => {
        if (current === generation.current && mounted.current) setError(e.message)
      })
      .finally(() => {
        if (current === generation.current && mounted.current) setLoading(false)
      })
    return () => {
      generation.current++
    }
  }, [id, sessionReady, retry])

  async function run(action: () => Promise<void>) {
    if (actionLock.current) return
    actionLock.current = true
    setBusy(true)
    setError('')
    try {
      await action()
    } catch (e) {
      if (mounted.current && activeId.current === id) setError((e as Error).message)
    } finally {
      actionLock.current = false
      if (mounted.current) setBusy(false)
    }
  }
  function changeFriend(action: FriendAction) {
    if (!profile || !user || !id) return
    submitFriend(
      user.id,
      { id, nickname: profile.nickname, avatarUrl: profile.avatarUrl },
      action,
      profile.friendship ?? 'NONE',
    )
  }
  async function choosePhoto(file?: File, kind: 'avatar' | 'cover' = 'avatar') {
    if (!file) return
    setPhoto(null)
    setPhotoKind(kind)
    await run(async () => {
      setProgress(0)
      compression.current = new AbortController()
      try {
        const result = await prepareImage(file, kind, {
          signal: compression.current.signal,
          onProgress: (value) => {
            if (mounted.current) setProgress(value)
          },
        })
        if (mounted.current)
          setPhoto({ file: result, url: URL.createObjectURL(result), originalSize: file.size })
      } finally {
        if (mounted.current) setProgress(null)
      }
    })
  }
  async function loadMore() {
    const current = generation.current
    await run(async () => {
      const data = await api<{ posts: Post[]; total: number }>(
        `/profiles/${id}/posts?offset=${posts.length}`,
      )
      if (current === generation.current && mounted.current) {
        setPosts((old) => [...old, ...data.posts.filter((p) => !old.some((o) => o.id === p.id))])
        setTotal(data.total)
      }
    })
  }
  return (
    <section className="post-list-section panel profile-page social-profile">
      <AppLink className="back-link" href="/" onNavigate={onHome}>
        <ArrowLeft size={14} /> 홈으로
      </AppLink>
      <h1>{!memberId || own ? '내 프로필' : '회원 프로필'}</h1>
      {!sessionReady ? (
        <LoadingSpinner label="프로필을 불러오는 중…" />
      ) : !id ? (
        <AuthContent community={community} onClose={onHome} onManage={onManage} />
      ) : (
        <>
          {busy && <LoadingSpinner label="변경 사항을 반영하는 중…" />}
          {!profile && !error && <LoadingSpinner label="프로필을 불러오는 중…" />}
          {profile && (
            <>
              <div className="profile-cover">
                {(photoKind === 'cover' && photo ? photo.url : profile.coverUrl) && (
                  <img
                    src={photoKind === 'cover' && photo ? photo.url : mediaUrl(profile.coverUrl!)}
                    alt="커버 사진"
                  />
                )}
                {own && (
                  <div className="profile-cover-actions">
                    <input
                      ref={coverInput}
                      hidden
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      aria-label="커버 사진 선택"
                      onChange={(e) => {
                        void choosePhoto(e.target.files?.[0], 'cover')
                        e.target.value = ''
                      }}
                    />
                    <button
                      className="secondary-button"
                      disabled={busy}
                      onClick={() => coverInput.current?.click()}
                    >
                      <Camera size={16} /> {profile.coverUrl ? '커버 사진 변경' : '커버 사진 추가'}
                    </button>
                    {profile.coverUrl && (
                      <button
                        className="secondary-button"
                        disabled={busy}
                        onClick={() =>
                          void run(async () => {
                            const updated = await api<Profile>('/profiles/me/cover', {
                              method: 'DELETE',
                            })
                            if (mounted.current) {
                              setProfile(updated)
                              setPhoto(null)
                            }
                          })
                        }
                      >
                        커버 삭제
                      </button>
                    )}
                  </div>
                )}
              </div>
              <div className="social-profile-header">
                <div className="profile-photo">
                  <MemberAvatar
                    src={photoKind === 'avatar' && photo ? photo.url : profile.avatarUrl}
                  />
                </div>
                <div className="social-profile-summary">
                  <h2>{profile.nickname} 님</h2>
                  <button className="profile-friend-count" onClick={() => setTab('friends')}>
                    친구 <strong>{profile.friendCount ?? 0}</strong>명
                  </button>
                </div>
                {!own && (
                  <div className="profile-relationship-actions">
                    {profile.friendship === 'OUTGOING' && (
                      <small className="friend-request-status" role="status">
                        친구 신청됨 · 수락 대기
                      </small>
                    )}
                    <button
                      className={
                        profile.friendship === 'NONE' || !profile.friendship
                          ? 'primary-button'
                          : 'secondary-button'
                      }
                      disabled={busy}
                      onClick={() =>
                        user
                          ? (() => {
                              const action =
                                profile.friendship === 'FRIEND'
                                  ? 'remove'
                                  : profile.friendship === 'OUTGOING'
                                    ? 'cancel'
                                    : profile.friendship === 'INCOMING'
                                      ? 'accept'
                                      : 'request'
                              changeFriend(action)
                            })()
                          : onLogin()
                      }
                    >
                      {!user
                        ? '로그인하고 친구 추가'
                        : profile.friendship === 'FRIEND'
                          ? '친구 삭제'
                          : profile.friendship === 'OUTGOING'
                            ? '친구 요청 취소'
                            : profile.friendship === 'INCOMING'
                              ? '친구 요청 수락'
                              : '친구 추가'}
                    </button>
                    {profile.friendship === 'INCOMING' && (
                      <button
                        className="text-button"
                        disabled={busy}
                        onClick={() => changeFriend('decline')}
                      >
                        요청 거절
                      </button>
                    )}
                  </div>
                )}
              </div>
              {own && (
                <div className="profile-settings">
                  <input
                    ref={fileInput}
                    hidden
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    aria-label="프로필 사진 선택"
                    onChange={(e) => {
                      void choosePhoto(e.target.files?.[0])
                      e.target.value = ''
                    }}
                  />
                  <button
                    className="secondary-button"
                    disabled={busy}
                    onClick={() => fileInput.current?.click()}
                  >
                    <Camera size={16} /> 프로필 사진 변경
                  </button>
                  {profile.avatarUrl && (
                    <button
                      className="text-button"
                      disabled={busy}
                      onClick={() =>
                        void run(async () => {
                          const updated = await api<Profile>('/profiles/me/avatar', {
                            method: 'DELETE',
                          })
                          if (mounted.current) {
                            setProfile(updated)
                            setPhoto(null)
                          }
                          await community.refresh()
                        })
                      }
                    >
                      사진 삭제
                    </button>
                  )}
                  {photo && (
                    <>
                      <button
                        className="primary-button"
                        disabled={busy}
                        onClick={() =>
                          void run(async () => {
                            const form = new FormData()
                            form.append('file', photo.file, photo.file.name)
                            const updated = await api<Profile>(`/profiles/me/${photoKind}`, {
                              method: 'POST',
                              body: form,
                            })
                            if (mounted.current) {
                              setProfile(updated)
                              setPhoto(null)
                            }
                            await community.refresh()
                          })
                        }
                      >
                        {photoKind === 'cover' ? '커버 저장' : '사진 저장'}
                      </button>
                      <button
                        disabled={busy}
                        className="text-button"
                        onClick={() => setPhoto(null)}
                      >
                        선택 취소
                      </button>
                      <p className="profile-photo-note">
                        {Math.ceil(photo.originalSize / 1024)}KB →{' '}
                        {Math.ceil(photo.file.size / 1024)}KB · 저장하면 프로필에 적용됩니다.
                      </p>
                    </>
                  )}
                  {progress !== null && <p role="status">사진 압축 중… {Math.round(progress)}%</p>}
                </div>
              )}
            </>
          )}
          {error && (
            <div className="form-error" role="alert">
              {error}{' '}
              <button
                className="text-button"
                disabled={busy || loading}
                onClick={() => setRetry((n) => n + 1)}
              >
                다시 불러오기
              </button>
            </div>
          )}
          <div className="profile-tabs" role="tablist" aria-label="프로필 메뉴">
            {(
              [
                ['posts', '게시물'],
                ['info', '정보'],
                ['friends', '친구'],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                id={`profile-tab-${value}`}
                role="tab"
                aria-selected={tab === value}
                aria-controls={`profile-panel-${value}`}
                tabIndex={tab === value ? 0 : -1}
                onClick={() => setTab(value)}
                onKeyDown={(e) => {
                  const keys: ProfileTab[] = ['posts', 'info', 'friends']
                  let next: ProfileTab | undefined
                  if (e.key === 'ArrowRight') next = keys[(keys.indexOf(tab) + 1) % 3]
                  if (e.key === 'ArrowLeft') next = keys[(keys.indexOf(tab) + 2) % 3]
                  if (e.key === 'Home') next = 'posts'
                  if (e.key === 'End') next = 'friends'
                  if (next) {
                    e.preventDefault()
                    setTab(next)
                    document.getElementById(`profile-tab-${next}`)?.focus()
                  }
                }}
              >
                {label}
              </button>
            ))}
          </div>
          {tab === 'info' && profile && (
            <section
              className="profile-information"
              role="tabpanel"
              id="profile-panel-info"
              aria-labelledby="profile-tab-info"
            >
              <div className="profile-information-heading">
                <h2>정보</h2>
                {own && (
                  <button
                    type="button"
                    className="secondary-button"
                    onClick={() => {
                      setInfoNotice('')
                      setEditingInfo(true)
                    }}
                  >
                    개인정보 수정
                  </button>
                )}
              </div>
              {own && infoNotice && (
                <p className="profile-info-notice" role="status">
                  {infoNotice}
                </p>
              )}
              {own && user && editingInfo && (
                <ProfileEditor
                  key={user.id}
                  userId={user.id}
                  onSave={community.updateProfile}
                  onClose={() => setEditingInfo(false)}
                  onSaved={(result) => {
                    setProfile((current) =>
                      current ? { ...current, nickname: result.user.nickname } : current,
                    )
                    setPosts((current) =>
                      current.map((post) =>
                        post.authorId === result.user.id
                          ? { ...post, author: result.user.nickname }
                          : post,
                      ),
                    )
                    setEditingInfo(false)
                    setInfoNotice('개인정보를 저장했습니다.')
                  }}
                />
              )}
              <dl>
                <div>
                  <dt>닉네임</dt>
                  <dd>{profile.nickname}</dd>
                </div>
                <div>
                  <dt>회원 구분</dt>
                  <dd>{profile.role === 'ADMIN' ? '관리자' : '회원'}</dd>
                </div>
                <div>
                  <dt>게시물</dt>
                  <dd>{profile.postCount}개</dd>
                </div>
                {own && (
                  <>
                    <div>
                      <dt>이름(실명)</dt>
                      <dd>{user?.realName || '비공개(미입력)'}</dd>
                    </div>
                    <div>
                      <dt>생년월일</dt>
                      <dd>{user?.birthDate || '비공개(미입력)'}</dd>
                    </div>
                    <div>
                      <dt>성별</dt>
                      <dd>
                        {
                          {
                            MALE: '남성',
                            FEMALE: '여성',
                            OTHER: '기타',
                            UNSPECIFIED: '응답하지 않음',
                          }[user?.gender || 'UNSPECIFIED']
                        }
                      </dd>
                    </div>
                    <div>
                      <dt>이메일</dt>
                      <dd>{user?.email}</dd>
                    </div>
                  </>
                )}
              </dl>
              {own ? (
                <div className="profile-settings">
                  {user?.role === 'ADMIN' && (
                    <button className="secondary-button" onClick={onManage}>
                      회원 관리
                    </button>
                  )}
                  <button
                    className="text-button"
                    disabled={busy}
                    onClick={() =>
                      void run(async () => {
                        await community.logout()
                        onHome()
                      })
                    }
                  >
                    로그아웃
                  </button>
                </div>
              ) : (
                <button
                  className="secondary-button"
                  disabled={busy}
                  onClick={() =>
                    user
                      ? void run(async () => {
                          const updated = await api<Profile>(`/profiles/${id}/follow`, {
                            method: 'PUT',
                            body: { enabled: !profile.following },
                          })
                          if (mounted.current) setProfile(updated)
                        })
                      : onLogin()
                  }
                >
                  {profile.following ? '팔로잉 취소' : '팔로우'}
                </button>
              )}
            </section>
          )}
          {tab === 'posts' && (
            <div
              className="profile-feed"
              id="profile-panel-posts"
              role="tabpanel"
              aria-labelledby="profile-tab-posts"
            >
              <h2>{own ? '내가 쓴 게시물' : '게시물'}</h2>
              {own && (
                <p className="profile-photo-note">
                  숨긴 게시물은 본인만 볼 수 있으며, 게시판·검색에서도 다른 사람에게 표시되지
                  않습니다.
                </p>
              )}
              {loading ? (
                <LoadingSpinner label="게시물을 불러오는 중…" />
              ) : (
                <>
                  {!posts.length && !error && (
                    <p className="empty-state">아직 게시물이 없습니다.</p>
                  )}
                  <div className="profile-post-grid">
                    {posts.map((post) => (
                      <article className="profile-post" key={post.id}>
                        {post.hidden && (
                          <span className="private-badge">
                            <LockKeyhole size={13} /> 나만 보기
                          </span>
                        )}
                        <AppLink href={postPath(post.id)} onNavigate={() => onPost(post.id)}>
                          <h3>{post.title}</h3>
                          <p>{post.content}</p>
                        </AppLink>
                        <div className="profile-post-meta">
                          좋아요 {post.likes} · 댓글 {post.commentCount}
                        </div>
                        {own && (
                          <button
                            className="text-button"
                            disabled={busy}
                            aria-label={`${post.title} ${post.hidden ? '다시 공개' : '숨기기'}`}
                            onClick={() =>
                              void run(async () => {
                                const updated = await api<Post>(`/posts/${post.id}/visibility`, {
                                  method: 'PUT',
                                  body: { hidden: !post.hidden },
                                })
                                if (mounted.current)
                                  setPosts((old) =>
                                    old.map((p) => (p.id === updated.id ? updated : p)),
                                  )
                                await community.refresh()
                              })
                            }
                          >
                            {post.hidden ? '다시 공개' : '숨기기'}
                          </button>
                        )}
                      </article>
                    ))}
                  </div>
                </>
              )}
              {!loading && posts.length < total && (
                <button
                  className="secondary-button"
                  disabled={busy}
                  onClick={() => void loadMore()}
                >
                  더 보기
                </button>
              )}
            </div>
          )}
          {tab === 'friends' && (
            <div role="tabpanel" id="profile-panel-friends" aria-labelledby="profile-tab-friends">
              <ProfileFriends key={id} id={id} own={own} onProfile={onProfile} />
            </div>
          )}
        </>
      )}
    </section>
  )
}
