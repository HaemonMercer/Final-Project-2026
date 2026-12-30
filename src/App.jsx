import { useEffect, useState } from 'react'
import { Routes, Route, useLocation } from 'react-router'
import Navbar from './components/Navbar.jsx'
import Home from './pages/Home.jsx'
import DramaList from './pages/DramaList.jsx'
import DramaDetail from './pages/DramaDetail.jsx'
import AddDrama from './pages/AddDrama.jsx'
import defaultDramas from './data/allDramas.js'
import { NO_FILTERS } from './filters.js'
import './App.css'

// 存在 localStorage 時用的名稱
// GitHub Pages 上，同一個帳號的網站會共用 localStorage，所以名稱要特別一點
// 改了預設的資料時，把後面的數字加 1，瀏覽器就不會用舊的資料
const STORAGE_KEY = 'taiwan-drama-map-6'

// 以前用過的名稱，lastId 是那一版預設的戲最後一個編號
const oldVersions = [
  { key: 'taiwan-drama-map-5', lastId: 959 },
  { key: 'taiwan-drama-map-4', lastId: 634 },
  { key: 'taiwan-drama-map-3', lastId: 115 },
  { key: 'taiwan-drama-map-2', lastId: 100 },
]

// 打開網頁時，先看瀏覽器裡有沒有上次存的資料
function loadDramas() {
  const saved = localStorage.getItem(STORAGE_KEY)

  // localStorage 只能存文字，JSON.parse 把文字變回陣列
  if (saved) {
    return JSON.parse(saved)
  }

  // 找出最近一次用過的舊版
  const old = oldVersions.find((item) => localStorage.getItem(item.key))

  // 都沒有，表示第一次打開，就用預設的資料
  if (!old) {
    return defaultDramas
  }

  // 有舊版的資料：預設的戲換成新的內容，只留下「想看」；自己新增的戲不變
  const oldDramas = JSON.parse(localStorage.getItem(old.key)).map((drama) => {
    const original = defaultDramas.find(
      (item) => item.id === drama.id && item.title === drama.title,
    )
    return original ? { ...original, wantToSee: drama.wantToSee } : drama
  })

  // 再加上那一版之後才有的戲
  const newDramas = defaultDramas.filter((drama) => drama.id > old.lastId)
  return [...oldDramas, ...newDramas]
}

function App() {
  // 所有戲劇的資料放在 App，再用 props 傳給需要的頁面
  // 放函式 loadDramas（沒有加括號），React 只會在第一次執行它
  const [dramas, setDramas] = useState(loadDramas)

  // 篩選的條件：地區、縣市、類型、節日、日期、想看
  // 放在 App，列表、地圖、日曆才會共用，看完一部戲再回來也不會消失
  const [filters, setFilters] = useState(NO_FILTERS)

  // 取得目前的網址，例如 pathname 是 '/dramas'、search 是 '?view=map'
  const { pathname, search } = useLocation()

  // 是不是正在用地圖看戲劇列表
  const isMap = pathname === '/dramas' && search.includes('view=map')

  // dramas 每次改變（新增、刪除、想看），就存到瀏覽器裡
  // JSON.stringify 把陣列變成文字，重新整理之後資料才會還在
  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(dramas))
  }, [dramas])

  // 換頁時回到最上面，不然會停在上一頁捲到的位置
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [pathname])

  // 新增一部戲，newDrama 是表單傳來的資料
  function addDrama(newDrama) {
    // ...newDrama 會把表單的欄位全部複製進來，再補上編號和「想看」
    // Date.now() 是目前的時間（毫秒），用來當作不會重複的編號
    const drama = { ...newDrama, id: Date.now(), wantToSee: false }

    // 用新的一筆加上原本的資料，做出新的陣列，React 才會更新畫面
    // 新的放在最前面，回到列表馬上就看得到
    setDramas([drama, ...dramas])

    // 清除篩選，不然新的戲可能會被條件擋住
    setFilters(NO_FILTERS)
  }

  // 刪除一部戲，id 是要刪除的編號
  function deleteDrama(id) {
    // filter 會留下「編號不一樣」的戲，所以要刪除的那一部就不見了
    setDramas(dramas.filter((drama) => drama.id !== id))
  }

  // 加入或取消「想看」
  function toggleWant(id) {
    // map 會一部一部檢查，只改編號一樣的那一部，! 會把 true 和 false 互換
    setDramas(
      dramas.map((drama) =>
        drama.id === id ? { ...drama, wantToSee: !drama.wantToSee } : drama,
      ),
    )
  }

  // 改變一部分的條件，例如 changeFilters({ type: '音樂劇' })，沒寫到的條件不變
  function changeFilters(changes) {
    // old 是最新的條件，這樣連續改兩次時，第一次改的才不會不見
    setFilters((old) => ({ ...old, ...changes }))
  }

  return (
    <>
      {/* 導覽列放在 Routes 外面，所以每一頁都看得到 */}
      <Navbar />

      {/* Routes 會依照網址，只顯示其中一個頁面 */}
      <main>
        <Routes>
          <Route
            path="/"
            element={<Home dramas={dramas} toggleWant={toggleWant} />}
          />
          {/* 戲劇列表頁裡面有列表、地圖、日曆三種看法 */}
          <Route
            path="/dramas"
            element={
              <DramaList
                dramas={dramas}
                toggleWant={toggleWant}
                filters={filters}
                onChangeFilters={changeFilters}
              />
            }
          />
          {/* :id 是會變動的部分，例如 /dramas/3 就是第 3 部戲 */}
          <Route
            path="/dramas/:id"
            element={
              <DramaDetail
                dramas={dramas}
                deleteDrama={deleteDrama}
                toggleWant={toggleWant}
              />
            }
          />
          <Route path="/add" element={<AddDrama addDrama={addDrama} />} />
        </Routes>
      </main>

      {/* 地圖會填滿整個畫面，所以不顯示頁尾 */}
      {!isMap && (
        <footer className="footer">
          演出資料整理自售票網站、各場館和文化局官網、維基百科（2026/12/31），實際場次以官網為準。海報的著作權屬於各主辦單位，場館模型為簡化版。
        </footer>
      )}
    </>
  )
}

export default App
