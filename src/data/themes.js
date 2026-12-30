// 主題圖：縣市依照演出的數量變成不同顏色
// steps：數量到多少，顏色就深一級；labels：圖例的文字
const themes = [
  {
    id: 'today',
    name: '選的日期的演出數',
    steps: [1, 5, 20],
    labels: ['0 個', '1–4 個', '5–19 個', '20 個以上'],
  },
  {
    id: 'all',
    name: '全部的演出數',
    steps: [1, 50, 200],
    labels: ['0 個', '1–49 個', '50–199 個', '200 個以上'],
  },
  {
    id: 'none',
    name: '不上色',
    steps: [],
    labels: [],
  },
]

// 算出這個數量是第幾級，例如 steps 是 [1, 5, 20] 時，6 個就是第 2 級
export function getLevel(theme, count) {
  return theme.steps.filter((step) => count >= step).length
}

export default themes
