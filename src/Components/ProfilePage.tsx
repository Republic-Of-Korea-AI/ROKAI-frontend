import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, Camera, LockKeyhole } from 'lucide-react'
import type { Community } from '../hooks/useCommunity'
import type { Post } from '../types'
import { api } from '../lib/api'
import { postPath } from '../seo/routes'
import { AuthContent } from './AuthDialog'
import AppLink from './AppLink'
import MemberAvatar from './MemberAvatar'
import ConnectionsDialog from './ConnectionsDialog'
import compressionWorkerUrl from 'browser-image-compression/dist/browser-image-compression.js?url'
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
}
type ConnectionKind = 'followers' | 'following'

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
  const own = !!user && id === user.id
  const [profile, setProfile] = useState<Profile | null>(null)
  const [posts, setPosts] = useState<Post[]>([])
  const [total, setTotal] = useState(0)
  const [connections, setConnections] = useState<ConnectionKind | null>(null)
  const [loading, setLoading] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [retry, setRetry] = useState(0)
  const [progress, setProgress] = useState<number | null>(null)
  const [photo, setPhoto] = useState<{ file: File; url: string; originalSize: number } | null>(null)
  const fileInput = useRef<HTMLInputElement>(null)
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
  useEffect(
    () => () => {
      if (photo) URL.revokeObjectURL(photo.url)
    },
    [photo],
  )

  useEffect(() => {
    if (!id || !sessionReady) return
    let active = true
    setProfile(null)
    api<Profile>(`/profiles/${id}`)
      .then((p) => {
        if (active) setProfile(p)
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
    const request = api<{ posts: Post[]; total: number }>(`/profiles/${id}/posts`).then((data) => {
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
    setBusy(true)
    setError('')
    try {
      await action()
    } catch (e) {
      if (mounted.current) setError((e as Error).message)
    } finally {
      if (mounted.current) setBusy(false)
    }
  }
  async function choosePhoto(file?: File) {
    if (!file) return
    await run(async () => {
      if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type))
        throw new Error('JPG, PNG, WebP 사진을 선택해 주세요.')
      if (file.size > 10 * 1024 * 1024) throw new Error('원본 사진은 10MB 이하로 선택해 주세요.')
      setProgress(0)
      compression.current = new AbortController()
      try {
        const { default: compress } = await import('browser-image-compression')
        const result = await compress(file, {
          maxSizeMB: 0.35,
          maxWidthOrHeight: 1024,
          fileType: 'image/jpeg',
          useWebWorker: true,
          libURL: new URL(compressionWorkerUrl, window.location.href).href,
          preserveExif: false,
          signal: compression.current.signal,
          onProgress: (value) => {
            if (mounted.current) setProgress(value)
          },
        })
        if (result.size > 512 * 1024)
          throw new Error('사진을 충분히 압축하지 못했습니다. 다른 사진을 선택해 주세요.')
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
        <p role="status">프로필을 불러오는 중…</p>
      ) : !id ? (
        <AuthContent community={community} onClose={onHome} onManage={onManage} />
      ) : (
        <>
          {profile && (
            <>
              <div className="social-profile-header">
                <div className="profile-photo">
                  <MemberAvatar src={photo?.url || profile.avatarUrl} />
                </div>
                <div className="social-profile-summary">
                  <h2>{profile.nickname} 님</h2>
                  <span className="auth-role">{profile.role === 'ADMIN' ? '관리자' : '회원'}</span>
                  {own && <p>{user?.email}</p>}
                  <div className="profile-stats" aria-label="프로필 활동">
                    {(
                      [
                        ['posts', '게시물', profile.postCount],
                        ['followers', '팔로워', profile.followerCount],
                        ['following', '팔로잉', profile.followingCount],
                      ] as const
                    ).map(([value, label, count]) => (
                      <button
                        key={value}
                        aria-haspopup={value === 'posts' ? undefined : 'dialog'}
                        onClick={() =>
                          value === 'posts'
                            ? document
                                .getElementById('profile-posts')
                                ?.scrollIntoView({ behavior: 'smooth', block: 'start' })
                            : setConnections(value)
                        }
                      >
                        {label} <strong>{count}</strong>
                      </button>
                    ))}
                  </div>
                  {!own && (
                    <button
                      className={profile.following ? 'secondary-button' : 'primary-button'}
                      disabled={busy}
                      onClick={() =>
                        user
                          ? void run(async () => {
                              const updated = await api<Profile>(`/profiles/${id}/follow`, {
                                method: 'PUT',
                                body: { enabled: !profile.following },
                              })
                              if (mounted.current) {
                                setProfile(updated)
                              }
                            })
                          : onLogin()
                      }
                    >
                      {!user ? '로그인하고 팔로우' : profile.following ? '팔로잉 취소' : '팔로우'}
                    </button>
                  )}
                </div>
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
                            form.append('file', photo.file, 'profile.jpg')
                            const updated = await api<Profile>('/profiles/me/avatar', {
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
                        사진 저장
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
          <div className="profile-feed" id="profile-posts">
            <h2>{own ? '내가 쓴 게시물' : '게시물'}</h2>
            {own && (
              <p className="profile-photo-note">
                숨긴 게시물은 본인만 볼 수 있으며, 게시판·검색에서도 다른 사람에게 표시되지
                않습니다.
              </p>
            )}
            {loading ? (
              <p role="status">불러오는 중…</p>
            ) : (
              <>
                {!posts.length && !error && <p className="empty-state">아직 게시물이 없습니다.</p>}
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
              <button className="secondary-button" disabled={busy} onClick={() => void loadMore()}>
                더 보기
              </button>
            )}
          </div>
          {connections && (
            <ConnectionsDialog
              memberId={id}
              kind={connections}
              onClose={() => setConnections(null)}
              onProfile={(personId) => {
                setConnections(null)
                onProfile(personId)
              }}
            />
          )}
        </>
      )}
    </section>
  )
}
