import { useCallback, useEffect, useRef, useState } from 'react'
import {
  cancelSparkJob,
  cancelSparkLoginSession,
  confirmSparkLoginSession,
  createSparkJob,
  createSparkLoginSession,
  downloadSparkLoginHelper,
  getSparkOverview,
  saveSparkConfig,
  saveSparkContacts,
  unbindSparkAccount,
  uploadSparkCredentials,
} from '../api/spark.js'
import {
  ACTIVE_JOB_STATUSES,
  configAffectsValidation,
  createRequestId,
  LIVE_LOGIN_STATUSES,
  mergeSparkJob,
} from './spark.js'

const RESUME_NOTE = '重新模拟检查通过后，每日自动发送会自动恢复。'

function buildSelection(contacts) {
  const map = {}
  const order = []
  for (const contact of contacts || []) {
    map[contact.id] = Boolean(contact.selected)
    if (contact.selected) order.push(contact.id)
  }
  return { map, order }
}

export function useSpark({ onSendJobSettled } = {}) {
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(null)
  const [busy, setBusy] = useState('')
  const [toast, setToast] = useState('')
  const [now, setNow] = useState(() => Date.now())

  const [selection, setSelection] = useState({})
  const [contactsDirty, setContactsDirty] = useState(false)
  const [settledJob, setSettledJob] = useState(null)
  // 开关点下去先换到目标位置，接口回来再以服务端为准；失败就退回（D-183）。
  const [autoRunIntent, setAutoRunIntent] = useState(null)

  const selectionOrderRef = useRef([])
  const contactsDirtyRef = useRef(false)
  const inFlightRef = useRef(null)
  // 每次写操作成功后加一：在它之前出发的轮询带回的是旧状态，回来时直接丢掉（D-183）。
  const writeSeqRef = useRef(0)
  const hasDataRef = useRef(false)
  const mountedRef = useRef(true)
  const toastTimerRef = useRef(null)
  const resumePendingRef = useRef(false)
  const settledTimerRef = useRef(null)
  const watchedJobIdsRef = useRef(new Set())
  const prevSendTerminalRef = useRef(null)
  const sendRequestIdRef = useRef('')

  const clearSettledJob = useCallback(() => {
    window.clearTimeout(settledTimerRef.current)
    setSettledJob(null)
  }, [])

  const showToast = useCallback((message) => {
    window.clearTimeout(toastTimerRef.current)
    setToast(message || '')
    if (message) {
      toastTimerRef.current = window.setTimeout(() => {
        if (mountedRef.current) setToast('')
      }, 3600)
    }
  }, [])

  const acceptOverview = useCallback((next, { resetSelection = false } = {}) => {
    if (!mountedRef.current || !next) return
    hasDataRef.current = true
    setData(next)
    setLoading(false)
    setLoadError(null)
    setNow(Date.now())

    // 监测活跃任务进入终态，保留片刻用于播放钢笔书写完成与弹出成功/失败反馈
    const allJobs = next.jobs || []
    const nextActiveIds = new Set(
      allJobs.filter((job) => ACTIVE_JOB_STATUSES.has(job.status)).map((job) => job.id),
    )
    if (nextActiveIds.size > 0) {
      for (const id of nextActiveIds) watchedJobIdsRef.current.add(id)
      window.clearTimeout(settledTimerRef.current)
      setSettledJob(null)
    } else if (watchedJobIdsRef.current.size > 0) {
      const finished = allJobs.find(
        (job) => watchedJobIdsRef.current.has(job.id) && !ACTIVE_JOB_STATUSES.has(job.status),
      )
      watchedJobIdsRef.current.clear()
      if (finished) {
        // 改好友或问候后关掉的每日自动发送，检查通过时由后端开回来，这里说一声（D-184）。
        if (finished.kind === 'dry_run' && finished.status === 'succeeded'
          && resumePendingRef.current && next.config?.auto_run_enabled) {
          showToast('检查通过，每日自动发送已恢复。')
        }
        window.clearTimeout(settledTimerRef.current)
        setSettledJob(finished)
        settledTimerRef.current = window.setTimeout(() => {
          if (mountedRef.current) setSettledJob(null)
        }, 4600)
      }
    }

    resumePendingRef.current = Boolean(next.plan_resume_after_check)

    // 监测是否有发送任务进入终态，及时通知外层刷新未读回执计数
    const sendSignature = allJobs
      .filter((job) => job.kind === 'send' && !ACTIVE_JOB_STATUSES.has(job.status))
      .map((job) => `${job.id}:${job.status}`)
      .join('|')
    if (prevSendTerminalRef.current !== null && prevSendTerminalRef.current !== sendSignature) {
      onSendJobSettled?.()
    }
    prevSendTerminalRef.current = sendSignature

    if (resetSelection || !contactsDirtyRef.current) {
      const built = buildSelection(next.contacts)
      setSelection(built.map)
      selectionOrderRef.current = built.order
      contactsDirtyRef.current = false
      setContactsDirty(false)
    } else {
      // 保留未保存的勾选状态，同时合并服务端新同步/新添加的联系人
      setSelection((prev) => {
        const merged = {}
        for (const contact of next.contacts || []) {
          merged[contact.id] = contact.id in prev ? prev[contact.id] : Boolean(contact.selected)
        }
        return merged
      })
    }
  }, [onSendJobSettled, showToast])

  // fresh：写操作之后要的是此刻的状态。若有轮询在路上，先等它回来再重新拉一次，不拿它的旧结果交差。
  const load = useCallback(async ({ signal, silent = false, fresh = false } = {}) => {
    while (inFlightRef.current) {
      if (!fresh) return null
      await inFlightRef.current
    }
    const seq = writeSeqRef.current
    const run = (async () => {
      if (!silent && !hasDataRef.current) {
        setLoading(true)
        setLoadError(null)
      }
      try {
        const response = await getSparkOverview({ signal })
        if (signal?.aborted || !mountedRef.current) return null
        if (seq !== writeSeqRef.current) return null
        acceptOverview(response.data)
        return response.data
      } catch (error) {
        if (signal?.aborted || !mountedRef.current || error?.code === 'REQUEST_ABORTED' || error?.code === 'SESSION_CHANGED') {
          return null
        }
        if (!hasDataRef.current) {
          setLoadError(error)
          setLoading(false)
        } else if (!silent) {
          showToast(error.message || '刷新状态失败，请稍后重试。')
        }
        return null
      }
    })()
    inFlightRef.current = run
    try {
      return await run
    } finally {
      if (inFlightRef.current === run) inFlightRef.current = null
    }
  }, [acceptOverview, showToast])

  // 写操作带回的整页状态就是最新的，顺手作废路上的旧轮询。
  const acceptWrite = useCallback((next, options) => {
    writeSeqRef.current += 1
    acceptOverview(next, options)
  }, [acceptOverview])

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      window.clearTimeout(toastTimerRef.current)
      window.clearTimeout(settledTimerRef.current)
    }
  }, [])

  const hasLiveLogin = Boolean(data?.login_session && LIVE_LOGIN_STATUSES.has(data.login_session.status))
  const hasActiveJobs = Boolean(data?.jobs?.some((job) => ACTIVE_JOB_STATUSES.has(job.status)))

  useEffect(() => {
    const controller = new AbortController()
    void load({ signal: controller.signal, silent: hasDataRef.current })
    const interval = hasLiveLogin ? 1500 : hasActiveJobs ? 2000 : 8000
    const timer = window.setInterval(() => {
      if (!document.hidden) void load({ signal: controller.signal, silent: true })
    }, interval)
    const onVisible = () => {
      if (!document.hidden) void load({ signal: controller.signal, silent: true })
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      controller.abort()
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [load, hasLiveLogin, hasActiveJobs])

  useEffect(() => {
    if (!hasActiveJobs) return undefined
    const timer = window.setInterval(() => {
      if (!document.hidden) setNow(Date.now())
    }, 1000)
    return () => window.clearInterval(timer)
  }, [hasActiveJobs])

  const toggleContact = useCallback((contactId, checked) => {
    contactsDirtyRef.current = true
    setContactsDirty(true)
    selectionOrderRef.current = selectionOrderRef.current.filter((id) => id !== contactId)
    if (checked) selectionOrderRef.current.push(contactId)
    setSelection((prev) => ({ ...prev, [contactId]: Boolean(checked) }))
  }, [])

  const resetSelection = useCallback(() => {
    if (!data) return
    const built = buildSelection(data.contacts)
    setSelection(built.map)
    selectionOrderRef.current = built.order
    contactsDirtyRef.current = false
    setContactsDirty(false)
  }, [data])

  const saveSelection = useCallback(async () => {
    if (!data) return { ok: false, error: '数据尚未加载。' }
    setBusy('contacts')
    try {
      const entries = data.contacts
        .map((contact) => ({ id: contact.id, selected: Boolean(selection[contact.id]) }))
        .sort((left, right) => {
          if (left.selected && right.selected) {
            return selectionOrderRef.current.indexOf(left.id) - selectionOrderRef.current.indexOf(right.id)
          }
          return Number(right.selected) - Number(left.selected)
        })
      const response = await saveSparkContacts(entries)
      acceptWrite(response.data, { resetSelection: true })
      showToast(response.data?.plan_resume_after_check ? `好友选择已保存。${RESUME_NOTE}` : '好友选择已保存。')
      return { ok: true, data: response.data }
    } catch (error) {
      showToast(error.message || '保存好友选择失败。')
      return { ok: false, error: error.message }
    } finally {
      if (mountedRef.current) setBusy('')
    }
  }, [acceptWrite, data, selection, showToast])

  const addManualContact = useCallback(async (displayName) => {
    const trimmed = String(displayName || '').trim()
    if (!trimmed) return { ok: false, error: '请填写好友抖音昵称。' }
    setBusy('add-contact')
    try {
      const response = await saveSparkContacts([{ display_name: trimmed, selected: false }])
      acceptWrite(response.data)
      showToast(`已添加好友「${trimmed}」。`)
      return { ok: true, data: response.data }
    } catch (error) {
      return { ok: false, error: error.message || '添加好友失败。' }
    } finally {
      if (mountedRef.current) setBusy('')
    }
  }, [acceptWrite, showToast])

  const savePlan = useCallback(async (patch) => {
    if (!data) return { ok: false, error: '数据尚未加载。' }
    setBusy('config')
    try {
      const needsRecheck = configAffectsValidation(patch, data.config)
      const payload = {
        ...patch,
        auto_run_enabled: needsRecheck ? false : Boolean(data.config?.auto_run_enabled),
      }
      const response = await saveSparkConfig(payload)
      acceptWrite(response.data)
      showToast(!needsRecheck
        ? '发送计划已保存。'
        : response.data?.plan_resume_after_check
          ? `问候计划已保存。${RESUME_NOTE}`
          : '问候计划已保存，请重新模拟检查后再开启。')
      return { ok: true, data: response.data, needsRecheck }
    } catch (error) {
      return { ok: false, error: error.message || '保存计划失败。' }
    } finally {
      if (mountedRef.current) setBusy('')
    }
  }, [acceptWrite, data, showToast])

  const toggleAutoRun = useCallback(async (enabled) => {
    setBusy('toggle-plan')
    setAutoRunIntent(Boolean(enabled))
    try {
      const response = await saveSparkConfig({ auto_run_enabled: Boolean(enabled) })
      acceptWrite(response.data)
      showToast(
        enabled
          ? `每日计划已开启，北京时间 ${response.data.config.schedule_time}。`
          : '每日发送计划已暂停。',
      )
      return { ok: true, data: response.data }
    } catch (error) {
      showToast(error.message || (enabled ? '开启计划失败。' : '暂停计划失败。'))
      return { ok: false, error: error.message }
    } finally {
      if (mountedRef.current) {
        setBusy('')
        setAutoRunIntent(null)
      }
    }
  }, [acceptWrite, showToast])

  const startLoginSession = useCallback(async ({ forceNew = false } = {}) => {
    setBusy('login')
    try {
      await createSparkLoginSession({ forceNew })
      writeSeqRef.current += 1
      const updated = await load({ silent: true, fresh: true })
      return { ok: true, data: updated }
    } catch (error) {
      showToast(error.message || '发起扫码连接失败。')
      return { ok: false, error: error.message }
    } finally {
      if (mountedRef.current) setBusy('')
    }
  }, [load, showToast])

  const confirmLogin = useCallback(async (sessionId) => {
    setBusy('confirm-login')
    try {
      const response = await confirmSparkLoginSession(sessionId)
      acceptWrite(response.data, { resetSelection: true })
      showToast('账号已连接，正在后台同步好友。')
      return { ok: true, data: response.data }
    } catch (error) {
      await load({ silent: true, fresh: true })
      return { ok: false, error: error.message || '确认连接失败，请重新扫码。' }
    } finally {
      if (mountedRef.current) setBusy('')
    }
  }, [acceptWrite, load, showToast])

  const cancelLogin = useCallback(async (sessionId) => {
    if (!sessionId) return { ok: true }
    setBusy('cancel-login')
    try {
      const response = await cancelSparkLoginSession(sessionId)
      acceptWrite(response.data)
      showToast('已取消本次连接。')
      return { ok: true, data: response.data }
    } catch (error) {
      showToast(error.message || '取消连接失败。')
      return { ok: false, error: error.message }
    } finally {
      if (mountedRef.current) setBusy('')
    }
  }, [acceptWrite, showToast])

  const uploadCredentials = useCallback(async (file) => {
    if (!file) return { ok: false, error: '请选择登录态文件。' }
    setBusy('import')
    try {
      const response = await uploadSparkCredentials(file)
      acceptWrite(response.data, { resetSelection: true })
      showToast('登录态已上传，点击「同步好友」核对联系人。')
      return { ok: true, data: response.data }
    } catch (error) {
      return { ok: false, error: error.message || '上传登录态失败。' }
    } finally {
      if (mountedRef.current) setBusy('')
    }
  }, [acceptWrite, showToast])

  const downloadHelper = useCallback(async () => {
    setBusy('helper')
    try {
      const result = await downloadSparkLoginHelper()
      const url = URL.createObjectURL(result.data)
      const link = document.createElement('a')
      link.href = url
      link.download = 'yingmo_extract_cookie.py'
      document.body.appendChild(link)
      link.click()
      link.remove()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
      showToast('已下载本机备用扫码脚本 yingmo_extract_cookie.py。')
      return { ok: true }
    } catch (error) {
      showToast(error.message || '下载备用脚本失败。')
      return { ok: false, error: error.message }
    } finally {
      if (mountedRef.current) setBusy('')
    }
  }, [showToast])

  const unbind = useCallback(async () => {
    setBusy('unbind')
    try {
      const response = await unbindSparkAccount()
      acceptWrite(response.data, { resetSelection: true })
      showToast('已解绑抖音账号，登录态与好友名单已清除。')
      return { ok: true, data: response.data }
    } catch (error) {
      showToast(error.message || '解绑失败。')
      return { ok: false, error: error.message }
    } finally {
      if (mountedRef.current) setBusy('')
    }
  }, [acceptWrite, showToast])

  const beginManualSendAttempt = useCallback(() => {
    sendRequestIdRef.current = createRequestId()
    return sendRequestIdRef.current
  }, [])

  const clearManualSendAttempt = useCallback(() => {
    sendRequestIdRef.current = ''
  }, [])

  const queueJob = useCallback(async (kind, { requestId } = {}) => {
    const effectiveId = requestId
      || (kind === 'send' ? (sendRequestIdRef.current || (sendRequestIdRef.current = createRequestId())) : createRequestId())
    setBusy(kind)
    try {
      const response = await createSparkJob(kind, effectiveId)
      if (kind === 'send') sendRequestIdRef.current = ''
      writeSeqRef.current += 1
      if (response.data?.id) {
        // 任务已并进页面，界面已经是进行中；整页状态在后台补拉，不让按钮多等一个来回。
        watchedJobIdsRef.current.add(response.data.id)
        if (mountedRef.current) setData((current) => mergeSparkJob(current, response.data))
        void load({ silent: true, fresh: true })
      } else {
        await load({ silent: true, fresh: true })
      }
      const messages = {
        sync: '好友同步已排队，结果会自动更新。',
        harvest: '抖音号采集已排队，完成后会自动更新。',
        dry_run: '模拟检查已开始，下方执行记录会实时更新进度。',
        send: '发送任务已提交，结果会在执行记录和回执中更新。',
      }
      showToast(messages[kind] || '任务已提交。')
      return { ok: true, job: response.data }
    } catch (error) {
      if (error?.code === 'SPARK_BUSY') {
        await load({ silent: true, fresh: true })
        showToast('已有任务在排队或运行，请在下方执行记录查看进度。')
        return { ok: false, error: '已有任务在排队或运行，请稍候。', code: error.code }
      }
      // 网络错误时不清空 sendRequestIdRef，允许沿用同一 request_id 幂等重试
      if (kind === 'send' && error?.status && error.status >= 400 && error.status < 500) {
        sendRequestIdRef.current = ''
      }
      showToast(error.message || '提交任务失败。')
      return { ok: false, error: error.message || '提交任务失败。', code: error?.code }
    } finally {
      if (mountedRef.current) setBusy('')
    }
  }, [load, showToast])

  const cancelJob = useCallback(async (jobId) => {
    setBusy(`cancel-${jobId}`)
    try {
      const response = await cancelSparkJob(jobId)
      writeSeqRef.current += 1
      if (response.data?.id && mountedRef.current) setData((current) => mergeSparkJob(current, response.data))
      void load({ silent: true, fresh: true })
      onSendJobSettled?.()
      showToast('已请求取消任务，状态会自动更新。')
      return { ok: true }
    } catch (error) {
      showToast(error.message || '取消任务失败。')
      return { ok: false, error: error.message }
    } finally {
      if (mountedRef.current) setBusy('')
    }
  }, [load, onSendJobSettled, showToast])

  return {
    data,
    loading,
    loadError,
    busy,
    autoRunIntent,
    toast,
    setToast: showToast,
    now,
    selection,
    contactsDirty,
    settledJob,
    dismissSettledJob: clearSettledJob,
    reload: load,
    toggleContact,
    resetSelection,
    saveSelection,
    addManualContact,
    savePlan,
    toggleAutoRun,
    startLoginSession,
    confirmLogin,
    cancelLogin,
    uploadCredentials,
    downloadHelper,
    unbind,
    beginManualSendAttempt,
    clearManualSendAttempt,
    queueJob,
    cancelJob,
  }
}
