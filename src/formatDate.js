// 把 '2027-01-08' 變成比較好讀的 '1/8'
function formatDate(date) {
  // split('-') 會切成 ['2027', '01', '08']
  const parts = date.split('-')

  // Number('01') 會變成 1，去掉前面的 0
  return Number(parts[1]) + '/' + Number(parts[2])
}

// 演出期間，例如 '2027/1/8 – 1/10'；只演一天就只寫一個日期
export function formatRange(drama) {
  // 前 4 個字是年份
  const startYear = drama.startDate.slice(0, 4)
  const endYear = drama.endDate.slice(0, 4)
  const start = startYear + '/' + formatDate(drama.startDate)

  if (drama.startDate === drama.endDate) {
    return start
  }

  // 跨年時，結束日期也要寫年份，例如 '2026/12/17 – 2027/1/31'
  const end = formatDate(drama.endDate)
  return start + ' – ' + (startYear === endYear ? end : endYear + '/' + end)
}

// 選的日期，例如 '1/16'，或是一段時間 '1/16 – 1/20'
export function formatDays(startDate, endDate) {
  return startDate === endDate
    ? formatDate(startDate)
    : formatDate(startDate) + ' – ' + formatDate(endDate)
}

// 把很多劇名接起來，太多的話只寫前 3 部，例如 'A、B、C 等 8 個'
export function formatTitles(titles) {
  if (titles.length <= 3) {
    return titles.join('、')
  }
  return titles.slice(0, 3).join('、') + ' 等 ' + titles.length + ' 個'
}

export default formatDate
