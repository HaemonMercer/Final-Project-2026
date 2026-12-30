import { useEffect, useState } from 'react'
import formatDate from '../formatDate.js'
import {
  dateToDay,
  dayToDate,
  getMonthStart,
  getPlayingDramas,
  getToday,
  getWeekday,
  getWeekend,
} from '../timeline.js'

const weekdays = ['日', '一', '二', '三', '四', '五', '六']

// 彈窗式日曆：可以選一天，也可以選一段時間
// 第一次按是開始，第二次按是結束；上面的按鈕可以快速選好
// start、end：選的是第幾天到第幾天，還沒選就是 null
// onChangeDays：換日期，onClose：關掉日曆
function Calendar({ dramas, start, end, onChangeDays, onClose }) {
  // 正在看哪一個月，用那個月的 1 號表示；還沒選日期，就從今天的月份開始
  const firstDate = start === null ? getToday() : dayToDate(start)
  const [monthStart, setMonthStart] = useState(getMonthStart(firstDate, 0))

  // 是不是已經選了開始，正在等使用者選結束
  const [isPickingEnd, setIsPickingEnd] = useState(false)

  // 滑鼠指著哪一天，選結束之前可以先看到範圍
  const [pointedDay, setPointedDay] = useState(null)

  // 按 Esc 也可以關掉日曆
  useEffect(() => {
    function handleKeyDown(event) {
      if (event.key === 'Escape') {
        onClose()
      }
    }

    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [onClose])

  // 快速選擇的按鈕：名稱、開始、結束
  const today = dateToDay(getToday())
  const weekend = getWeekend()
  const presets = [
    { name: '今天', start: today, end: today },
    { name: '這週末', start: weekend.start, end: weekend.end },
    { name: '七天內', start: today, end: today + 6 },
    { name: '三十天內', start: today, end: today + 29 },
  ]

  // 從這個月 1 號，到下個月 1 號的前一天，就是這個月的每一天
  const days = []
  const nextMonth = dateToDay(getMonthStart(monthStart, 1))
  for (let item = dateToDay(monthStart); item < nextMonth; item++) {
    days.push(item)
  }

  // 1 號要放在第幾欄，星期日是第 1 欄
  const firstColumn = weekdays.indexOf(getWeekday(monthStart)) + 1

  // 畫面上的範圍到哪一天：正在選結束時，先畫到滑鼠指著的那天
  const shownEnd =
    isPickingEnd && pointedDay !== null && pointedDay > start ? pointedDay : end

  // 換到前面或後面幾個月，一年就是 12 個月
  function moveMonth(number) {
    setMonthStart(getMonthStart(monthStart, number))
  }

  // 按了某一天
  function selectDay(item) {
    if (isPickingEnd && item >= start) {
      onChangeDays(start, item)
      setIsPickingEnd(false)
    } else {
      // 第一次按，或是按了比開始更早的日子，就從這天重新開始
      onChangeDays(item, item)
      setIsPickingEnd(true)
    }
    setPointedDay(null)
  }

  // 這一天的樣子：範圍裡是淺色，開始和結束是紅色
  function getDayClass(item) {
    let name = 'calendar-day'
    if (item === today) {
      name += ' today'
    }
    if (start !== null && item >= start && item <= shownEnd) {
      name += ' in-range'
      if (item === start) {
        name += ' is-start'
      }
      if (item === shownEnd) {
        name += ' is-end'
      }
    }
    return name
  }

  // 最下面的提示
  let hint = '選開始的日期'
  if (isPickingEnd) {
    hint = '再選結束的日期，只看一天就按完成'
  } else if (start !== null) {
    hint = '共 ' + (end - start + 1) + ' 天'
  }

  return (
    <>
      {/* 透明的背景，按日曆以外的地方就會關掉 */}
      <div className="calendar-backdrop" onClick={onClose}></div>

      <div className="calendar" role="dialog" aria-label="選擇日期">
        <div className="calendar-presets">
          {presets.map((item) => (
            <button
              key={item.name}
              type="button"
              className="chip"
              aria-pressed={start === item.start && end === item.end}
              onClick={() => {
                onChangeDays(item.start, item.end)
                onClose()
              }}
            >
              {item.name}
            </button>
          ))}
        </div>

        <div className="calendar-head">
          <button
            type="button"
            aria-label="前一年"
            onClick={() => moveMonth(-12)}
          >
            «
          </button>
          <button
            type="button"
            aria-label="上個月"
            onClick={() => moveMonth(-1)}
          >
            ‹
          </button>
          {/* '2027-02-01' → '2027 年 2 月' */}
          <strong aria-live="polite">
            {monthStart.slice(0, 4)} 年 {Number(monthStart.slice(5, 7))} 月
          </strong>
          <button type="button" aria-label="下個月" onClick={() => moveMonth(1)}>
            ›
          </button>
          <button
            type="button"
            aria-label="後一年"
            onClick={() => moveMonth(12)}
          >
            »
          </button>
        </div>

        <div className="calendar-grid" onMouseLeave={() => setPointedDay(null)}>
          {weekdays.map((name) => (
            <span key={name} className="calendar-weekday">
              {name}
            </span>
          ))}

          {days.map((item, index) => {
            const date = dayToDate(item)
            const count = getPlayingDramas(dramas, date, date).length

            return (
              <button
                key={item}
                type="button"
                className={getDayClass(item)}
                // 只要設定 1 號的位置，後面的日期就會自動往後排
                style={index === 0 ? { gridColumnStart: firstColumn } : {}}
                aria-label={formatDate(date) + '，' + count + ' 個'}
                aria-pressed={start !== null && item >= start && item <= end}
                onMouseEnter={() => setPointedDay(item)}
                onClick={() => selectDay(item)}
              >
                {index + 1}
                {/* 小小的數字是那天有幾部戲 */}
                <span>{count > 0 && count}</span>
              </button>
            )
          })}
        </div>

        <div className="calendar-foot">
          <span className="muted" aria-live="polite">
            {hint}
          </span>
          <button type="button" className="chip" autoFocus onClick={onClose}>
            完成
          </button>
        </div>
      </div>
    </>
  )
}

export default Calendar
