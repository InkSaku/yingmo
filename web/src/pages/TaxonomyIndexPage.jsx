import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Header } from '../app/Shell.jsx'
import { summarizeTaxonomyItems, taxonomyTagProminence } from '../data/taxonomy.js'
import { useTaxonomyIndex } from '../data/useTaxonomy.js'
import { useReveal, useSettle } from '../motion/usePaperMotion.js'
import { BrowseIndexTabs } from '../ui/BrowseIndexTabs.jsx'
import { EmptySpread } from '../ui/EmptySpread.jsx'
import { InkArrow } from '../ui/InkArrow.jsx'
import { InkDropSticker } from '../ui/Primitives.jsx'
import { SiteFooter } from '../ui/SiteFooter.jsx'
import '../styles/taxonomy.css'

export default function TaxonomyIndexPage({ kind = 'categories' }) {
  const isTags = kind === 'tags'
  const root = useRef(null)
  const { items, loading, error, retry } = useTaxonomyIndex(kind)
  const [tagSort, setTagSort] = useState('count')

  useSettle(root)
  useReveal(root)

  useLayoutEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' })
  }, [kind])

  const summary = useMemo(() => summarizeTaxonomyItems(items), [items])

  const orderedItems = useMemo(() => {
    if (!isTags || tagSort === 'count') return items
    return [...items].sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'zh-Hans-CN'))
  }, [isTags, items, tagSort])

  return (
    <div className="paper" ref={root}>
      <Header navigation />
      <main className="ps-container taxonomy-page" id="main" tabIndex={-1}>
        <header className="taxonomy-head">
          <div className="taxonomy-head-main">
            <p className="taxonomy-kicker" lang="en">
              {isTags ? 'Index · Tags' : 'Index · Categories'}
            </p>
            <div className="taxonomy-title-row">
              <h1 className="taxonomy-title">
                <span>{isTags ? '标签' : '分类'}</span>
                {!loading && !error && summary.itemCount > 0 && (
                  <sup className="taxonomy-title-count" aria-label={`共 ${summary.itemCount} 个`}>
                    ({summary.itemCount})
                  </sup>
                )}
              </h1>
              <InkDropSticker className="taxonomy-sticker" tilt={isTags ? '6deg' : '-6deg'} />
            </div>
            <p className="taxonomy-subline">
              {isTags
                ? '文章与随记里反复出现的线索，点进一枚就能顺着主题读下去。'
                : '每一组分类收拢同一类长期在写的技术拆解与阅读笔记。'}
            </p>
            <BrowseIndexTabs active={isTags ? 'tags' : 'categories'} />
          </div>

          {!loading && !error && isTags && items.length > 1 && (
            <div className="taxonomy-head-controls">
              <div className="wood-seg" role="group" aria-label="标签排序方式">
                <button
                  type="button"
                  className="wood-seg-btn"
                  aria-pressed={tagSort === 'count'}
                  onClick={() => setTagSort('count')}
                >
                  按篇数
                </button>
                <button
                  type="button"
                  className="wood-seg-btn"
                  aria-pressed={tagSort === 'name'}
                  onClick={() => setTagSort('name')}
                >
                  按名称
                </button>
              </div>
            </div>
          )}

          {!loading && !error && !isTags && summary.postCount > 0 && (
            <div className="taxonomy-head-stat" aria-label={`已归类 ${summary.postCount} 篇文章`}>
              <span>已收拢</span>
              <strong>{summary.postCount}</strong>
              <span>篇公开文章</span>
            </div>
          )}
        </header>

        <div className="taxonomy-content" aria-busy={loading}>
          {loading && !items.length && (
            <div className="taxonomy-skeleton" role="status" aria-label={`正在整理${isTags ? '标签' : '分类'}`}>
              <span className="taxonomy-skeleton-line" />
              <span className="taxonomy-skeleton-line is-short" />
              <span className="taxonomy-skeleton-line" />
            </div>
          )}

          {error && (
            <EmptySpread
              tone="error"
              eyebrow="Connection Interrupted"
              title="这一页暂时没连上。"
              description={`${isTags ? '标签' : '分类'}加载失败：${error.message}`}
              actions={(
                <>
                  <button type="button" className="wood-tool-btn wood-save-btn" onClick={retry}>再试一次</button>
                  <Link className="empty-spread-link" to="/archive">先去归档看看 →</Link>
                </>
              )}
            />
          )}

          {!loading && !error && items.length === 0 && (
            <EmptySpread
              eyebrow={isTags ? 'Tags · 0 Entries' : 'Categories · 0 Entries'}
              title={`还没有可浏览的公开${isTags ? '标签' : '分类'}。`}
              description="等公开发布的文章或随记挂上主题后，索引就会在这里排开。"
              actions={(
                <>
                  <Link className="wood-cta" to="/posts">
                    <span>回到文章列表</span>
                    <span className="wood-cta-arrow" aria-hidden="true"><InkArrow size={16} /></span>
                  </Link>
                  <Link className="empty-spread-link" to="/archive">按年月翻归档 →</Link>
                </>
              )}
            />
          )}

          {!loading && !error && orderedItems.length > 0 && !isTags && (
            <ol className="category-ledger" aria-label="全部分类目录">
              {orderedItems.map((category, index) => {
                const count = Number(category.visible_post_count) || 0
                const ratio = summary.maxCount > 0 ? Math.max(12, Math.round((count / summary.maxCount) * 100)) : 0
                return (
                  <li key={category.id} className="category-item">
                    <Link
                      className="category-row"
                      to={`/categories/${encodeURIComponent(category.slug)}`}
                    >
                      <div className="category-row-meta">
                        <span className="category-row-index" aria-hidden="true">
                          {String(index + 1).padStart(2, '0')}
                        </span>
                        <span className="category-row-slug" lang="en">/{category.slug}</span>
                        <span className="category-row-count">{count} 篇</span>
                      </div>

                      <div className="category-row-head">
                        <h2 className="category-row-name">{category.name}</h2>
                        <span className="category-row-arrow" aria-hidden="true">→</span>
                      </div>

                      {category.description && (
                        <p className="category-row-desc">{category.description}</p>
                      )}

                      <span className="category-meter" aria-hidden="true">
                        <span className="category-meter-fill" style={{ width: `${ratio}%` }} />
                      </span>
                    </Link>
                  </li>
                )
              })}
            </ol>
          )}

          {!loading && !error && orderedItems.length > 0 && isTags && (
            <ul className="tag-wall" aria-label="全部标签">
              {orderedItems.map((tag) => (
                <li key={tag.id}>
                  <Link
                    className="tag-specimen"
                    data-weight={taxonomyTagProminence(tag, summary.maxCount)}
                    to={`/tags/${encodeURIComponent(tag.slug)}`}
                  >
                    <span className="tag-specimen-hash" aria-hidden="true">#</span>
                    <span className="tag-specimen-name">{tag.name}</span>
                    <span className="tag-specimen-count">{tag.visible_post_count}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>

        <SiteFooter />
      </main>
    </div>
  )
}
