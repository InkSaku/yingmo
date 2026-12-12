import { Component, Suspense, useLayoutEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { refreshFailedModules } from '../api/pageAssets.js'
import { StatusArt } from '../ui/StatusArt.jsx'
import { disconnectedArt } from '../ui/statusArt/disconnected.js'
import { Header } from './Shell.jsx'
import '../styles/status-pages.css'

function PageRecovery() {
  const navigate = useNavigate()
  const main = useRef(null)
  const canGoBack = window.history.state?.idx > 0
  const [retrying, setRetrying] = useState(false)

  useLayoutEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' })
    main.current.focus({ preventScroll: true })
  }, [])

  async function reload() {
    if (retrying) return
    const address = window.location.href
    setRetrying(true)
    await refreshFailedModules()
    // 等待中读者可能已经返回上一页。
    if (main.current && window.location.href === address) window.location.reload()
  }

  return (
    <div className="paper status-shell">
      <Header navigation />
      <main className="status-spread-main" id="main" ref={main} tabIndex={-1} aria-labelledby="page-error-title">
        <section className="status-spread">
          <div className="status-art-col">
            <StatusArt art={disconnectedArt} />
          </div>
          <div className="status-copy-col">
            <h1 id="page-error-title" className="status-heading">这页没能打开。</h1>
            <p className="status-desc">请检查网络连接，再试一次。</p>
            <div className="status-actions">
              <button type="button" className="status-btn-solid" aria-disabled={retrying} onClick={reload}>
                {retrying ? '正在加载…' : '重新加载'}
              </button>
              {canGoBack
                ? <button type="button" className="status-link" onClick={() => navigate(-1)}>返回上一页</button>
                : <a className="status-link" href="/">返回首页</a>}
            </div>
          </div>
        </section>
      </main>
    </div>
  )
}

// lazy 会记住失败的导入。由读者决定是否重载当前地址，后退或前往别页只清掉错误。
// 保留正常路由树的挂载关系，站内导航不会重建编辑器和列表。
export class PageBoundary extends Component {
  state = { locationKey: this.props.locationKey, failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  static getDerivedStateFromProps({ locationKey }, state) {
    return locationKey === state.locationKey ? null : { locationKey, failed: false }
  }

  render() {
    if (this.state.failed) return <PageRecovery />
    return <Suspense fallback={null}>{this.props.children}</Suspense>
  }
}
