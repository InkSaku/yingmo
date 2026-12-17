import '@fontsource/instrument-serif/latin-400.css'
import '@fontsource/instrument-serif/latin-400-italic.css'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../app/auth/use-auth.js'
import { ACTIVE_JOB_STATUSES, BROKEN_SESSION_STATUSES, deriveDeliveryState } from '../data/spark.js'
import { readSparkCast } from '../data/sparkCast.js'
import { useSpark } from '../data/useSpark.js'
import { useSparkNotifications } from '../data/useSparkNotifications.js'
import '../styles/spark.css'
import { FolioMark } from '../ui/FolioMark.jsx'
import { LoadingReflection } from '../ui/LoadingReflection.jsx'
import { SparkArt } from '../ui/SparkArt.jsx'
import { sparkBrokenArt } from '../ui/sparkArt/index.js'
import { SparkBindDialog } from '../ui/SparkBindDialog.jsx'
import { SparkCover, SparkHeader } from '../ui/SparkChrome.jsx'
import {
  SparkAccountDrawer,
  SparkAddFriendDialog,
  SparkDryRunDialog,
  SparkPlanDrawer,
  SparkReceiptsDrawer,
  SparkSendConfirmDialog,
  SparkUnbindDialog,
  SparkUncertainDialog,
} from '../ui/SparkDrawers.jsx'
import {
  SparkAttentionBar,
  SparkFriendsPanel,
  SparkHistorySection,
  SparkOnboarding,
  SparkOnboardingSteps,
} from '../ui/SparkWorkbench.jsx'
import { useSparkLandings } from '../ui/useSparkLandings.js'
import { useSparkCheers } from '../ui/useSparkCheers.js'

const MIN_FEEDBACK_MS = 450

export default function SparkPage() {
  const { user } = useAuth()
  const notifications = useSparkNotifications()
  const spark = useSpark({ onSendJobSettled: notifications.refreshUnread })

  const [duty, setDuty] = useState(readSparkCast)
  const [scope, setScope] = useState('selected')
  const [search, setSearch] = useState('')
  const [modal, setModal] = useState(null)
  const [sendError, setSendError] = useState('')
  const searchInputRef = useRef(null)
  const prevCountRef = useRef(null)
  const mascotRef = useRef(null)
  const openModalRef = useRef(null)
  useEffect(() => { openModalRef.current = modal }, [modal])

  const data = spark.data
  const selectedCount = data?.selected_count ?? 0
  useEffect(() => {
    if (prevCountRef.current === null && data) {
      prevCountRef.current = selectedCount
      if (selectedCount === 0 && (data.contacts || []).length > 0) {
        setScope('all')
      }
    }
  }, [selectedCount, data])

  const delivery = useMemo(() => deriveDeliveryState(data), [data])
  const selectedIds = useMemo(
    () => new Set((Array.isArray(data?.contacts) ? data.contacts : []).filter((c) => c.selected).map((c) => c.id)),
    [data],
  )
  const landings = useSparkLandings(delivery.contactStatusMap, selectedIds, mascotRef)
  const landingCount = useMemo(() => {
    let count = 0
    for (const id of landings.incoming) {
      if (selectedIds.has(id) && delivery.contactStatusMap.get(id) === 'delivered') count += 1
    }
    return count
  }, [delivery.contactStatusMap, landings.incoming, selectedIds])
  useSparkCheers(spark.settledJob, data, mascotRef)
  const activeJobs = useMemo(
    () => (Array.isArray(data?.jobs) ? data.jobs : []).filter((job) => ACTIVE_JOB_STATUSES.has(job.status)),
    [data],
  )

  const canQueue = Boolean(
    data?.bound
    && !spark.busy
    && !data?.queue?.busy
    && activeJobs.length === 0
    && !BROKEN_SESSION_STATUSES.has(data?.session_status),
  )
  const canDryRun = Boolean(
    canQueue
    && !spark.contactsDirty
    && data?.selected_count > 0
    && data?.config?.schedule_time
    && (data?.config?.messages || []).length > 0,
  )

  function scrollToSection(id) {
    const target = document.getElementById(id)
    target?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  function focusFriends() {
    setScope('all')
    // 等「全部」名册排出来再滚：滚动距离按展开后的页面算，不会停在半路（D-183）。
    window.requestAnimationFrame(() => {
      scrollToSection('spark-friends')
      window.setTimeout(() => searchInputRef.current?.focus({ preventScroll: true }), 180)
    })
  }

  // 手动刷新与重新检测：总能看到「检测中」一下，结果没变也说一声，免得像没点到（D-183）。
  async function refreshWithFeedback() {
    const [next] = await Promise.all([
      spark.reload({ fresh: true }),
      new Promise((resolve) => { window.setTimeout(resolve, MIN_FEEDBACK_MS) }),
    ])
    return next
  }

  async function handleRecheck() {
    const next = await refreshWithFeedback()
    if (!next) return
    if (!next.credential_storage_ready) spark.setToast('仍不能加密保存登录信息，请稍后再试。')
    else if (!next.worker?.online) spark.setToast('后台服务仍未连接，恢复后这里会自动更新。')
  }

  async function handleRefreshHistory() {
    await Promise.all([refreshWithFeedback(), notifications.refreshUnread()])
  }

  function handleOpenReceipts() {
    setModal('receipts')
    void notifications.loadPage(1)
  }

  async function handleStartScan(forceNew = false) {
    setModal('scan')
    const result = await spark.startLoginSession({ forceNew })
    if (!result.ok) setModal((current) => current === 'scan' ? null : current)
  }

  function handleOpenSendConfirm() {
    setSendError('')
    spark.beginManualSendAttempt()
    setModal('send')
  }

  function handleCloseSendConfirm() {
    spark.clearManualSendAttempt()
    setSendError('')
    setModal(null)
  }

  // 失败由弹窗就地显示；提交途中已经把弹窗关掉的，改用页面上的轻提示（D-194）。
  async function fromDialog(task) {
    const result = await task
    if (!result.ok && openModalRef.current !== modal) spark.setToast(result.error)
    return result
  }

  async function handleConfirmSend() {
    setSendError('')
    const result = await fromDialog(spark.queueJob('send'))
    if (result.ok) {
      // 留在扉页：小怪物开始打字，送达一位就有一颗星星飞进名单（D-134）。
      setModal(null)
    } else {
      setSendError(result.error || '提交发送任务失败。')
    }
  }

  // 提交后留在原处：扉页标题、角色和按钮原地换成进行中，不把页面拽到执行记录（D-183）。
  async function handleQueue(kind) {
    const result = await spark.queueJob(kind)
    if (!result.ok) spark.setToast(result.error)
  }

  async function handleDryRun() {
    const result = await fromDialog(spark.queueJob('dry_run'))
    if (result.ok) setModal(null)
    return result
  }

  async function handleAddFriend(nickname) {
    const result = await spark.addManualContact(nickname)
    if (result.ok) setScope('all')
    return result
  }

  async function handleUnbind() {
    const result = await fromDialog(spark.unbind())
    if (result.ok) setModal(null)
    return result
  }

  const binding = modal === 'scan' && (
    <SparkBindDialog
      data={data}
      duty={duty}
      busy={spark.busy}
      onClose={() => setModal(null)}
      onStartNew={() => handleStartScan(true)}
      onConfirm={spark.confirmLogin}
      onCancelSession={(sessionId) => fromDialog(spark.cancelLogin(sessionId))}
    />
  )

  return (
    <div className="spark-page">
      <SparkHeader
        data={data}
        unreadCount={notifications.unreadCount}
        onOpenReceipts={handleOpenReceipts}
        onOpenAccount={() => setModal('account')}
      />

      <main className="sp-wrap" id="main-content" tabIndex={-1}>
        {spark.loading && !data ? (
          <div className="sp-loading-center">
            <LoadingReflection subtitle="正在读取续火花工作台…" />
          </div>
        ) : spark.loadError && !data ? (
          <section className="sp-spread sp-spread--error" role="alert" aria-labelledby="spark-err-title">
            <div className="sp-spread-art-col">
              <SparkArt art={sparkBrokenArt} className="sp-spread-art" />
            </div>
            <div className="sp-spread-copy">
              <span className="sp-spread-kicker sp-spread-kicker--danger">连接中断</span>
              <h1 id="spark-err-title">续火花没加载出来</h1>
              <p>网络好像断了，或者续火花的服务暂时没有响应，稍后再试。</p>
              <p className="sp-subtle">{spark.loadError.message || '加载失败，请稍后重试。'}</p>
              <div className="sp-spread-acts">
                <button type="button" className="sp-cta" onClick={() => { void spark.reload() }}>
                  <span>重试加载</span>
                  <span className="sp-arrow" aria-hidden="true">→</span>
                </button>
                <Link className="sp-link" to="/posts">返回博客</Link>
              </div>
            </div>
          </section>
        ) : data ? (
          <>
            {data.bound && (
              <SparkAttentionBar
                data={data}
                delivery={delivery}
                busy={spark.busy}
                onRefresh={handleRecheck}
                onOpenScan={() => { void handleStartScan(false) }}
                onOpenAccount={() => setModal('account')}
                onOpenUncertain={() => setModal('uncertain')}
              />
            )}

            <SparkCover
              data={data}
              delivery={delivery}
              activeJobs={activeJobs}
              contactsDirty={spark.contactsDirty}
              busy={spark.busy}
              autoRunIntent={spark.autoRunIntent}
              canQueue={canQueue}
              canDryRun={canDryRun}
              landingCount={landingCount}
              mascotRef={mascotRef}
              onLand={landings.land}
              onSaveSelection={() => { void spark.saveSelection() }}
              onToggleAutoRun={(enabled) => { void spark.toggleAutoRun(enabled) }}
              onOpenPlanEditor={() => setModal('plan')}
              onOpenScan={() => { void handleStartScan(false) }}
              onOpenAccount={() => setModal('account')}
              onOpenDryRun={() => setModal('dry_run')}
              onOpenSendConfirm={handleOpenSendConfirm}
              onOpenUncertain={() => setModal('uncertain')}
              onFocusFriends={focusFriends}
              onScrollHistory={() => scrollToSection('spark-history')}
              duty={duty}
              onDutyChange={setDuty}
              scanning={Boolean(binding)}
            >
              {!data.bound && (
                <SparkOnboarding
                  data={data}
                  duty={duty}
                  busy={spark.busy}
                  mascotRef={mascotRef}
                  onStartScan={() => { void handleStartScan(false) }}
                  onResumeScan={() => setModal('scan')}
                  onBackup={() => setModal('backup')}
                  onRefresh={handleRecheck}
                >
                  {binding}
                </SparkOnboarding>
              )}
            </SparkCover>
            {!data.bound && !binding && <SparkOnboardingSteps />}

            {data.bound && (
              <div className="sp-main">
                <SparkFriendsPanel
                  data={data}
                  selection={spark.selection}
                  contactsDirty={spark.contactsDirty}
                  delivery={delivery}
                  incoming={landings.incoming}
                  landed={landings.landed}
                  scope={scope}
                  search={search}
                  busy={spark.busy}
                  canQueue={canQueue}
                  searchInputRef={searchInputRef}
                  onScopeChange={setScope}
                  onSearchChange={setSearch}
                  onToggleContact={spark.toggleContact}
                  onSaveSelection={() => { void spark.saveSelection() }}
                  onResetSelection={spark.resetSelection}
                  onSync={() => { void handleQueue('sync') }}
                  onHarvest={() => { void handleQueue('harvest') }}
                  onOpenAddFriend={() => setModal('add_friend')}
                />

                <SparkHistorySection
                  data={data}
                  activeJobs={activeJobs}
                  settledJob={spark.settledJob}
                  now={spark.now}
                  busy={spark.busy}
                  canQueue={canQueue}
                  canDryRun={canDryRun}
                  onRefresh={handleRefreshHistory}
                  onCancelJob={(jobId) => { void spark.cancelJob(jobId) }}
                  onDismissSettledJob={spark.dismissSettledJob}
                  onRetryKind={(kind) => { void handleQueue(kind) }}
                  onOpenScan={() => { void handleStartScan(false) }}
                />
              </div>
            )}

            <footer className="sp-colophon">
              <span>映墨 · 续火花 · 时间为北京时间</span>
              <div className="sp-colophon-right">
                <button
                  type="button"
                  className="sp-colophon-top"
                  onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
                >
                  ↑ 回到顶部
                </button>
                <FolioMark className="sp-folio-mark" />
              </div>
            </footer>
          </>
        ) : null}
      </main>

      {data?.bound && binding}

      <SparkPlanDrawer
        open={modal === 'plan'}
        data={data}
        busy={spark.busy}
        onSave={spark.savePlan}
        onClose={() => setModal(null)}
      />

      <SparkReceiptsDrawer
        open={modal === 'receipts'}
        localDay={data?.local_day}
        notifications={notifications}
        onClose={() => setModal(null)}
        onScrollHistory={() => scrollToSection('spark-history')}
      />

      <SparkAccountDrawer
        open={modal === 'account' || modal === 'backup'}
        showBackup={modal === 'backup'}
        user={user}
        data={data}
        busy={spark.busy}
        onClose={() => setModal(null)}
        onStartScan={() => { void handleStartScan(false) }}
        onRequestUnbind={() => setModal('unbind')}
        onDownloadHelper={() => fromDialog(spark.downloadHelper())}
        onUploadCredentials={spark.uploadCredentials}
      />

      <SparkAddFriendDialog
        open={modal === 'add_friend'}
        busy={spark.busy}
        onAdd={handleAddFriend}
        onClose={() => setModal(null)}
      />

      <SparkDryRunDialog
        open={modal === 'dry_run'}
        selectedCount={data?.selected_count || 0}
        resumeAfterCheck={Boolean(data?.plan_resume_after_check)}
        busy={spark.busy}
        onConfirm={handleDryRun}
        onClose={() => setModal(null)}
      />

      <SparkSendConfirmDialog
        open={modal === 'send'}
        pendingSend={data?.pending_send}
        busy={spark.busy}
        error={sendError}
        onConfirm={() => { void handleConfirmSend() }}
        onClose={handleCloseSendConfirm}
      />

      <SparkUncertainDialog
        open={modal === 'uncertain'}
        delivery={delivery}
        onClose={() => setModal(null)}
        onScrollHistory={() => scrollToSection('spark-history')}
      />

      <SparkUnbindDialog
        open={modal === 'unbind'}
        busy={spark.busy}
        onConfirm={handleUnbind}
        onClose={() => setModal(null)}
      />

      {spark.toast && (
        <div className="spark-toast-host" aria-live="polite" aria-atomic="true">
          <div className="sp-toast">
            <span className="sp-dot" data-tone="ink" aria-hidden="true" />
            <span>{spark.toast}</span>
          </div>
        </div>
      )}
    </div>
  )
}
