import { Link } from 'react-router-dom'
import '../styles/browse.css'

const INDEX_TABS = [
  { id: 'archive', to: '/archive', label: '按年月' },
  { id: 'categories', to: '/categories', label: '按分类' },
  { id: 'tags', to: '/tags', label: '按标签' },
]

export function BrowseIndexTabs({ active }) {
  return (
    <nav className="browse-index-tabs" aria-label="切换浏览索引">
      {INDEX_TABS.map((tab) => (
        <Link
          key={tab.id}
          to={tab.to}
          className="browse-index-tab"
          aria-current={active === tab.id ? 'page' : undefined}
        >
          {tab.label}
        </Link>
      ))}
    </nav>
  )
}
