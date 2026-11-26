import { Link } from 'react-router-dom'
import '../styles/browse.css'

export function TaxonomyStrip({ category, tags = [], className = '', label = '分类与标签' }) {
  const hasCategory = Boolean(category?.slug && category?.name)
  const validTags = Array.isArray(tags) ? tags.filter((tag) => tag?.slug && tag?.name) : []
  if (!hasCategory && validTags.length === 0) return null

  return (
    <nav className={`taxonomy-strip ${className}`.trim()} aria-label={label}>
      {hasCategory && (
        <Link
          className="taxonomy-strip-cat"
          to={`/categories/${encodeURIComponent(category.slug)}`}
        >
          <span className="taxonomy-strip-kicker">分类</span>
          <span>{category.name}</span>
        </Link>
      )}
      {validTags.map((tag) => (
        <Link
          key={tag.id ?? tag.slug}
          className="taxonomy-strip-tag"
          to={`/tags/${encodeURIComponent(tag.slug)}`}
        >
          <span className="taxonomy-strip-hash" aria-hidden="true">#</span>
          <span>{tag.name}</span>
        </Link>
      ))}
    </nav>
  )
}
