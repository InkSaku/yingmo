import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { InkArrow } from './InkArrow.jsx'
import { StudioInkMark } from './StudioInkMarks.jsx'

const FILM_DURATION = 15.5
const FILM_CHAPTERS = [
  { id: 'read', num: '01', short: '读', label: '01 / 04 · 望远镜与翻书', start: 0, end: 4.07 },
  { id: 'unpack', num: '02', short: '拆', label: '02 / 04 · 拆开黑盒', start: 4.07, end: 7.33 },
  { id: 'compute', num: '03', short: '算', label: '03 / 04 · 梳成代码', start: 7.33, end: 10.85 },
  { id: 'write', num: '04', short: '写', label: '04 / 04 · 落笔成文', start: 10.85, end: 15.5 },
]

function formatTime(sec) {
  const whole = Math.max(0, Math.floor(sec))
  const m = Math.floor(whole / 60)
  const s = whole % 60
  return `${m}:${s < 10 ? '0' : ''}${s}`
}

function getChapterIdx(t) {
  for (let i = FILM_CHAPTERS.length - 1; i >= 0; i--) {
    if (t >= FILM_CHAPTERS[i].start) return i
  }
  return 0
}

export function EditorialFilm({
  videoSrc,
  spyglassImg,
  readingLink,
  signedIn,
  embedded = false,
  scrollOnOpen = false,
  onCloseFilm,
}) {
  const rootRef = useRef(null)
  const stageRef = useRef(null)
  const videoRef = useRef(null)
  const playCoverBtnRef = useRef(null)
  const playbackButtonRef = useRef(null)
  const timeRef = useRef(null)
  const segFillRefs = useRef([])

  const expandedRef = useRef(embedded)
  const playingRef = useRef(false)
  const mutedRef = useRef(false)
  const actIdxRef = useRef(0)
  const rafRef = useRef(0)
  const pendingSeekMetaRef = useRef(null)

  const [expanded, setExpanded] = useState(embedded)
  const [playing, setPlaying] = useState(false)
  const [ended, setEnded] = useState(false)
  const [muted, setMuted] = useState(false)
  const [actIdx, setActIdx] = useState(0)

  const syncFromTime = useCallback((rawTime, rawDuration) => {
    const dur = Number.isFinite(rawDuration) && rawDuration > 0 ? rawDuration : FILM_DURATION
    const t = Math.max(0, Math.min(dur, Number.isFinite(rawTime) ? rawTime : 0))

    const idx = getChapterIdx(t)
    if (idx !== actIdxRef.current) {
      actIdxRef.current = idx
      setActIdx(idx)
    }

    if (timeRef.current) {
      timeRef.current.textContent = `${formatTime(t)} / ${formatTime(dur)}`
    }

    FILM_CHAPTERS.forEach((chapter, i) => {
      const fill = segFillRefs.current[i]
      if (!fill) return
      const start = chapter.start
      const end = i === FILM_CHAPTERS.length - 1 ? dur : chapter.end
      const ratio = Math.max(0, Math.min(1, (t - start) / Math.max(0.01, end - start)))
      fill.style.transform = `scaleX(${ratio.toFixed(4)})`
    })
  }, [])

  const stopRaf = useCallback(() => {
    cancelAnimationFrame(rafRef.current)
    rafRef.current = 0
  }, [])

  const startRaf = useCallback(() => {
    stopRaf()
    const tick = () => {
      const video = videoRef.current
      if (!expandedRef.current || !playingRef.current || !video) return
      syncFromTime(video.currentTime, video.duration)
      if (!video.paused && !video.ended) {
        rafRef.current = requestAnimationFrame(tick)
      }
    }
    rafRef.current = requestAnimationFrame(tick)
  }, [stopRaf, syncFromTime])

  const openFilm = useCallback(() => {
    expandedRef.current = true
    if (stageRef.current) stageRef.current.hidden = false
    setExpanded(true)
    setEnded(false)
    actIdxRef.current = 0
    setActIdx(0)

    const video = videoRef.current
    syncFromTime(0, video?.duration)

    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
    if (!reduced && video) {
      if (video.readyState >= 1) video.currentTime = 0
      video.muted = mutedRef.current
      const playPromise = video.play()
      if (playPromise && typeof playPromise.catch === 'function') {
        playPromise.catch(() => {
          playingRef.current = false
          setPlaying(false)
          stopRaf()
        })
      }
    } else {
      playingRef.current = false
      setPlaying(false)
      stopRaf()
    }
  }, [stopRaf, syncFromTime])

  const closeFilm = useCallback(() => {
    const video = videoRef.current
    if (video && !video.paused) video.pause()
    stopRaf()
    if (embedded && onCloseFilm) {
      onCloseFilm()
      return
    }
    expandedRef.current = false
    playingRef.current = false
    setPlaying(false)
    setExpanded(false)
    requestAnimationFrame(() => playCoverBtnRef.current?.focus())
  }, [embedded, onCloseFilm, stopRaf])

  useLayoutEffect(() => {
    if (!embedded) return
    const playback = playbackButtonRef.current
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    playback?.focus({ preventScroll: true })
    if (scrollOnOpen) {
      rootRef.current?.scrollIntoView({ block: 'center', behavior: reduce ? 'instant' : 'smooth' })
    } else {
      playback?.scrollIntoView({ block: 'nearest', behavior: 'instant' })
    }
  }, [embedded, scrollOnOpen])

  useEffect(() => {
    if (!embedded) return undefined
    const video = videoRef.current
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
    syncFromTime(0, video?.duration)
    if (!reduced && video) {
      video.muted = mutedRef.current
      const p = video.play()
      if (p && typeof p.catch === 'function') {
        p.catch(() => {
          playingRef.current = false
          setPlaying(false)
          stopRaf()
        })
      }
    }
    return () => {
      if (video && !video.paused) video.pause()
      stopRaf()
    }
  }, [embedded, stopRaf, syncFromTime])

  const togglePlay = useCallback(() => {
    const video = videoRef.current
    if (!video) return
    const dur = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : FILM_DURATION
    if (video.paused || video.ended) {
      if (video.ended || video.currentTime >= dur - 0.08) {
        if (video.readyState >= 1) video.currentTime = 0
        setEnded(false)
        syncFromTime(0, dur)
      }
      video.muted = mutedRef.current
      const playPromise = video.play()
      if (playPromise && typeof playPromise.catch === 'function') {
        playPromise.catch(() => {
          playingRef.current = false
          setPlaying(false)
          stopRaf()
        })
      }
    } else {
      video.pause()
    }
  }, [stopRaf, syncFromTime])

  const seekChapter = useCallback((idx) => {
    const chapter = FILM_CHAPTERS[idx]
    const video = videoRef.current
    if (!chapter || !video) return
    const dur = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : FILM_DURATION
    const target = chapter.start + (idx === 0 ? 0.02 : 0.05)

    actIdxRef.current = idx
    setActIdx(idx)
    setEnded(false)
    syncFromTime(target, dur)

    if (pendingSeekMetaRef.current) {
      video.removeEventListener('loadedmetadata', pendingSeekMetaRef.current)
      pendingSeekMetaRef.current = null
    }

    if (video.readyState < 1) {
      const onMeta = () => {
        video.removeEventListener('loadedmetadata', onMeta)
        pendingSeekMetaRef.current = null
        video.currentTime = target
      }
      pendingSeekMetaRef.current = onMeta
      video.addEventListener('loadedmetadata', onMeta)
      video.load()
    } else {
      video.currentTime = target
    }
  }, [syncFromTime])

  const toggleMuted = useCallback(() => {
    const next = !mutedRef.current
    mutedRef.current = next
    setMuted(next)
    if (videoRef.current) videoRef.current.muted = next
  }, [])

  // 键盘 Esc / Space + QA _reelSeek 确定性定位钩子
  useEffect(() => {
    const root = rootRef.current
    if (!root) return undefined

    const onKeyDown = (e) => {
      if (!expandedRef.current) return
      if (e.key === 'Escape') {
        e.preventDefault()
        closeFilm()
      } else if (e.key === ' ' && !e.target.closest('button, a, input, textarea')) {
        e.preventDefault()
        togglePlay()
      }
    }
    window.addEventListener('keydown', onKeyDown)

    root._reelSeek = async (seconds, pause = true) => {
      const video = videoRef.current
      if (!video) return null

      if (!expandedRef.current) {
        expandedRef.current = true
        if (stageRef.current) stageRef.current.hidden = false
        setExpanded(true)
      }

      if (pause) {
        video.pause()
        playingRef.current = false
        setPlaying(false)
        stopRaf()
      }

      if (video.readyState < 1) {
        await new Promise((resolve) => {
          const done = () => {
            video.removeEventListener('loadedmetadata', done)
            video.removeEventListener('error', done)
            resolve()
          }
          video.addEventListener('loadedmetadata', done)
          video.addEventListener('error', done)
          video.load()
        })
      }

      const dur = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : FILM_DURATION
      const target = Math.max(0, Math.min(dur - 0.05, seconds))

      if (Math.abs(video.currentTime - target) > 0.01 || video.readyState < 2) {
        await new Promise((resolve) => {
          const done = () => {
            video.removeEventListener('seeked', done)
            video.removeEventListener('error', done)
            resolve()
          }
          video.addEventListener('seeked', done)
          video.addEventListener('error', done)
          video.currentTime = target
        })
      }

      if (video.readyState < 2) {
        await new Promise((resolve) => {
          const done = () => {
            video.removeEventListener('loadeddata', done)
            video.removeEventListener('error', done)
            resolve()
          }
          video.addEventListener('loadeddata', done)
          video.addEventListener('error', done)
        })
      }

      setEnded(target >= dur - 0.08)
      syncFromTime(video.currentTime, dur)
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))

      return {
        t: video.currentTime,
        readyState: video.readyState,
        videoWidth: video.videoWidth,
        videoHeight: video.videoHeight,
      }
    }

    const videoEl = videoRef.current
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      if (pendingSeekMetaRef.current && videoEl) {
        videoEl.removeEventListener('loadedmetadata', pendingSeekMetaRef.current)
        pendingSeekMetaRef.current = null
      }
      delete root._reelSeek
      stopRaf()
    }
  }, [closeFilm, stopRaf, syncFromTime, togglePlay])

  const content = (
    <div className={expanded ? (embedded ? 'reel reel--embedded is-expanded' : 'reel is-expanded') : 'reel'} ref={rootRef}>
      {!expanded && (
        <div
          className="reel-cover"
          onClick={(e) => {
            if (!e.target.closest('button')) openFilm()
          }}
        >
          <img
            src={spyglassImg}
            alt="拧开成两截的粗墨望远镜，中间抽展出一卷带电光蓝区块的折页蓝图"
            draggable="false"
          />
          <button
            ref={playCoverBtnRef}
            type="button"
            className="reel-play"
            aria-label="播放《拆开映墨》短片"
            onClick={openFilm}
          >
            <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" style={{ transform: 'translateX(2px)' }}>
              <path d="M7 5.2v13.6c0 .8.87 1.3 1.56.88l11.1-6.8a1.03 1.03 0 0 0 0-1.76L8.56 4.32A1.02 1.02 0 0 0 7 5.2z" />
            </svg>
          </button>
          <div className="reel-badge">
            <small>SHORT FILM · 00:15</small>
            <strong>拆开映墨</strong>
          </div>
        </div>
      )}

      <div className="reel-stage" ref={stageRef} hidden={!expanded}>
        <div className="reel-topbar">
          <span className="reel-chapter-label">{FILM_CHAPTERS[actIdx].label}</span>
          <div className="reel-top-actions">
            {!embedded && (
              <Link className="reel-link" to={readingLink}>
                <span>{signedIn ? '去读文章' : '登录阅读'}</span>
                <InkArrow size={13} />
              </Link>
            )}
            <button type="button" className="wood-mini-btn reel-btn reel-btn--close" onClick={closeFilm}>
              <span>{embedded ? '返回黑盒' : '关闭'}</span>
              <StudioInkMark name="close" size={18} />
            </button>
          </div>
        </div>

        <div className="reel-video-wrap">
          <video
            ref={videoRef}
            src={videoSrc}
            poster={spyglassImg}
            playsInline
            preload={embedded ? 'metadata' : 'none'}
            muted={muted}
            aria-label="《拆开映墨》短片"
            onClick={togglePlay}
            onPlay={() => {
              playingRef.current = true
              setPlaying(true)
              setEnded(false)
              startRaf()
            }}
            onPause={() => {
              playingRef.current = false
              setPlaying(false)
              stopRaf()
            }}
            onEnded={(e) => {
              const video = e.currentTarget
              const dur = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : FILM_DURATION
              playingRef.current = false
              setPlaying(false)
              setEnded(true)
              stopRaf()
              syncFromTime(dur, dur)
            }}
            onTimeUpdate={(e) => {
              const video = e.currentTarget
              syncFromTime(video.currentTime, video.duration)
            }}
            onLoadedMetadata={(e) => {
              const video = e.currentTarget
              syncFromTime(video.currentTime, video.duration)
            }}
            onSeeked={(e) => {
              const video = e.currentTarget
              syncFromTime(video.currentTime, video.duration)
            }}
          />
        </div>

        <div className="reel-deck">
          <button
            ref={playbackButtonRef}
            type="button"
            className="wood-mini-btn reel-btn"
            onClick={togglePlay}
          >
            {playing ? '暂停' : ended ? '重播' : '播放'}
          </button>

          <div className="reel-segments" role="group" aria-label="短片章节进度">
            {FILM_CHAPTERS.map((chapter, idx) => {
              const state = ended || idx < actIdx ? 'done' : idx === actIdx ? 'active' : 'idle'
              return (
                <button
                  key={chapter.id}
                  type="button"
                  className="reel-seg"
                  data-act={chapter.id}
                  data-state={state}
                  aria-current={!ended && idx === actIdx ? 'step' : undefined}
                  aria-label={`跳至第 ${idx + 1} 幕：${chapter.label}`}
                  onClick={() => seekChapter(idx)}
                >
                  <span className="reel-seg-track">
                    <span
                      className="reel-seg-fill"
                      ref={(el) => { segFillRefs.current[idx] = el }}
                    />
                  </span>
                  <span className="reel-seg-name">{chapter.num} {chapter.short}</span>
                </button>
              )
            })}
          </div>

          <div className="reel-meta">
            <span className="reel-time" ref={timeRef}>0:00 / 0:15</span>
            <button type="button" className="wood-mini-btn reel-btn" onClick={toggleMuted}>
              {muted ? '声音：关' : '声音：开'}
            </button>
          </div>
        </div>
      </div>
    </div>
  )

  return embedded ? content : <div className="ps-reveal">{content}</div>
}
