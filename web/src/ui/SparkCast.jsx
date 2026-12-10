import { useCallback, useState } from 'react'
import { readSparkCast, saveSparkCast, SPARK_CAST } from '../data/sparkCast.js'
import { SparkGiant } from './SparkGiant.jsx'
import { SparkMascot } from './SparkMascot.jsx'

// 续火花扉页右侧的值班角色（D-140）：奶蛙或灭建国，一次只上一位。
// 舞台右上角的值班表由用户自己选，选择记在这台设备上；
// 连戳八下把值班的气跑了，另一位顶班，只算这一次打开，不改用户的选择。
// ref 交给正在值班的那一位，页面照旧调用 cue、cheer、deliver。
export function SparkCast({ mood, onLand, ref }) {
  const [duty, setDuty] = useState(readSparkCast)
  const [swapped, setSwapped] = useState(false)

  const choose = (value) => {
    saveSparkCast(value)
    if (value === duty) return
    setDuty(value)
    setSwapped(true)
  }
  const handleLeave = useCallback(() => {
    setDuty((current) => (current === 'giant' ? 'frog' : 'giant'))
    setSwapped(true)
  }, [])

  const actor = { ref, mood, onLand, onLeave: handleLeave, enter: swapped }

  return (
    <div className="sp-cast">
      {duty === 'giant'
        ? <SparkGiant key="giant" {...actor} />
        : <SparkMascot key="frog" {...actor} />}
      <div className="sp-duty" role="group" aria-label="值班角色">
        <span className="sp-duty-label" aria-hidden="true">值班</span>
        {SPARK_CAST.map((item) => (
          <button
            key={item.value}
            type="button"
            className="sp-duty-pick"
            aria-pressed={duty === item.value}
            onClick={() => choose(item.value)}
          >
            {item.label}
          </button>
        ))}
      </div>
    </div>
  )
}
