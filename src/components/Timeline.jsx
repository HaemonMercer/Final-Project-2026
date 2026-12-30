import { useState } from 'react'
import formatDate from '../formatDate.js'
import { dayToDate, getPlayingDramas, getWeekday } from '../timeline.js'
import Calendar from './Calendar.jsx'

// 日期列：往前往後都沒有盡頭
// start、end：選的是第幾天到第幾天，只選一天時兩個一樣；onChangeDays：換日期
function Timeline({ dramas, start, end, onChangeDays }) {
  // 日曆有沒有打開
  const [isOpen, setIsOpen] = useState(false)

  // 關掉日曆之後，回到打開日曆的按鈕，用鍵盤操作時才不會迷路
  function closeCalendar() {
    setIsOpen(false)
    document.getElementById('calendar-button').focus()
  }

  // 顯示 9 天，選的日期放在中間；超過 9 天放不下，就從開始那天排起
  const isLong = end - start >= 9
  const middle = isLong ? start + 4 : Math.floor((start + end) / 2)
  const cells = [-4, -3, -2, -1, 0, 1, 2, 3, 4].map((i) => middle + i)

  // 手機放不下 9 天，只顯示 5 天
  const mobileStart = isLong ? start : middle - 2

  // 按鈕上的年和月，看的是開始那天
  const startDate = dayToDate(start)

  // 每一天的樣子，選的範圍用同一條底色連起來
  function getDayClass(item) {
    let name = 'day'
    if (item < mobileStart || item > mobileStart + 4) {
      name += ' computer-only'
    }
    if (item >= start && item <= end) {
      name += ' in-range'
    }
    if (item === start) {
      name += ' is-start'
    }
    if (item === end) {
      name += ' is-end'
    }
    return name
  }

  return (
    <section className="timeline" aria-label="選擇日期">
      <button
        type="button"
        id="calendar-button"
        className="calendar-button"
        aria-label="打開日曆，可以選一段時間"
        aria-expanded={isOpen}
        onClick={() => setIsOpen(true)}
      >
        {/* 日曆的圖示 */}
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M4 6h16v14H4zM4 10h16M8 3v5M16 3v5" />
        </svg>
        {/* 選很長的時間時，日期列放不下結束那天，所以寫在這裡 */}
        {isLong ? (
          <>
            <span>{formatDate(startDate)}</span>
            <span>– {formatDate(dayToDate(end))}</span>
          </>
        ) : (
          <>
            <span>{startDate.slice(0, 4)}</span>
            <strong>{Number(startDate.slice(5, 7))} 月</strong>
          </>
        )}
      </button>

      {isOpen && (
        <Calendar
          dramas={dramas}
          start={start}
          end={end}
          onChangeDays={onChangeDays}
          onClose={closeCalendar}
        />
      )}

      {/* 整段一起移動 7 天，選週末時按一下就是下個週末 */}
      <button
        type="button"
        className="day-arrow"
        aria-label="前一週"
        onClick={() => onChangeDays(start - 7, end - 7)}
      >
        ‹
      </button>

      <div className="days">
        {cells.map((item) => {
          const date = dayToDate(item)
          const count = getPlayingDramas(dramas, date, date).length

          return (
            <button
              key={item}
              type="button"
              className={getDayClass(item)}
              aria-pressed={item >= start && item <= end}
              onClick={() => onChangeDays(item, item)}
            >
              <span>{getWeekday(date)}</span>
              <strong>{formatDate(date)}</strong>
              <span>{count === 0 ? '—' : count + ' 個'}</span>
            </button>
          )
        })}
      </div>

      <button
        type="button"
        className="day-arrow"
        aria-label="後一週"
        onClick={() => onChangeDays(start + 7, end + 7)}
      >
        ›
      </button>
    </section>
  )
}

export default Timeline
