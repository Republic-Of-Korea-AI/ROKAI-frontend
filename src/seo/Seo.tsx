import { useEffect } from 'react'
import { headHtml, metadata } from './metadata'
import type { Post } from '../types'
export default function Seo({
  url,
  siteUrl,
  post,
  failed,
}: {
  url: string
  siteUrl: string
  post?: Post
  failed?: boolean
}) {
  const html = headHtml(metadata(url, siteUrl, post, failed))
  useEffect(() => {
    document.head.querySelectorAll('[data-rokai-seo]').forEach((node) => node.remove())
    document.head.insertAdjacentHTML('beforeend', html)
  }, [html])
  return null
}
