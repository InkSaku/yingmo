import { Link } from 'react-router-dom'
import '../styles/browse.css'

const INDEX_TABS = [
  { id: 'archive', to: '/archive', label: '年月' },
  { id: 'categories', to: '/categories', label: '分类' },
  { id: 'tags', to: '/tags', label: '标签' },
]

// D-070：三种翻阅方式是三个页面之间的导航，用文字页签，当前页加一道墨线，不再套粗边分段框。
export function BrowseIndexTabs({ active, className = '' }) {
  return (
    <nav className={`browse-index-tabs ${className}`.trim()} aria-label="切换翻阅方式">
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
