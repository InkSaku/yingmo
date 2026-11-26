import { Link } from 'react-router-dom'
import { useAuth } from '../app/auth/use-auth.js'

export function SiteFooter({ extra }) {
  const { status } = useAuth()
  return (
    <footer className="ps-footer site-footer">
      <div>© 映墨 2026</div>
      <nav className="site-footer-links" aria-label="页脚导航">
        {extra}
        <Link to="/">首页</Link>
        {status === 'authenticated' && (
          <>
            <Link to="/posts">文章</Link>
            <Link to="/notes">随记</Link>
            <Link to="/album">相册</Link>
            <Link to="/archive">归档</Link>
            <Link to="/categories">分类</Link>
            <Link to="/tags">标签</Link>
            <Link to="/search">搜索</Link>
            <Link to="/about">关于</Link>
          </>
        )}
      </nav>
      <div>代码和字都是自己写的</div>
    </footer>
  )
}
