// 日期列用到的計算
// 用「第幾天」來計算：第 0 天是 2027/1/1，第 1 天是 1/2
// 1/1 以前就是負數，例如第 -1 天是 2026/12/31，所以前後都沒有限制
const FIRST_DAY = new Date('2027-01-01').getTime()
const ONE_DAY = 24 * 60 * 60 * 1000 // 一天有幾毫秒

// 第幾天 → 日期，例如 36 → '2027-02-06'
export function dayToDate(day) {
  return new Date(FIRST_DAY + day * ONE_DAY).toISOString().slice(0, 10)
}

// 日期 → 第幾天，例如 '2027-02-06' → 36
export function dateToDay(date) {
  return (new Date(date).getTime() - FIRST_DAY) / ONE_DAY
}

// 日期 → 星期幾，例如 '2027-02-06' → '六'
export function getWeekday(date) {
  return '日一二三四五六'[new Date(date).getUTCDay()]
}

// 找出某一天的月份，往前或往後幾個月的 1 號
// 例如 getMonthStart('2026-12-25', 1) 是 '2027-01-01'，0 就是同一個月
export function getMonthStart(date, number) {
  // 切成年和月，Number('02') 會變成 2
  const parts = date.split('-')
  const year = Number(parts[0])
  const month = Number(parts[1])

  // Date.UTC 的月份從 0 開始，所以要減 1；超過 12 月會自動換到下一年
  const start = new Date(Date.UTC(year, month - 1 + number, 1))
  return start.toISOString().slice(0, 10)
}

// 今天的日期，例如 '2027-01-04'；padStart 會把 '1' 補成 '01'
export function getToday() {
  const now = new Date()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const date = String(now.getDate()).padStart(2, '0')

  return now.getFullYear() + '-' + month + '-' + date
}

// 這個週末是第幾天到第幾天；週末演出最多，所以打開地圖時先看週末
// 今天已經是星期日，就只有今天
export function getWeekend() {
  let start = dateToDay(getToday())

  while (!'六日'.includes(getWeekday(dayToDate(start)))) {
    start = start + 1
  }

  const isSunday = getWeekday(dayToDate(start)) === '日'
  return { start: start, end: isSunday ? start : start + 1 }
}

// 這部戲在 startDate 到 endDate 之間有沒有演出，只看一天時兩個日期一樣
export function isPlaying(drama, startDate, endDate) {
  // 真實的節目不是每天都演，所以有 dates 記錄每一個演出的日子
  if (drama.dates) {
    return drama.dates.some((date) => startDate <= date && date <= endDate)
  }

  // 自己新增的戲沒有 dates，就看兩段時間有沒有重疊
  return drama.startDate <= endDate && drama.endDate >= startDate
}

// 只留下那段時間有演出的戲
export function getPlayingDramas(dramas, startDate, endDate) {
  return dramas.filter((drama) => isPlaying(drama, startDate, endDate))
}
