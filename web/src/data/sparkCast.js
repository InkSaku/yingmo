// 续火花值班角色的选择（D-140）：记在这台设备上，不进账号。
export const SPARK_CAST = [
  { value: 'frog', label: '奶蛙' },
  { value: 'giant', label: '灭建国' },
]

const KEY = 'yingmo-spark-cast'

export function readSparkCast() {
  try {
    const saved = localStorage.getItem(KEY)
    if (SPARK_CAST.some((item) => item.value === saved)) return saved
  } catch { /* 读不到就请奶蛙值班。 */ }
  return 'frog'
}

export function saveSparkCast(value) {
  try {
    localStorage.setItem(KEY, value)
  } catch { /* 这次打开仍按所选值班。 */ }
}
