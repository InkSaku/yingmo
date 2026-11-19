import { Link } from 'react-router-dom'
import { useAuth } from '../app/auth/use-auth.js'

export function HomePage() {
  const { user } = useAuth()
  return (
    <main className="wrap home-page" id="main" tabIndex={-1}>
      <div className="home-heading settle">
        <h1>你好，{user.nickname || user.username}。</h1>
        <div className="home-note">
          <p>你已登录映墨。</p>
          {import.meta.env.DEV && <Link to="/dev/kit">组件预览 <span aria-hidden="true">↗</span></Link>}
        </div>
      </div>
    </main>
  )
}
