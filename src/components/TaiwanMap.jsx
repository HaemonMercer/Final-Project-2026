import { useEffect, useRef, useState } from 'react'
import { getLevel } from '../data/themes.js'
import counties from '../data/counties.json'
import venues from '../data/venues.js'
import { createMap } from '../map/createMap.js'
import { hasWebGL } from '../map/hasWebGL.js'
import { toLatLng } from '../map3d.js'
import {
  COUNTY_WIDTH,
  findCounty,
  findFrame,
  getCountyView,
  getVenuePlace,
  VENUE_WIDTH,
} from '../places.js'
import MapButtons from './MapButtons.jsx'
import MapLabels from './MapLabels.jsx'
import MapStatus from './MapStatus.jsx'
import PosterCard from './PosterCard.jsx'

// 畫面比這個寬度大（公里），就是在看全台灣，會標出經緯線的文字
const FAR_WIDTH = 120

// 地圖現在有多遠：'street' 看得到街道、'far' 看全台灣，中間是 'middle'
// 地圖上要標哪些文字只看這三種。如果直接用寬度，縮放時寬度一直在變，
// 每變一次就要把幾百個文字重新算一遍，畫面會卡
function getRange(width) {
  if (width < VENUE_WIDTH) {
    return 'street'
  }
  return width > FAR_WIDTH ? 'far' : 'middle'
}

// 這部戲在哪個縣市演出
function getCity(drama) {
  return venues.find((venue) => venue.id === drama.venueId).city
}

// 算出每個縣市有幾部戲，例如 { 臺北市: 5, 高雄市: 2 }
function countByCity(dramas) {
  const counts = {}
  dramas.forEach((drama) => {
    const city = getCity(drama)
    counts[city] = (counts[city] ?? 0) + 1
  })
  return counts
}

// 離某個位置最近的場館，far 是最遠幾公里，附近沒有就是 undefined
function findNearVenue(list, place, far) {
  return list
    .map((venue) => {
      const point = getVenuePlace(venue)
      return {
        venue: venue,
        distance: Math.hypot(point.x - place.x, point.y - place.y),
      }
    })
    .filter((item) => item.distance < far)
    .sort((a, b) => a.distance - b.distance)[0]?.venue
}

// 全 3D 的台灣地圖，從全台灣到街道都是同一個 3D 世界
// 3D 的畫面由 map/createMap.js 負責，這裡負責把資料交給它，再顯示文字和按鈕
//
// goal：外面要求飛去哪裡 { x, y, width }，換成新的就會飛過去
// countyName、venueId：目前選的縣市和場館，沒有選就是 null
// onlyCounty：是不是只畫選的那個縣市，其他的都隱藏
// onlyToday：是不是只顯示這天有演出的場館
// dramas：全部的戲，playingDramas：這天有演出的戲
// layers：每一種圖層要不要顯示，theme：縣市的顏色代表什麼
// focusId：要特別標出來的場館
// nearby：查附近時的場館和半徑，沒有在查就是 null
// isWholeMap：是不是「附近」或「資料表」分頁（只看全台灣，不顯示模型）
// onChangeStreet：放大到看得到街道，或是縮小離開街道時要做的事
// onChangePlace：使用者自己縮放或移動到別的縣市、場館時要做的事
function TaiwanMap({
  goal,
  countyName,
  venueId,
  onlyCounty,
  onlyToday,
  dramas,
  playingDramas,
  layers,
  theme,
  focusId,
  nearby,
  isWholeMap,
  onChangeStreet,
  onSelectCounty,
  onSelectVenue,
  onChangePlace,
}) {
  // useRef 可以記住東西，但是改變時不會重新畫畫面
  // boxRef 是放地圖的 div，mapRef 是做好的 3D 地圖
  const boxRef = useRef(null)
  const mapRef = useRef(null)

  // 第一次打開時的畫面，之後不會改變
  const [firstGoal] = useState(goal)

  // 地圖現在有多遠：'street'、'middle' 或 'far'（看 getRange）
  const [range, setRange] = useState(getRange(goal.width))

  // 比例尺（MapStatus）和右上角的按鈕（MapButtons）要知道地圖現在多寬、轉到哪裡，
  // 縮放和旋轉時一秒會變 20 次。如果記在這裡的 State，每變一次這個元件就要整個重新算，
  // 所以讓它們自己用 State 記：它們出現時，把「換成新畫面」的函式放進這兩個 ref，
  // 地圖一動（下面的 onView）就呼叫，只有它們自己會重新畫
  const statusViewRef = useRef(null)
  const buttonsViewRef = useRef(null)

  // 滑鼠指著哪個位置、哪個場館
  const [pointed, setPointed] = useState({ place: null, venueId: null })

  // 指著的場館有好幾部戲時，正在看第幾部的海報，從 0 開始
  const [posterNumber, setPosterNumber] = useState(0)

  // 地形下載好了沒有：'loading'、'ready'，失敗或不能畫 3D 就是 'error'
  const [state, setState] = useState(hasWebGL ? 'loading' : 'error')

  // 畫面附近的地名、路名和車站，以及街道是不是下載失敗
  const [labels, setLabels] = useState([])
  const [hasError, setHasError] = useState(false)

  // 顯示卡的記憶體不夠時，瀏覽器會把 3D 畫面收走，這時要重新做一張地圖
  // restarts：重做了幾次，lostViewRef：畫面被收走時看到哪裡
  const [restarts, setRestarts] = useState(0)
  const lostViewRef = useRef(null)

  // 可以出現在地圖上的場館
  const mapVenues = venues.filter(
    (venue) =>
      (!onlyToday ||
        playingDramas.some((drama) => drama.venueId === venue.id)) &&
      (!onlyCounty || venue.city === countyName),
  )

  // 看全台灣時，標出有演出的縣市有幾部戲
  const hasCounts = !countyName && !nearby && layers.titles
  const counts = hasCounts ? countByCity(playingDramas) : {}

  // 畫面上要標出哪些場館
  const shownVenues = mapVenues.filter((venue) => {
    // 特別標出來的，或是查附近的那個場館
    if (venue.id === focusId || nearby) {
      return true
    }
    // 選了場館，就只標出這個場館
    if (venueId) {
      return venue.id === venueId
    }
    // 看全台灣時只顯示數量
    if (!countyName) {
      return false
    }
    // 還沒選場館：街道上看得到附近所有的場館，看縣市時只有這個縣市的
    if (range !== 'street' && venue.city !== countyName) {
      return false
    }
    // 關掉「所有場館」時，只留下今天有演出的
    return (
      layers.venues ||
      playingDramas.some((drama) => drama.venueId === venue.id)
    )
  })

  // 滑鼠指著的場館，這天有哪些戲；拖曳的時候沒有 screen，就不顯示海報
  // 選了場館之後，指著別的場館也不顯示
  const canShowPoster =
    pointed.screen && (!venueId || pointed.venueId === venueId)
  const pointedDramas = canShowPoster
    ? playingDramas.filter((drama) => drama.venueId === pointed.venueId)
    : []

  // 滑鼠指到別的東西；newView 是地圖現在的畫面，把寬度一起記下來
  function handlePoint(item, newView) {
    const newPointed = {
      ...(item ?? { place: null, venueId: null }),
      width: newView.width,
    }

    // 換了場館，就從第一部戲開始看
    if (newPointed.venueId !== pointed.venueId) {
      setPosterNumber(0)
    }
    setPointed(newPointed)
  }

  // 用滾輪換海報：step 是 1（下一部）或 -1（上一部），到最後會回到第一部
  function turnPoster(step) {
    const count = pointedDramas.length
    setPosterNumber((posterNumber + step + count) % count)
  }

  // 使用者縮放或移動之後，看看現在到了哪個縣市、哪個場館
  // newView：現在的畫面，zoomPlace：放大時滑鼠指的地方，沒有就看畫面中間
  function handleMove(newView, zoomPlace) {
    const newWidth = newView.width
    const place = zoomPlace ?? newView
    let newCounty = countyName
    let newVenue = null

    if (newWidth < VENUE_WIDTH * 1.25) {
      // 1. 看得到街道：原本的場館還在畫面裡就不換，不然就選最近的
      const venue = venues.find((item) => item.id === venueId)
      const isInView = venue && findNearVenue([venue], newView, newWidth * 0.5)

      if (isInView) {
        newVenue = venueId
      } else if (newWidth < VENUE_WIDTH) {
        // 附近沒有場館也沒關係，就只看那裡的街道
        const near = findNearVenue(mapVenues, newView, newWidth * 0.4)
        const county = findCounty(newView) ?? findFrame(newView)
        newVenue = near ? near.id : null
        newCounty = near?.city ?? county?.name ?? countyName
      }
    } else if (
      countyName &&
      newWidth > Math.max(COUNTY_WIDTH, getCountyView(countyName).width) * 1.25
    ) {
      // 2. 縮小到看得到旁邊很多縣市，就回到全台灣
      newCounty = null
    } else {
      // 3. 還沒有選縣市，或是原本的縣市已經離開畫面，就換成現在指的縣市
      const countyView = countyName && getCountyView(countyName)
      const isAway =
        countyView &&
        Math.hypot(newView.x - countyView.x, newView.y - countyView.y) >
          Math.max(newWidth, countyView.width) * 0.45

      if (!countyName || isAway) {
        // 指著海的話，就看附近有沒有場館
        const county = findCounty(place) ?? findFrame(place)
        const name =
          county?.name ?? findNearVenue(mapVenues, place, newWidth * 0.1)?.city

        // 很大的縣市（例如花蓮），不用放大很多就算進入
        if (
          name &&
          newWidth < Math.max(COUNTY_WIDTH, getCountyView(name).width)
        ) {
          newCounty = name
        }
      }
    }

    if (newCounty !== countyName || newVenue !== venueId) {
      onChangePlace(newCounty, newVenue)
    }
  }

  // 滑鼠指的東西可不可以按
  function canClick(item, newView) {
    return (
      item.venueId !== null ||
      Boolean(item.labelCounty) ||
      (newView.width > VENUE_WIDTH &&
        item.county !== null &&
        item.county !== countyName)
    )
  }

  // 按了地圖：場館的模型或文字最優先，再來才是縣市
  function handleClick(item, newView) {
    if (!canClick(item, newView)) {
      return
    }
    if (item.venueId) {
      onSelectVenue(item.venueId)
    } else {
      onSelectCounty(item.labelCounty ?? item.county)
    }
  }

  // 把 3D 的位置換成緯度和經度
  function getLatLng({ x, y }) {
    // 金門和馬祖的位置是移過來的，要減掉移動的距離才是真正的位置
    const county = findFrame({ x, y })

    return county
      ? toLatLng(x - county.moveX, y - county.moveY)
      : toLatLng(x, y)
  }

  // 3D 畫面被瀏覽器收走了：記下看到哪裡，重新做一張地圖
  // 最多重做 3 次，還是不行就請使用者重新整理
  function handleLost(lastView) {
    lostViewRef.current = lastView
    if (restarts < 3) {
      setState('loading')
      setRestarts(restarts + 1)
    } else {
      setState('error')
    }
  }

  // 第一次出現時做出 3D 地圖，離開這一頁時收掉；restarts 改變時會重新做一張
  useEffect(() => {
    if (!hasWebGL) {
      return
    }

    const map = createMap(boxRef.current)
    map.jumpTo(lostViewRef.current ?? firstGoal)
    mapRef.current = map

    return () => {
      map.remove()
      mapRef.current = null
    }
  }, [firstGoal, restarts])

  // 每次重新畫都換成最新的函式，裡面才會是最新的 State
  // 也要把新的文字放到對的位置
  useEffect(() => {
    if (!mapRef.current) {
      return
    }
    mapRef.current.setHandlers({
      onReady: (isReady) => setState(isReady ? 'ready' : 'error'),
      onView: (newView) => {
        statusViewRef.current?.(newView)
        buttonsViewRef.current?.(newView)
        setRange(getRange(newView.width))
        onChangeStreet(newView.width < VENUE_WIDTH)
      },
      onLabels: (newLabels) => setLabels(newLabels),
      onError: (isError) => setHasError(isError),
      onLost: handleLost,
      onMove: handleMove,
      onPoint: handlePoint,
      canTurn: () => pointedDramas.length > 1,
      onTurn: turnPoster,
      onClick: handleClick,
      canClick: canClick,
    })
    mapRef.current.updateLabels()
  })

  // 日期、縣市、圖層改變時，把新的資料交給 3D 地圖
  useEffect(() => {
    const cityCounts = countByCity(theme.id === 'all' ? dramas : playingDramas)
    const levels = {}
    counties.forEach((county) => {
      levels[county.name] = getLevel(theme, cityCounts[county.name] ?? 0)
    })

    const playingIds = new Set(playingDramas.map((drama) => drama.venueId))

    mapRef.current?.setData({
      levels: levels,
      layers: layers,
      countyName: countyName,
      venueId: venueId,
      onlyCounty: onlyCounty,
      nearby: nearby,
      isWholeMap: isWholeMap,
      // 選了縣市才有模型
      hasModels: countyName !== null,
      playingIds: playingIds,
      visibleIds: new Set(
        venues
          .filter(
            (venue) =>
              (!onlyToday || playingIds.has(venue.id)) &&
              (!onlyCounty || venue.city === countyName),
          )
          .map((venue) => venue.id),
      ),
    })
  }, [
    theme,
    dramas,
    playingDramas,
    layers,
    countyName,
    venueId,
    onlyCounty,
    onlyToday,
    nearby,
    isWholeMap,
    restarts,
  ])

  // goal 換成新的，就飛過去；北方轉回上面
  useEffect(() => {
    if (goal !== firstGoal) {
      mapRef.current?.flyTo({ ...goal, angle: 0 }, 1500)
    }
  }, [goal, firstGoal])

  // 指著地圖上的空地時，標出最近的場館
  const nearId =
    pointed.venueId ??
    (pointed.place && !pointed.labelCounty
      ? findNearVenue(shownVenues, pointed.place, pointed.width * 0.04)?.id
      : undefined)

  return (
    <>
      <div className="map-view" ref={boxRef}>
        {/* 地圖的範圍，只用來量位置和大小，看不到 */}
        <div className="map-box"></div>

        <MapLabels
          range={range}
          layers={layers}
          countyName={countyName}
          onlyCounty={onlyCounty}
          counts={counts}
          shownVenues={shownVenues}
          playingDramas={playingDramas}
          venueId={venueId ?? nearby?.venue.id}
          focusId={focusId}
          nearId={nearId}
          labels={labels}
          onSelectCounty={onSelectCounty}
          onSelectVenue={onSelectVenue}
        />

        <MapStatus
          place={pointed.place && getLatLng(pointed.place)}
          firstWidth={firstGoal.width}
          viewRef={statusViewRef}
        />

        {pointedDramas.length > 0 && (
          <PosterCard
            dramas={pointedDramas}
            number={posterNumber % pointedDramas.length}
            screen={pointed.screen}
          />
        )}
      </div>

      {state !== 'ready' && (
        <p className="map-message">
          {state === 'loading'
            ? '載入 3D 地形中…'
            : '3D 地圖載入失敗，請重新整理，或換一個瀏覽器試試。'}
        </p>
      )}

      {state === 'ready' && hasError && (
        <p className="map-message">街道載入失敗，請檢查網路。</p>
      )}

      <MapButtons
        viewRef={buttonsViewRef}
        onZoom={(times) => mapRef.current?.zoom(times)}
        onTurn={(goal) => mapRef.current?.turn(goal)}
      />
    </>
  )
}

export default TaiwanMap
