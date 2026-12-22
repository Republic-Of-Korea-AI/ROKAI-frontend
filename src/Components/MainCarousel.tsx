import './main-carousel.css'
import { useEffect, useState } from 'react'
import useEmblaCarousel from 'embla-carousel-react'
import { ArrowUpRight, ChevronLeft, ChevronRight, Sparkles } from 'lucide-react'
import { featured } from '../data'
import type { Post } from '../types'

export default function MainCarousel({ onOpen }: { onOpen: (post: Post) => void }) {
  const [emblaRef, emblaApi] = useEmblaCarousel({ loop: true })
  const [selected, setSelected] = useState(0)
  useEffect(() => {
    if (!emblaApi) return
    const update = () => setSelected(emblaApi.selectedScrollSnap())
    update()
    emblaApi.on('select', update).on('reInit', update)
    return () => {
      emblaApi.off('select', update).off('reInit', update)
    }
  }, [emblaApi])
  return (
    <section className="today-section" aria-labelledby="today-title">
      <div className="section-title">
        <div>
          <Sparkles size={21} className="blue-text" />
          <h2 id="today-title">오늘의 AI</h2>
          <span className="editor-pick">EDITOR’S PICK</span>
        </div>
        <span className="sample-badge">예시 콘텐츠</span>
      </div>
      <div className="today-grid">
        <div
          className="main-carousel"
          aria-roledescription="캐러셀"
          aria-label="오늘의 AI 추천 콘텐츠"
          onKeyDown={(e) => {
            if (e.key === 'ArrowLeft') {
              e.preventDefault()
              emblaApi?.scrollPrev()
            }
            if (e.key === 'ArrowRight') {
              e.preventDefault()
              emblaApi?.scrollNext()
            }
          }}
        >
          <div className="embla-viewport" ref={emblaRef}>
            <div className="embla-container">
              {featured.map((post, i) => (
                <div
                  className="embla-slide"
                  key={post.id}
                  role="group"
                  aria-roledescription="슬라이드"
                  aria-label={`${i + 1} / ${featured.length}`}
                  aria-hidden={selected !== i}
                >
                  <button
                    className="feature"
                    onClick={() => onOpen(post)}
                    tabIndex={selected === i ? 0 : -1}
                  >
                    <img src={post.image} alt="" fetchPriority={i === 0 ? 'high' : 'auto'} />
                    <div className="feature-shade" />
                    <span className="feature-label">
                      {post.tag}
                      <ArrowUpRight size={13} />
                    </span>
                    <div className="feature-copy">
                      <h3>{post.title}</h3>
                      <p>
                        다가오는 AI의 변화, 함께 살펴보세요 <ArrowUpRight size={16} />
                      </p>
                    </div>
                  </button>
                </div>
              ))}
            </div>
          </div>
          <div className="carousel-bottom">
            <div className="carousel-dots">
              {featured.map((post, i) => (
                <button
                  key={post.id}
                  aria-label={`${i + 1}번 슬라이드 보기`}
                  aria-current={selected === i ? 'true' : undefined}
                  className={selected === i ? 'active' : ''}
                  onClick={() => emblaApi?.scrollTo(i)}
                />
              ))}
            </div>
            <div className="carousel-controls">
              <span aria-live="polite">
                <b>{String(selected + 1).padStart(2, '0')}</b> / 04
              </span>
              <button aria-label="이전 슬라이드" onClick={() => emblaApi?.scrollPrev()}>
                <ChevronLeft size={16} />
              </button>
              <button aria-label="다음 슬라이드" onClick={() => emblaApi?.scrollNext()}>
                <ChevronRight size={16} />
              </button>
            </div>
          </div>
        </div>
        <div className="feature-list">
          {featured.slice(1).map((post, i) => (
            <button key={post.id} className="feature-small" onClick={() => onOpen(post)}>
              <img src={post.image} alt="" />
              <div>
                <span>{post.tag}</span>
                <h3>{post.title}</h3>
                <p>
                  인사이트 읽기 <ArrowUpRight size={12} />
                </p>
              </div>
              <span className="feature-number">0{i + 2}</span>
            </button>
          ))}
        </div>
      </div>
    </section>
  )
}
