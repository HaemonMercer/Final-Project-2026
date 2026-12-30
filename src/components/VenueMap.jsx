import { useState } from 'react'
import { useSearchParams } from 'react-router'
import { isInRegion } from '../data/regions.js'
import themes from '../data/themes.js'
import venues from '../data/venues.js'
import { isMatch } from '../filters.js'
import { formatDays } from '../formatDate.js'
import {
  getCountyGoal,
  getNearbyView,
  getRegionView,
  getVenueView,
  TAIWAN_VIEW,
} from '../places.js'
import { dayToDate, getPlayingDramas } from '../timeline.js'
import Breadcrumb from './Breadcrumb.jsx'
import CountyPanel from './CountyPanel.jsx'
import DayPanel from './DayPanel.jsx'
import FilterSelects from './FilterSelects.jsx'
import LayerPanel from './LayerPanel.jsx'
import NearbyPanel from './NearbyPanel.jsx'
import TablePanel from './TablePanel.jsx'
import TaiwanMap from './TaiwanMap.jsx'
import Timeline from './Timeline.jsx'
import VenuePanel from './VenuePanel.jsx'

// 左邊卡片的四個分頁
const tabs = ['演出', '圖層', '附近', '資料表']

// 這部戲在哪個縣市演出
function getCity(drama) {
  return venues.find((venue) => venue.id === drama.venueId).city
}

// 戲劇列表頁的「地圖」：整個畫面都是地圖，其他資料浮在地圖上面
// filters：篩選的條件，放在 App.jsx，列表和日曆也用同一份
// days：選了第幾天到第幾天 { start, end }，0 是 2027/1/1
function VenueMap({
  dramas,
  toggleWant,
  filters,
  days,
  onChangeFilters,
  onChangeFestival,
}) {
  const { region, city, type, festival, onlyWant } = filters

  // 網址可以指定場館，例如 /dramas?view=map&venue=wwy&date=2027-02-06
  const [searchParams] = useSearchParams()
  const urlVenue = venues.find((item) => item.id === searchParams.get('venue'))

  // 目前選的縣市，null 代表還沒有選；篩選條件裡沒有選是「全部」
  const countyName = city === '全部' ? null : city

  // 目前選的場館，null 代表還沒有選
  const [venueId, setVenueId] = useState(urlVenue ? urlVenue.id : null)

  // 左邊卡片有沒有打開、在看哪一個分頁
  const [isPanelOpen, setIsPanelOpen] = useState(true)
  const [tab, setTab] = useState('演出')

  // 每一種圖層要不要顯示
  const [layers, setLayers] = useState({
    titles: true,
    venues: true,
    names: true,
    lines: true,
    models: true,
    buildings: true,
    roads: true,
    parks: true,
    water: true,
    labels: true,
  })

  // 有沒有按「只看這個縣市」
  const [onlyCounty, setOnlyCounty] = useState(false)

  // 有沒有按「只看有演出的」：選的日期沒有演出的場館會隱藏
  const [onlyToday, setOnlyToday] = useState(false)

  // 主題圖：縣市的顏色代表什麼
  const [themeId, setThemeId] = useState('today')

  // 查附近的條件：從哪個場館開始、幾公里以內
  const [nearby, setNearby] = useState({ venue: venues[0], radius: 20 })

  // 在資料表或附近的清單裡，指著哪個場館
  const [focusId, setFocusId] = useState(null)

  // 要地圖飛去哪裡 { x, y, width }，換成新的地圖就會飛過去
  // 放函式 getFirstGoal（沒有加括號），React 只會在第一次執行它
  const [goal, setGoal] = useState(getFirstGoal)

  // 是不是已經放大到看得到街道
  const [isStreet, setIsStreet] = useState(false)

  // 用 id 找出場館的完整資料，還沒選場館的時候會是 undefined
  const venue = venues.find((item) => item.id === venueId)

  // 「附近」和「資料表」要看全台灣的地圖，其他分頁才會顯示縣市或街道
  const isNearby = tab === '附近'
  const isTable = tab === '資料表'
  const isWholeMap = isNearby || isTable
  const mapCounty = isWholeMap ? null : countyName

  // 只留下符合條件的戲，四個分頁、地圖和日期列都用這些戲
  // 縣市先不篩選，地圖上才看得到旁邊的縣市；
  // 「附近」是用距離找場館，會跨過地區，所以地區也不篩選
  const mapDramas = dramas.filter((drama) =>
    isMatch(drama, {
      ...filters,
      city: '全部',
      region: isNearby ? '全部' : region,
    }),
  )

  // 找出選的日期有演出的戲
  const startDate = dayToDate(days.start)
  const endDate = dayToDate(days.end)
  const playingDramas = getPlayingDramas(mapDramas, startDate, endDate)

  // 選的日期要怎麼寫，例如 '1/16' 或 '1/16 – 1/20'
  const dateText = formatDays(startDate, endDate)

  // 「附近」沒有選單，所以用文字寫出現在的條件，例如 '1/16、音樂劇'
  const filterText = [dateText, type, festival, onlyWant ? '想看的' : '全部']
    .filter((text) => text !== '全部')
    .join('、')

  // 用 id 找出主題圖的完整資料
  const theme = themes.find((item) => item.id === themeId)

  // 日期列和日曆要算哪些戲：
  // 選了場館就只算這個場館，選了縣市就只算這個縣市（和列表的數量一樣）
  const isOnlyCounty = onlyCounty && mapCounty !== null
  let timelineDramas = mapDramas
  if (venue && !isWholeMap) {
    timelineDramas = mapDramas.filter((drama) => drama.venueId === venueId)
  } else if (countyName && !isNearby) {
    timelineDramas = mapDramas.filter((drama) => getCity(drama) === countyName)
  }

  // 剛打開地圖時要看哪裡：網址指定的場館、已經選的縣市或地區，都沒有就是全台灣
  function getFirstGoal() {
    if (urlVenue) {
      return getVenueView(urlVenue)
    }
    if (countyName) {
      return getCountyGoal(countyName)
    }
    return region === '全部' ? TAIWAN_VIEW : getRegionView(region)
  }

  // 換縣市，null 代表不選；篩選條件裡要寫成「全部」
  function setCountyName(name) {
    onChangeFilters({ city: name ?? '全部' })
  }

  // 換日期，只選一天時 start 和 end 一樣
  function changeDays(start, end) {
    onChangeFilters({ days: { start: start, end: end } })
  }

  // 選地區：回到看得到整個地區的畫面
  function selectRegion(name) {
    if (name === '全部') {
      showTaiwan()
      return
    }
    onChangeFilters({ region: name })
    setCountyName(null)
    setVenueId(null)
    setGoal(getRegionView(name))
  }

  // 到了選的地區以外的縣市，就取消地區，不然那裡會看不到演出
  function leaveRegion(city) {
    if (!isInRegion(city, region)) {
      onChangeFilters({ region: '全部' })
    }
  }

  // 在演出分頁選縣市：飛到那裡；選「全部縣市」就回到整個地區
  function changeCity(name) {
    if (name === '全部') {
      selectRegion(region)
    } else if (isTable) {
      // 資料表留在原本的分頁，只列出這個縣市的場館
      setCountyName(name)
      setVenueId(null)
      setFocusId(null)
    } else {
      selectCounty(name)
    }
  }

  // 選縣市：飛到這個縣市，並且列出裡面的場館
  function selectCounty(name) {
    leaveRegion(name)
    setCountyName(name)
    setVenueId(null)
    setGoal(getCountyGoal(name))
    openPanel()
  }

  // 選場館：飛到這個場館，並且打開場館資料
  function selectVenue(id) {
    const next = venues.find((item) => item.id === id)

    leaveRegion(next.city)
    setCountyName(next.city)
    setVenueId(id)
    setGoal(getVenueView(next))
    openPanel()
  }

  // 使用者自己縮放或移動到別的地方，只要換資料，不用再飛
  function changePlace(newCounty, newVenue) {
    // 「附近」和「資料表」要放大到場館，才會換成「演出」
    if (isWholeMap) {
      if (!newVenue) {
        return
      }
      setTab('演出')
      setFocusId(null)
    }

    // 場館一定在它自己的縣市裡
    const next = venues.find((item) => item.id === newVenue)
    const city = next ? next.city : newCounty
    if (city) {
      leaveRegion(city)
    }
    setCountyName(city)
    setVenueId(newVenue)
  }

  // 打開左邊的卡片；「附近」和「資料表」看不到縣市和街道，所以要換到「演出」
  function openPanel() {
    if (isWholeMap) {
      setTab('演出')
    }

    setFocusId(null)
    setIsPanelOpen(true)
  }

  // 回到全台灣，什麼都不選
  function showTaiwan() {
    onChangeFilters({ region: '全部' })
    setCountyName(null)
    setVenueId(null)
    // 用 ... 複製一份新的，已經在全台灣時再按一次，地圖也會回到中間
    setGoal({ ...TAIWAN_VIEW })
  }

  // 換了查附近的場館或距離，地圖也要跟著換
  function changeNearby(newNearby) {
    setNearby(newNearby)
    setGoal(getNearbyView(newNearby))
  }

  // 換分頁
  function changeTab(name) {
    // 打開「附近」：正在看場館，就從這個場館開始查
    // 只選了縣市或地區，而上次查的場館不在裡面，就從那裡的第一個場館開始
    if (name === '附近') {
      const isInPlace = (item) =>
        isInRegion(item.city, region) &&
        (!countyName || item.city === countyName)
      const first = isInPlace(nearby.venue)
        ? nearby.venue
        : venues.find(isInPlace)
      changeNearby({ ...nearby, venue: venue ?? first ?? nearby.venue })
    } else if (name === '資料表') {
      setGoal(region === '全部' ? { ...TAIWAN_VIEW } : getRegionView(region))
    } else if (isWholeMap) {
      // 從「附近」或「資料表」回來，就飛回原本看的地方
      if (venue) {
        setGoal(getVenueView(venue))
      } else if (countyName) {
        setGoal(getCountyGoal(countyName))
      } else if (region !== '全部') {
        setGoal(getRegionView(region))
      } else {
        setGoal({ ...TAIWAN_VIEW })
      }
    }

    setTab(name)
    setFocusId(null)
    setIsPanelOpen(true)
  }

  // 打開或關閉一種圖層，[id] 是用變數當作欄位的名稱
  function toggleLayer(id) {
    setLayers({ ...layers, [id]: !layers[id] })
  }

  let pageClass = 'map-page'
  if (isPanelOpen) {
    pageClass += ' with-panel'
  }
  if (isPanelOpen && isTable) {
    pageClass += ' wide-panel'
  }

  return (
    // 打開左邊的卡片時多加 with-panel，讓地圖中心避開它
    <div className={pageClass}>
      <h1 className="visually-hidden">戲劇地圖</h1>

      <TaiwanMap
        goal={goal}
        countyName={mapCounty}
        venueId={isWholeMap ? null : venueId}
        onlyCounty={isOnlyCounty}
        onlyToday={onlyToday && !isWholeMap}
        dramas={mapDramas}
        playingDramas={playingDramas}
        layers={layers}
        theme={theme}
        // 選了沒有模型的場館，就用大圓點標出它的位置
        focusId={isWholeMap || !venue || venue.model ? focusId : venueId}
        nearby={isNearby ? nearby : null}
        isWholeMap={isWholeMap}
        onChangeStreet={setIsStreet}
        onSelectCounty={selectCounty}
        onSelectVenue={selectVenue}
        onChangePlace={changePlace}
      />

      {!isPanelOpen && (
        <button
          type="button"
          className="chip panel-open"
          onClick={() => setIsPanelOpen(true)}
        >
          打開資料
        </button>
      )}

      {isPanelOpen && (
        <section className="map-panel" aria-label="地圖資料">
          <div className="tabs">
            {tabs.map((name) => (
              <button
                key={name}
                type="button"
                aria-pressed={tab === name}
                onClick={() => changeTab(name)}
              >
                {name}
              </button>
            ))}
            <button
              type="button"
              className="panel-close"
              aria-label="收起資料"
              onClick={() => setIsPanelOpen(false)}
            >
              ✕
            </button>
          </div>

          {/* key 改變時會重新開始，捲動的位置就會回到最上面 */}
          <div className="panel-content" key={tab + mapCounty + venueId}>
            {tab === '演出' && (
              <Breadcrumb
                countyName={countyName}
                venue={venue}
                onShowTaiwan={showTaiwan}
                onSelectCounty={selectCounty}
              />
            )}

            {/* 演出和資料表用同一組選單 */}
            {(tab === '演出' || isTable) && (
              <div className="panel-filters">
                <FilterSelects
                  region={region}
                  city={city}
                  type={type}
                  festival={festival}
                  onChangeRegion={selectRegion}
                  onChangeCity={changeCity}
                  onChangeType={(name) => onChangeFilters({ type: name })}
                  onChangeFestival={onChangeFestival}
                />

                {/* 只留下按過愛心的戲，和列表的「想看的」是同一個 */}
                <button
                  type="button"
                  className="chip"
                  aria-pressed={onlyWant}
                  onClick={() => onChangeFilters({ onlyWant: !onlyWant })}
                >
                  想看的
                </button>

                {/* 有列出場館時才會出現，按了之後，沒有演出的場館會隱藏 */}
                {(mapCounty || isTable) && (
                  <button
                    type="button"
                    className="chip"
                    aria-pressed={onlyToday}
                    onClick={() => setOnlyToday(!onlyToday)}
                  >
                    只看有演出的
                  </button>
                )}

                {/* 選了縣市才會出現，按了之後，其他的縣市會隱藏 */}
                {mapCounty && (
                  <button
                    type="button"
                    className="chip"
                    aria-pressed={onlyCounty}
                    onClick={() => setOnlyCounty(!onlyCounty)}
                  >
                    只看{mapCounty}
                  </button>
                )}
              </div>
            )}

            {tab === '演出' && !countyName && (
              <DayPanel
                startDate={startDate}
                endDate={endDate}
                playingDramas={playingDramas}
                region={region}
                type={type}
                onSelectVenue={selectVenue}
              />
            )}

            {tab === '演出' && countyName && !venue && (
              <CountyPanel
                countyName={countyName}
                playingDramas={playingDramas}
                type={type}
                dateText={dateText}
                onlyToday={onlyToday}
                onSelectVenue={selectVenue}
              />
            )}

            {tab === '演出' && venue && (
              <VenuePanel
                venue={venue}
                dramas={onlyToday ? playingDramas : mapDramas}
                type={type}
                playingDramas={playingDramas}
                startDate={startDate}
                dateText={dateText}
                onlyToday={onlyToday}
                toggleWant={toggleWant}
              />
            )}

            {tab === '圖層' && (
              <LayerPanel
                isStreet={isStreet}
                venue={venue}
                layers={layers}
                onToggleLayer={toggleLayer}
                theme={theme}
                onChangeTheme={setThemeId}
              />
            )}

            {tab === '附近' && (
              <NearbyPanel
                nearby={nearby}
                playingDramas={playingDramas}
                filterText={filterText}
                onChangeNearby={changeNearby}
                onFocus={setFocusId}
                onSelectVenue={selectVenue}
              />
            )}

            {tab === '資料表' && (
              <TablePanel
                playingDramas={playingDramas}
                region={region}
                city={city}
                dateText={dateText}
                onlyToday={onlyToday}
                focusId={focusId}
                onFocus={setFocusId}
                onSelectVenue={selectVenue}
              />
            )}
          </div>
        </section>
      )}

      <Timeline
        dramas={timelineDramas}
        start={days.start}
        end={days.end}
        onChangeDays={changeDays}
      />

      <p className="map-source">
        街道：
        <a href="https://openfreemap.org" target="_blank" rel="noreferrer">
          OpenFreeMap
        </a>
        、© OpenMapTiles、©{' '}
        <a
          href="https://www.openstreetmap.org/copyright"
          target="_blank"
          rel="noreferrer"
        >
          OpenStreetMap 貢獻者
        </a>
        ；道路路網、縣市界線：內政部國土測繪中心；地形：Terrain Tiles（Mapzen、AWS Open Data）；演出：售票網站、場館官網、維基百科（CC BY-SA）。看全台灣時山的高度放大 4 倍；部分房子的高度為估計，沒有房子資料的門牌以簡單的房子表示。
      </p>
    </div>
  )
}

export default VenueMap
