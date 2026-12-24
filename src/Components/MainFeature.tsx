import './main-feature.css'
import { useEffect, useState } from 'react'
import { ArrowUpRight, Sparkles } from 'lucide-react'
import { api } from '../lib/api'
import { seoulDate } from '../lib/news'
import type { PublishedNews } from '../types'

const images = [
  '/images/chip.jpg',
  '/images/server.jpg',
  '/images/robot.jpg',
  '/images/developer.jpg',
]

export default function MainFeature({
  onManageNews,
  initialNews,
}: {
  onManageNews?: () => void
  initialNews?: PublishedNews
}) {
  const [news, setNews] = useState<PublishedNews | null>(initialNews || null)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    let active = true
    setError('')
    void api<PublishedNews>('/news/featured')
      .then((value) => {
        if (active) setNews(value)
      })
      .catch((error: Error) => {
        if (active) setError(error.message)
      })
    return () => {
      active = false
    }
  }, [attempt])
  const main = news?.articles[0]
  return (
    <section className="today-section" aria-labelledby="today-title">
      <div className="section-title today-heading">
        <div>
          <Sparkles size={21} className="blue-text" />
          <h2 id="today-title">오늘의 AI</h2>
          {news?.updatedAt && (
            <span className="feature-updated">
              {seoulDate(news.updatedAt).slice(2).replaceAll('-', '/')} 업데이트
            </span>
          )}
        </div>
        {onManageNews && (
          <button className="news-manage-button" onClick={onManageNews}>
            뉴스 업데이트 하러 가기 <ArrowUpRight size={13} />
          </button>
        )}
      </div>
      {error ? (
        <div className="feature-empty" role="alert">
          <p>{error}</p>
          <button className="secondary-button" onClick={() => setAttempt((value) => value + 1)}>
            뉴스 다시 불러오기
          </button>
        </div>
      ) : !news ? (
        <p className="feature-empty" role="status">
          오늘의 AI 뉴스를 불러오는 중…
        </p>
      ) : main ? (
        <div className="today-grid">
          <a className="feature" href={main.url} target="_blank" rel="noopener noreferrer">
            <img src={images[0]} alt="" fetchPriority="high" />
            <div className="feature-shade" />
            <span className="feature-label">
              AI 뉴스 <ArrowUpRight size={13} />
            </span>
            <div className="feature-copy">
              <h3>{main.title}</h3>
              <p>
                {main.publisher} · 원문 보기 <ArrowUpRight size={16} />
              </p>
            </div>
          </a>
          <div className="feature-list">
            {news.articles.slice(1, 4).map((article, i) => (
              <a
                key={article.id}
                className="feature-small"
                href={article.url}
                target="_blank"
                rel="noopener noreferrer"
              >
                <img src={images[i + 1]} alt="" />
                <div>
                  <span>{article.publisher}</span>
                  <h3>{article.title}</h3>
                  <p>
                    원문 보기 <ArrowUpRight size={12} />
                  </p>
                </div>
                <span className="feature-number">0{i + 2}</span>
              </a>
            ))}
          </div>
        </div>
      ) : (
        <p className="feature-empty">아직 선정된 AI 뉴스가 없습니다.</p>
      )}
    </section>
  )
}
