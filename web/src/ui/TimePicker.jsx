import { useLayoutEffect, useRef, useState } from 'react'
import { beijingDateTime, monthDays, shiftDate, twoDigits } from '../data/pickerDate.js'
import { attachTimeWheel } from '../motion/timeWheel.js'
import { Picker } from './Picker.jsx'
import '../styles/time-picker.css'

const weekdays = ['日', '一', '二', '三', '四', '五', '六']

function selectedDay(day) {
  return { day, month: day.slice(0, 7), monthsOpen: false }
}

function Calendar({ calendar, today, onChange }) {
  const { day, month, monthsOpen } = calendar
  const grid = useRef(null)
  const [year, number] = month.split('-')
  const activeDay = day.startsWith(month) ? day : month + '-01'
  const step = monthsOpen ? 12 : 1
  const previous = shiftDate(month + '-01', { months: -step })
  const next = shiftDate(month + '-01', { months: step })

  function focusDay() {
    requestAnimationFrame(() => grid.current?.querySelector('[tabindex="0"]')?.focus())
  }

  function navigate(event, date, index) {
    const offset = {
      ArrowLeft: { days: -1 }, ArrowRight: { days: 1 },
      ArrowUp: { days: -7 }, ArrowDown: { days: 7 },
      Home: { days: -(index % 7) }, End: { days: 6 - index % 7 },
      PageUp: { months: event.shiftKey ? -12 : -1 }, PageDown: { months: event.shiftKey ? 12 : 1 },
    }[event.key]
    if (!offset) return
    event.preventDefault()
    const target = shiftDate(date, offset)
    if (!target) return
    onChange(selectedDay(target))
    focusDay()
  }

  return <div className="picker-calendar">
    <div className="picker-nav">
      <button type="button" aria-expanded={monthsOpen}
        onClick={() => onChange({ ...calendar, monthsOpen: !monthsOpen })}>
        <span aria-live="polite">
          <b>{year}</b> 年{!monthsOpen && <> <b>{Number(number)}</b> 月</>}
        </span>
        <span className="picker-chevron" aria-hidden="true" />
      </button>
      <button type="button" onClick={() => onChange(selectedDay(today))}>今天</button>
      <button type="button" disabled={!previous} aria-label={monthsOpen ? '上一年' : '上个月'}
        onClick={() => onChange({ ...calendar, month: previous.slice(0, 7) })}>←</button>
      <button type="button" disabled={!next} aria-label={monthsOpen ? '下一年' : '下个月'}
        onClick={() => onChange({ ...calendar, month: next.slice(0, 7) })}>→</button>
    </div>
    {monthsOpen ? (
      <div className="picker-months">
        {Array.from({ length: 12 }, (_, i) => {
          const key = year + '-' + twoDigits(i + 1)
          return <button type="button" key={key} aria-pressed={month === key}
            onClick={() => {
              onChange({ ...calendar, month: key, monthsOpen: false })
              focusDay()
            }}>{i + 1} 月</button>
        })}
      </div>
    ) : <>
      <div className="picker-week" aria-hidden="true">
        {weekdays.map(label => <span key={label}>{label}</span>)}
      </div>
      <div ref={grid} className="picker-days" role="group" aria-label="日期">
        {monthDays(month).map((date, index) => date ? (
          <button type="button" key={date} aria-pressed={date === day}
            aria-current={date === today ? 'date' : undefined}
            aria-label={date.replace('-', '年').replace('-', '月') + '日，周' + weekdays[index % 7]}
            data-adjacent={!date.startsWith(month)} data-initial={date === day || undefined}
            tabIndex={date === activeDay ? 0 : -1}
            onKeyDown={event => navigate(event, date, index)} onClick={() => onChange(selectedDay(date))}>
            <span>{Number(date.slice(-2))}</span>
          </button>
        ) : <span key={index} />)}
      </div>
    </>}
  </div>
}

function ClockPart({ label, value, limit, onChange, wheel }) {
  const root = useRef(null)
  useLayoutEffect(() => {
    const control = attachTimeWheel(root.current, limit, onChange)
    wheel.current = control
    return () => control.dispose()
  }, [limit, onChange, wheel])

  return <div className="picker-part" ref={root}>
    <div aria-hidden="true" className="picker-reel">
      <span /><span /><span /><span /><span />
    </div>
    <button type="button" aria-label={'减少' + label} onClick={() => wheel.current.step(-1)} />
    <input type="text" inputMode="numeric" autoComplete="off" maxLength={2}
      aria-label={label} value={value} aria-invalid={!value || Number(value) >= limit}
      onChange={event => {
        const digits = event.target.value
        if (/^\d{0,2}$/.test(digits)) wheel.current.set(digits)
      }}
      onFocus={event => event.target.select()}
      onClick={event => {
        const input = event.currentTarget
        input.focus()
        // WebKit 在点按结束时会重设光标，等它落定后再选中两位数字。
        requestAnimationFrame(() => {
          if (document.activeElement === input && input.value === value) input.setSelectionRange(0, value.length)
        })
      }}
      onBlur={() => { if (value) onChange(twoDigits(value)) }}
      onKeyDown={event => {
        if (event.key === 'Enter') event.currentTarget.blur()
        const delta = { ArrowUp: 1, ArrowDown: -1, PageUp: 5, PageDown: -5 }[event.key]
        if (!delta) return
        event.preventDefault()
        wheel.current.step(delta)
      }} />
    <button type="button" aria-label={'增加' + label} onClick={() => wheel.current.step(1)} />
  </div>
}

function TimePanel({ value, withDate, onPick }) {
  const [now] = useState(() => beijingDateTime(Date.now()))
  const initial = value || now
  const [calendar, setCalendar] = useState(() => selectedDay((withDate ? initial : now).slice(0, 10)))
  const { day, month } = calendar
  const [hour, setHour] = useState(initial.slice(-5, -3))
  const [minute, setMinute] = useState(initial.slice(-2))
  const valid = hour && minute && Number(hour) < 24 && Number(minute) < 60
  const hours = useRef(null)
  const minutes = useRef(null)

  function apply() {
    const time = hours.current.read() + ':' + minutes.current.read()
    onPick(withDate ? day + 'T' + time : time)
  }

  function chooseNow() {
    const current = beijingDateTime(Date.now())
    setCalendar(selectedDay(current.slice(0, 10)))
    hours.current.set(current.slice(11, 13))
    minutes.current.set(current.slice(-2))
  }

  return <>
    {withDate && <Calendar calendar={calendar} today={now.slice(0, 10)} onChange={setCalendar} />}
    <div className="picker-clock">
      {withDate && <span>
        {!day.startsWith(month.slice(0, 4)) && <>{day.slice(0, 4)} 年<br /></>}
        {Number(day.slice(5, 7))} 月 {Number(day.slice(8))} 日
      </span>}
      <div className="picker-digits">
        <ClockPart wheel={hours} label="小时" value={hour} limit={24} onChange={setHour} />
        <span aria-hidden="true">:</span>
        <ClockPart wheel={minutes} label="分钟" value={minute} limit={60} onChange={setMinute} />
      </div>
      {withDate && <button type="button" onClick={chooseNow}>此刻</button>}
    </div>
    {!valid && <p className="picker-error" role="alert">小时请填 00–23，分钟请填 00–59。</p>}
    <footer>
      {withDate && value && <button type="button" onClick={() => onPick('')}>改用发布时间</button>}
      <button className="picker-apply" type="button" disabled={!valid}
        onClick={apply}>确定</button>
    </footer>
  </>
}

export function TimePicker({ label, value, onChange, withDate = false }) {
  return <Picker label={label} hint="北京时间" display={value.replace('T', ' ')} placeholder="使用发布时间">
    {close => <TimePanel withDate={withDate} value={value} onPick={next => {
      close()
      if (value !== next) onChange(next)
    }} />}
  </Picker>
}
