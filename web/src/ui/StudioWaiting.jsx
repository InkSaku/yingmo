import { useLayoutEffect, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { useReadingListReturn } from '../app/readingPosition.js'
import { STUDIO_GROUPS } from '../data/studioGroups.js'
import { studioListPath } from '../data/studioListReturn.js'
import { StudioEditorMark } from './StudioEditorMark.jsx'
// 后台每一页都经过这里，底层样式只在这一处按顺序引入，打包后先后才固定（D-197）。
import '../styles/studio.css'
import '../styles/studio-letterpress.css'
import '../styles/studio-manage.css'
import '../styles/studio-waiting.css'

const LIST = [62, 38, 74, 50, 66]
const SHORT = [46, 31, 54]
const ARTICLE = [58, 97, 93, 98, 52, 95, 99, 41]
const NOTE = [96, 92, 47]

// 页面代码和内容分两段到达，等待画面会换一次。两段接着同一个起点写，光标不从头再来。
const HANDOVER = 400
let startedAt = null
let leftAt = -Infinity

/** 一支光标一行行写过去，写完停在行尾闪，等内容到了原地换上（D-197）。lines 是每行的宽度。 */
export function WritingLines({ lines = LIST, numbered = false, className = '', label = '正在读取列表', local = false }) {
  const root = useRef(null)

  useLayoutEffect(() => {
    // 弹窗与下拉菜单可以同时等待，各自从第一行起笔。
    if (local) return
    const now = document.timeline.currentTime ?? 0
    if (startedAt === null || now - leftAt > HANDOVER) startedAt = now
    root.current.getAnimations({ subtree: true }).forEach(animation => { animation.startTime = startedAt })
    return () => { leftAt = document.timeline.currentTime ?? 0 }
  }, [local])

  return (
    <div ref={root} className={`studio-writing ${className}`.trim()} role="status" aria-label={label}
      data-numbered={numbered || undefined}>
      {lines.map((width, index) => (
        <div key={index} className="studio-writing-row" style={{ '--line': `${width}%`, '--turn': index }} aria-hidden="true">
          {numbered && <span className="studio-entry-number">{String(index + 1).padStart(2, '0')}<span>/</span></span>}
          <span className="studio-writing-line"><i /></span>
        </div>
      ))}
    </div>
  )
}

export const ListWaiting = () => <WritingLines numbered className="is-list" />
export const TopicsWaiting = () => <WritingLines lines={SHORT} className="is-topics" />
export const ProfileWaiting = () => <WritingLines lines={SHORT} className="is-profile" label="正在读取作者资料" />

/** 打开编辑器时的白纸：返回的位置和顶栏先到位，字从标题写起。 */
export function CanvasWaiting({ notes = false, creating = false }) {
  const base = notes ? '/studio/notes' : '/studio'
  const [listPath] = useState(() => studioListPath(base))
  const returnToList = useReadingListReturn(base)
  const back = `返回${notes ? '随记' : '文章'}列表`
  return (
    <main className={`studio-waiting-canvas ${notes ? 'is-note' : 'is-article'}`} id="main" tabIndex={-1}>
      <header className="studio-waiting-bar">
        <Link className="lp-btn" to={listPath} onClick={returnToList} aria-label={back} title={back}>
          <StudioEditorMark name={notes ? 'back' : 'left'} size={notes ? undefined : 18} />
          <span>{notes ? '随记' : '文章'}</span>
        </Link>
      </header>
      <div className="studio-waiting-sheet">
        {notes && <h1>{creating ? '写随记' : '编辑随记'}</h1>}
        <WritingLines lines={notes ? NOTE : ARTICLE} label={notes ? '正在打开随记' : '正在打开文章'} />
      </div>
    </main>
  )
}

function LibraryWaiting({ notes }) {
  const chosen = new URLSearchParams(useLocation().search).get('group')
  const group = Object.hasOwn(STUDIO_GROUPS, chosen) ? chosen : 'draft'
  return (
    <main className="studio-page studio-library" id="main" tabIndex={-1}>
      <header className="studio-library-index">
        <h1 className="studio-masthead-title">{notes ? '随记' : '文章'}</h1>
        <div className="lp-seg studio-group" aria-hidden="true">
          {Object.entries(STUDIO_GROUPS).map(([key, { label }]) => (
            <span key={key} className="lp-seg-btn" aria-current={key === group ? 'page' : undefined}><span>{label}</span></span>
          ))}
        </div>
      </header>
      <div className="studio-list-tools"><span className="studio-list-search studio-waiting-search" /></div>
      <section className="studio-results"><ListWaiting /></section>
    </main>
  )
}

/** 后台这一页的代码还在路上时，先排出它的刊头和编号。 */
export function StudioWaiting() {
  const path = useLocation().pathname.replace(/\/+$/, '')
  if (path === '/studio' || path === '/studio/notes') return <LibraryWaiting notes={path === '/studio/notes'} />
  if (path === '/studio/taxonomy') {
    return (
      <main className="studio-page studio-manage-page studio-taxonomy" id="main" tabIndex={-1}>
        <header className="studio-library-index">
          <h1 className="studio-masthead-title">主题</h1>
          <div className="lp-seg studio-group" aria-hidden="true">
            <span className="lp-seg-btn" aria-pressed="true">文章分类</span>
            <span className="lp-seg-btn">标签</span>
          </div>
        </header>
        <div className="studio-taxonomy-pane">
          <section className="studio-taxonomy-section">
            <div className="studio-taxonomy-head"><h2 className="studio-manage-section-title">文章分类</h2></div>
            <TopicsWaiting />
          </section>
        </div>
      </main>
    )
  }
  if (path === '/studio/profile') {
    return (
      <main className="studio-page studio-manage-page studio-profile" id="main" tabIndex={-1}>
        <header className="studio-masthead">
          <div className="studio-masthead-copy">
            <h1 className="studio-masthead-title">作者资料</h1>
            <p className="studio-masthead-sub">昵称、简介和头像会显示在「关于」页。</p>
          </div>
          <Link className="lp-btn" to="/about" target="_blank" rel="noopener">
            <span>预览关于页</span>
            <StudioEditorMark name="upRight" size={13} />
          </Link>
        </header>
        <ProfileWaiting />
      </main>
    )
  }
  return <CanvasWaiting notes={path.startsWith('/studio/notes/')} creating={path.endsWith('/new')} />
}
