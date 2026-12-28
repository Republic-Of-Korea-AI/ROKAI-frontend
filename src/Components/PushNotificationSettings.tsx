import { useEffect, useRef, useState } from 'react'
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

export default function PushNotificationSettings({ userId }: { userId: string }) {
  const [config, setConfig] = useState<PushConfig | null>(null)
  const [enabled, setEnabled] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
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
    setEnabled(false)
    if (!supported) return
    void (async () => {
      const settings = await api<PushConfig>('/push/config')
      if (!isCurrent()) return
      setConfig(settings)
      if (
        !settings.enabled ||
        Notification.permission !== 'granted' ||
        (await pushOwner()) !== userId
      )
        return
      const registration = await pushRegistration()
      const subscription = await registration.pushManager.getSubscription()
      if (subscription) {
        await syncPush(userId, subscription, isCurrent)
        if (isCurrent()) setEnabled(true)
      }
    })().catch((err) => {
      if (isCurrent()) setError(err.message)
    })
    const refresh = () => {
      if (document.visibilityState === 'visible') setRevision((r) => r + 1)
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
      if (isCurrent()) setEnabled(!enabled)
    } catch (err) {
      if (isCurrent()) setError(err instanceof Error ? err.message : '알림 설정에 실패했습니다.')
    } finally {
      if (isCurrent()) setBusy(false)
    }
  }
  return (
    <div className="push-settings">
      <strong>채팅·댓글 기기 알림</strong>
      {!supported ? (
        <p>
          아이폰은 Safari에서 홈 화면에 추가한 앱으로 열어 주세요. iOS 16.4 이상과 알림 권한이
          필요합니다.
        </p>
      ) : (
        <>
          <p>
            {enabled
              ? '이 기기에서 새 채팅과 댓글 알림을 받습니다.'
              : '앱을 보고 있지 않을 때도 새 채팅과 내 글의 댓글을 알려드려요.'}
          </p>
          <button disabled={busy || !config?.enabled} onClick={() => void toggle()}>
            {busy ? '알림 설정 중…' : enabled ? '이 기기 알림 끄기' : '이 기기 알림 켜기'}
          </button>
          {config && !config.enabled && <p>기기 알림 서버 설정을 준비 중입니다.</p>}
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
  )
}
