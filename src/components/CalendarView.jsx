import { useState } from 'react'
import formatDate, { formatDays } from '../formatDate.js'
import {
  dateToDay,
  dayToDate,
  getMonthStart,
  getPlayingDramas,
  getToday,
  getWeekday,
} from '../timeline.js'
import DramaCard from './DramaCard.jsx'

const weekdays = ['日', '一', '二', '三', '四', '五', '六']

// 日曆的一格最多寫幾個劇名，其他的只算在數量裡
const TITLE_COUNT = 2

// 戲劇列表頁的「日曆」：一次看一個月，每一格是那天演出的戲
// （Calendar.jsx 是選日期用的小日曆，這個是用來瀏覽的大日曆）
// dramas：符合條件的戲，還沒有用日期篩選
// start、end：選的是第幾天到第幾天，還沒選就是 null
// onChangeDays：換日期；onShowMap：換成地圖，看選的日期
function CalendarView({
  dramas,
  start,
  end,
  onChangeDays,
  onShowMap,
  toggleWant,
}) {
  const today = dateToDay(getToday())

  // 正在看哪一個月，用那個月的 1 號表示；還沒選日期，就從今天的月份開始
  const firstDate = start === null ? getToday() : dayToDate(start)
  const [monthStart, setMonthStart] = useState(getMonthStart(firstDate, 0))

  // 從這個月 1 號，到下個月 1 號的前一天，就是這個月的每一天
  const days = []
  const nextMonth = dateToDay(getMonthStart(monthStart, 1))
  for (let item = dateToDay(monthStart); item < nextMonth; item++) {
    days.push(item)
  }

  // 1 號要放在第幾欄，星期日是第 1 欄
  const firstColumn = weekdays.indexOf(getWeekday(monthStart)) + 1

  // 這個月一共有幾部戲，nextMonth - 1 是這個月的最後一天
  const monthCount = getPlayingDramas(
    dramas,
    monthStart,
    dayToDate(nextMonth - 1),
  ).length

  // 選的日期有演出的戲，還沒選就是空的
  const hasDays = start !== null
  const startDate = hasDays ? dayToDate(start) : ''
  const endDate = hasDays ? dayToDate(end) : ''
  const playingDramas = hasDays
    ? getPlayingDramas(dramas, startDate, endDate)
    : []

  // 換到上個月或下個月
  function moveMonth(number) {
    setMonthStart(getMonthStart(monthStart, number))
  }

  // 回到今天：換到這個月，並且選今天
  function showToday() {
    setMonthStart(getMonthStart(getToday(), 0))
    onChangeDays(today, today)
  }

  // 按了某一天：選這一天；再按一次同一天就取消
  function selectDay(item) {
    if (item === start && item === end) {
      onChangeDays(null, null)
    } else {
      onChangeDays(item, item)
    }
  }

  // 這一天的樣子：今天的數字是紅色，選到的有紅色外框
  function getDayClass(item, count) {
    let name = 'month-day'
    if (count > 0) {
      name += ' has-dramas'
    }
    if (item === today) {
      name += ' today'
    }
    if (hasDays && item >= start && item <= end) {
      name += ' is-picked'
    }
    return name
  }

  return (
    <>
      <div className="month-head">
        <button type="button" aria-label="上個月" onClick={() => moveMonth(-1)}>
          ‹
        </button>
        {/* '2027-02-01' → '2027 年 2 月' */}
        <strong aria-live="polite">
          {monthStart.slice(0, 4)} 年 {Number(monthStart.slice(5, 7))} 月
        </strong>
        <button type="button" aria-label="下個月" onClick={() => moveMonth(1)}>
          ›
        </button>
        <button type="button" className="chip" onClick={showToday}>
          今天
        </button>
        <span className="muted">這個月有 {monthCount} 個演出</span>
      </div>

      <div className="month-grid">
        {weekdays.map((name) => (
          <span key={name} className="month-weekday">
            {name}
          </span>
        ))}

        {days.map((item, index) => {
          const date = dayToDate(item)
          const list = getPlayingDramas(dramas, date, date)

          return (
            <button
              key={item}
              type="button"
              className={getDayClass(item, list.length)}
              // 只要設定 1 號的位置，後面的日期就會自動往後排
              style={index === 0 ? { gridColumnStart: firstColumn } : {}}
              aria-label={formatDate(date) + '，' + list.length + ' 個'}
              aria-pressed={hasDays && item >= start && item <= end}
              onClick={() => selectDay(item)}
            >
              <span className="month-number">
                <strong>{index + 1}</strong>
                {list.length > 0 && <span>{list.length} 個</span>}
              </span>

              {/* 只寫前幾個劇名，手機的格子太小，不顯示 */}
              {list.slice(0, TITLE_COUNT).map((drama) => (
                <span key={drama.id} className="month-title">
                  {drama.title}
                </span>
              ))}
            </button>
          )
        })}
      </div>

      {/* 選的那天有哪些戲 */}
      {!hasDays && (
        <p className="muted">按日曆上的一天，下面會列出那天的演出。</p>
      )}

      {hasDays && (
        <section className="type-section">
          <div className="title-row">
            <h2 aria-live="polite">
              {formatDays(startDate, endDate)}
              {start === end && '（' + getWeekday(startDate) + '）'}{' '}
              <span className="muted">{playingDramas.length}</span>
            </h2>
            <button type="button" className="text-button" onClick={onShowMap}>
              在地圖上看
            </button>
          </div>

          {playingDramas.length === 0 && (
            <p>沒有符合的演出，換一天或換一個條件看看。</p>
          )}

          <div className="drama-grid">
            {playingDramas.map((drama) => (
              <DramaCard
                key={drama.id}
                drama={drama}
                toggleWant={toggleWant}
              />
            ))}
          </div>
        </section>
      )}
    </>
  )
}

export default CalendarView
