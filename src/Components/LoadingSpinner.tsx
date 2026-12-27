import { ClipLoader } from 'react-spinners'
import './loading-spinner.css'

export default function LoadingSpinner({
  label = '불러오는 중…',
  size = 18,
}: {
  label?: string
  size?: number
}) {
  return (
    <span className="loading-spinner" role="status" aria-label={label}>
      <ClipLoader color="currentColor" size={size} aria-hidden="true" />
      <span>{label}</span>
    </span>
  )
}
