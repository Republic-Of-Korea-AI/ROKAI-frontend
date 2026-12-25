import { useEffect, useRef, useState } from 'react'
import SpeechRecognition, { useSpeechRecognition } from 'react-speech-recognition'
import { Mic, MicOff } from 'lucide-react'

export default function ChatSpeech({
  value,
  onChange,
  disabled,
}: {
  value: string
  onChange: (value: string) => void
  disabled: boolean
}) {
  const {
    transcript,
    listening,
    resetTranscript,
    browserSupportsSpeechRecognition,
    isMicrophoneAvailable,
  } = useSpeechRecognition()
  const base = useRef('')
  const active = useRef(false)
  const change = useRef(onChange)
  change.current = onChange
  const [error, setError] = useState('')
  useEffect(() => {
    if (active.current && transcript)
      change.current((base.current + (base.current ? ' ' : '') + transcript).slice(0, 2000))
  }, [transcript])
  useEffect(
    () => () => {
      active.current = false
      void SpeechRecognition.abortListening()
    },
    [],
  )
  useEffect(() => {
    if (disabled) {
      active.current = false
      void SpeechRecognition.abortListening()
    }
  }, [disabled])
  async function toggle() {
    setError('')
    if (listening) {
      await SpeechRecognition.stopListening()
      active.current = false
      return
    }
    if (!browserSupportsSpeechRecognition) {
      setError('이 브라우저는 음성 입력을 지원하지 않습니다. Chrome에서 이용해 주세요.')
      return
    }
    base.current = value
    resetTranscript()
    active.current = true
    try {
      await SpeechRecognition.startListening({ language: 'ko-KR', continuous: false })
    } catch {
      active.current = false
      setError('마이크 권한을 확인해 주세요.')
    }
  }
  return (
    <>
      <button
        type="button"
        aria-label={listening ? '음성 입력 중지' : '음성 입력'}
        aria-pressed={listening}
        disabled={disabled}
        onClick={() => void toggle()}
      >
        {listening ? <MicOff size={20} /> : <Mic size={20} />}
      </button>
      {(error || !isMicrophoneAvailable || listening) && (
        <span className="chat-speech-status" role="status">
          {error ||
            (!isMicrophoneAvailable
              ? '브라우저에서 마이크 사용을 허용해 주세요.'
              : '듣고 있어요. 인식한 내용을 확인 후 전송하세요.')}
        </span>
      )}
    </>
  )
}
