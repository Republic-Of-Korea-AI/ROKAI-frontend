import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { api } from '../lib/api'
import {
  disablePush,
  enablePush,
  pushOwner,
  pushRegistration,
  pushSupported,
  syncPush,
  type PushConfig,
} from '../pwa/push'

function preference(userId: string, name: string, value?: string) {
  try {
    const key = `rokai-push-${name}:${userId}`
    if (value !== undefined) localStorage.setItem(key, value)
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

export default function PushNotificationSettings({ userId }: { userId: string }) {
  const [config, setConfig] = useState<PushConfig | null>(null)
  const [enabled, setEnabled] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [intro, setIntro] = useState(false)
  const manual = useRef(false)
  const [revision, setRevision] = useState(0)
  const owner = useRef(userId)
  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])
  owner.current = userId
  const supported = pushSupported()
  useEffect(() => {
    let current = true
    const isCurrent = () => current && owner.current === userId
    if (!supported || manual.current) return
    setEnabled(false)
    setBusy(true)
    setError('')
    void (async () => {
      const settings = await api<PushConfig>('/push/config')
      if (!isCurrent()) return
      setConfig(settings)
      if (!settings.enabled) return
      const optedOut = preference(userId, 'preference') === 'off'
      setIntro(!optedOut && preference(userId, 'intro') !== 'seen')
      // Use the default-on preference only after the OS has already granted permission.
      // Never call requestPermission() outside the user's explicit button gesture.
      if (optedOut || Notification.permission !== 'granted') return
      const registration = await pushRegistration()
      const subscription = await registration.pushManager.getSubscription()
      if (!isCurrent()) return
      if (subscription && (await pushOwner()) === userId)
        await syncPush(userId, subscription, isCurrent)
      else await enablePush(userId, settings, isCurrent)
      if (isCurrent()) setEnabled(true)
    })()
      .catch((err) => {
        if (isCurrent()) setError(err.message)
      })
      .finally(() => {
        if (isCurrent()) setBusy(false)
      })
    const refresh = () => {
      if (!manual.current && document.visibilityState === 'visible') setRevision((r) => r + 1)
    }
    document.addEventListener('visibilitychange', refresh)
    return () => {
      current = false
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [userId, supported, revision])
  async function toggle() {
    if (!config || busy) return
    const currentOwner = userId
    const isCurrent = () => mounted.current && owner.current === currentOwner
    manual.current = true
    // Must be invoked directly in the button gesture for iOS Home Screen apps.
    const permission = enabled ? undefined : Notification.requestPermission()
    setBusy(true)
    setError('')
    try {
      if (enabled) await disablePush(currentOwner, isCurrent)
      else {
        if ((await permission) !== 'granted')
          throw new Error(
            '알림이 허용되지 않았습니다. 휴대전화 설정에서 ROKAI 또는 브라우저의 알림을 허용해 주세요.',
          )
        await enablePush(currentOwner, config, isCurrent)
      }
      if (isCurrent()) {
        preference(userId, 'preference', enabled ? 'off' : 'on')
        preference(userId, 'intro', 'seen')
        setIntro(false)
        setEnabled(!enabled)
      }
    } catch (err) {
      if (isCurrent()) setError(err instanceof Error ? err.message : '알림 설정에 실패했습니다.')
    } finally {
      manual.current = false
      if (isCurrent()) setBusy(false)
    }
  }
  function dismissIntro() {
    preference(userId, 'intro', 'seen')
    setIntro(false)
  }
  return (
    <>
      {intro &&
        createPortal(
          <aside className="push-welcome" role="region" aria-label="알림 설정 안내">
            <strong>
              {enabled ? '채팅·댓글·친구 수락 알림이 켜져 있어요' : '새 채팅·댓글·친구 수락 알림을 받아보세요'}
            </strong>
            <p>알림은 기본으로 사용합니다. 처음에는 휴대전화의 알림 권한을 허용해 주세요.</p>
            <p>알림은 언제든 상단 종 버튼에서 끌 수 있어요.</p>
            {error && (
              <p role="status">
                설정을 완료하지 못했습니다. 종 버튼에서 오류 내용을 확인해 주세요.
              </p>
            )}
            <div>
              {!enabled && (
                <button
                  className="push-welcome-enable"
                  disabled={busy}
                  onClick={() => void toggle()}
                >
                  {busy ? '알림 설정 중…' : '알림 허용하기'}
                </button>
              )}
              <button onClick={dismissIntro}>{enabled ? '확인' : '나중에'}</button>
            </div>
          </aside>,
          document.body,
        )}
      <div className="push-settings">
        <strong>채팅·댓글·친구 수락 기기 알림</strong>
        {!supported ? (
          <p>
            아이폰은 Safari에서 홈 화면에 추가한 앱으로 열어 주세요. iOS 16.4 이상과 알림 권한이
            필요합니다.
          </p>
        ) : (
          <>
            <p>
              {enabled
                ? '이 기기에서 채팅·댓글·친구 수락 알림을 받습니다.'
                : '앱을 보고 있지 않을 때도 새 채팅, 댓글과 답장, 친구 요청 수락을 알려드려요.'}
            </p>
            <button disabled={busy || !config?.enabled} onClick={() => void toggle()}>
              {busy ? '알림 설정 중…' : enabled ? '이 기기 알림 끄기' : '이 기기 알림 켜기'}
            </button>
            {config && !config.enabled && <p>기기 알림 서버 설정을 준비 중입니다.</p>}
            <details className="push-display-help">
              <summary>소리만 나고 화면 알림이 안 보이나요?</summary>
              <p>
                아이폰: 설정 → 알림 → ROKAI에서 배너와 잠금 화면 표시를 켜 주세요. 집중 모드도
                확인해 주세요.
              </p>
              <p>
                갤럭시: 설정 → 알림 → 앱 알림에서 ROKAI(또는 사용 브라우저)를 선택하고 팝업 표시를
                켜 주세요. 메뉴 이름은 OS 버전에 따라 다를 수 있어요.
              </p>
              <p>화면 배너 표시는 휴대전화 설정을 따르며 앱에서 강제로 켤 수 없습니다.</p>
            </details>
            {error && (
              <p role="alert">
                {error}{' '}
                <button
                  onClick={() => {
                    setError('')
                    setRevision((r) => r + 1)
                  }}
                >
                  다시 확인
                </button>
              </p>
            )}
          </>
        )}
      </div>
    </>
  )
}
