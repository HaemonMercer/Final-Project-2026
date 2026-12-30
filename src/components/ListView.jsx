import { useState } from 'react'
import types from '../data/types.js'
import { getToday } from '../timeline.js'
import DramaCard from './DramaCard.jsx'

// 看全部類型時，每一種先列出幾部，按「看全部」才會全部顯示
const FIRST_COUNT = 6

// 只看一種類型時，一次多顯示幾個；一次全部顯示會很慢（音樂會有一千多個）
const MORE_COUNT = 60

// 戲劇列表頁的「列表」：每一種類型自己一區
// dramas：符合條件的戲；type：選的類型，沒有選是「全部」
// onChangeType：按「看全部○○」時，換成那一種類型
function ListView({ dramas, type, onChangeType, toggleWant }) {
  const today = getToday()

  // 只看一種類型時，現在顯示幾個
  const [count, setCount] = useState(MORE_COUNT)

  // 要顯示哪幾種類型，沒有戲的不顯示
  const shownTypes = types.filter((item) =>
    dramas.some((drama) => drama.type === item.name),
  )

  return (
    <>
      {shownTypes.map((item) => {
        // 已經演完的排到後面；一樣是演完或還沒演完的，順序不變
        const list = dramas
          .filter((drama) => drama.type === item.name)
          .sort(
            (a, b) => Number(a.endDate < today) - Number(b.endDate < today),
          )
        const shownList = list.slice(0, type === '全部' ? FIRST_COUNT : count)

        return (
          <section key={item.name} className="type-section">
            <div className="title-row">
              <h2>
                {item.name} <span className="muted">{list.length}</span>
              </h2>
              {type === '全部' && shownList.length < list.length && (
                <button
                  type="button"
                  className="text-button"
                  onClick={() => {
                    onChangeType(item.name)
                    setCount(MORE_COUNT)
                    window.scrollTo(0, 0)
                  }}
                >
                  看全部{item.name}
                </button>
              )}
            </div>

            <div className="drama-grid">
              {/* 用 map 把每一筆資料變成一張卡片，key 讓 React 分辨每張卡片 */}
              {shownList.map((drama) => (
                <DramaCard
                  key={drama.id}
                  drama={drama}
                  toggleWant={toggleWant}
                />
              ))}
            </div>

            {type !== '全部' && shownList.length < list.length && (
              <button
                type="button"
                className="button more-button"
                onClick={() => setCount(count + MORE_COUNT)}
              >
                再看 {Math.min(MORE_COUNT, list.length - count)} 個
              </button>
            )}
          </section>
        )
      })}
    </>
  )
}

export default ListView
