// 擋住「滑鼠手勢」造成的上一頁
//
// 有些瀏覽器（Vivaldi、Edge、Opera）有滑鼠手勢：按住右鍵往左拖，放開時瀏覽器會自己按「上一頁」。
// 地圖剛好用右鍵拖曳來旋轉，所以一旋轉就被帶回上一頁，地圖整個不見。
// 網頁沒辦法關掉瀏覽器的手勢，只能這樣做：
//   1. 按下右鍵時，先在瀏覽紀錄多放一筆「和現在一模一樣」的紀錄（下面叫它「墊的紀錄」）
//   2. 手勢按了上一頁，退回的是原本那一筆，網址沒變，所以還是這張地圖
//   3. 如果是使用者自己按上一頁（不是剛用完右鍵），就幫他再退一次，才會真的回到上一頁

// 放開右鍵之後多久以內的「上一頁」算是手勢造成的（毫秒）
const GESTURE_TIME = 1500

// 現在這一筆瀏覽紀錄是不是墊的紀錄
function isGuard() {
  return Boolean(history.state && history.state.mapGuard)
}

export function makeBackGuard(canvas) {
  // 右鍵是不是正按著，還有上次用右鍵的時間
  let isRightDown = false
  let rightTime = -GESTURE_TIME

  // 上一次檢查時，是不是在墊的紀錄上，還有那時候的網址
  let wasGuard = isGuard()
  let guardUrl = location.href

  function handlePointerDown(event) {
    // button 2 是滑鼠右鍵
    if (event.button !== 2) {
      return
    }
    isRightDown = true
    rightTime = performance.now()

    // 還沒墊過才墊。state 照抄現在的，react-router 才認得這一筆
    if (!isGuard()) {
      history.pushState({ ...history.state, mapGuard: true }, '')
    }
    wasGuard = true
    guardUrl = location.href
  }

  function handlePointerMove(event) {
    if (!isRightDown) {
      return
    }
    // buttons 的 2 代表右鍵還按著；沒按著就是已經放開了
    isRightDown = (event.buttons & 2) !== 0
    rightTime = performance.now()
  }

  function handlePointerUp(event) {
    if (event.button === 2) {
      isRightDown = false
      rightTime = performance.now()
    }
  }

  // 瀏覽器按了上一頁或下一頁
  function handlePop() {
    const isLeavingGuard = wasGuard && !isGuard()
    const isSameUrl = location.href === guardUrl
    wasGuard = isGuard()

    // 只處理「從墊的紀錄退回原本那一筆」，其他的上一頁、下一頁都不管
    if (!isLeavingGuard || !isSameUrl) {
      return
    }

    // 正按著右鍵，或是剛放開，就是手勢造成的：留在這一頁就好
    const isGesture =
      isRightDown || performance.now() - rightTime < GESTURE_TIME
    if (!isGesture) {
      // 使用者自己按的：剛才那一下只退掉墊的紀錄，再退一次才是真的上一頁
      history.back()
    }
  }

  canvas.addEventListener('pointerdown', handlePointerDown)
  canvas.addEventListener('pointermove', handlePointerMove)
  canvas.addEventListener('pointerup', handlePointerUp)
  canvas.addEventListener('pointercancel', handlePointerUp)
  window.addEventListener('popstate', handlePop)

  return {
    // 離開地圖頁時，把事件都拿掉
    remove() {
      canvas.removeEventListener('pointerdown', handlePointerDown)
      canvas.removeEventListener('pointermove', handlePointerMove)
      canvas.removeEventListener('pointerup', handlePointerUp)
      canvas.removeEventListener('pointercancel', handlePointerUp)
      window.removeEventListener('popstate', handlePop)
    },
  }
}
