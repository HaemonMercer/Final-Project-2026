import { getFestival } from './data/festivals.js'
import { isInRegion } from './data/regions.js'
import venues from './data/venues.js'

// 沒有選日期；選了以後 start 和 end 是第幾天，0 是 2027/1/1
export const NO_DAYS = { start: null, end: null }

// 什麼條件都沒有選
export const NO_FILTERS = {
  region: '全部', // 地區
  city: '全部', // 縣市
  type: '全部', // 類型
  festival: '全部', // 節日
  onlyWant: false, // 只看想看的
  days: NO_DAYS, // 日期
}

// 這部戲符不符合條件，列表、地圖、日曆都用這一個，結果才會一樣
// 日期不在這裡檢查，因為日曆和日期列要算出每一天有幾部
export function isMatch(drama, filters) {
  const venue = venues.find((item) => item.id === drama.venueId)

  return (
    isInRegion(venue.city, filters.region) &&
    (filters.city === '全部' || venue.city === filters.city) &&
    (filters.type === '全部' || drama.type === filters.type) &&
    (filters.festival === '全部' || getFestival(drama) === filters.festival) &&
    (!filters.onlyWant || drama.wantToSee)
  )
}
