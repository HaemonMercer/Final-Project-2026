import festivals from '../data/festivals.js'
import regions from '../data/regions.js'
import types from '../data/types.js'

// 有選的時候外框變深，才看得出來正在篩選
function getClass(value) {
  return value === '全部' ? 'filter-select' : 'filter-select is-active'
}

// 地區、縣市、類型和節日的選單，戲劇列表和地圖都用這一個
// region、city、type、festival：現在選的，沒有選是「全部」
function FilterSelects({
  region,
  city,
  type,
  festival,
  onChangeRegion,
  onChangeCity,
  onChangeType,
  onChangeFestival,
}) {
  // 選的地區的完整資料，選「全部」時會是 undefined
  // 在地圖上直接按縣市時沒有選地區，就找出這個縣市在哪個地區，才列得出縣市選單
  const regionData =
    regions.find((item) => item.name === region) ??
    regions.find((item) => item.cities.includes(city))

  return (
    <>
      <select
        className={getClass(region)}
        aria-label="地區"
        value={region}
        onChange={(event) => onChangeRegion(event.target.value)}
      >
        <option value="全部">全部地區</option>
        {regions.map((item) => (
          <option key={item.name} value={item.name}>
            {item.name}
          </option>
        ))}
      </select>

      {/* 選了地區或縣市才會出現，只列出那個地區的縣市 */}
      {regionData && (
        <select
          className={getClass(city)}
          aria-label="縣市"
          value={city}
          onChange={(event) => onChangeCity(event.target.value)}
        >
          <option value="全部">全部縣市</option>
          {regionData.cities.map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </select>
      )}

      <select
        className={getClass(type)}
        aria-label="類型"
        value={type}
        onChange={(event) => onChangeType(event.target.value)}
      >
        <option value="全部">全部類型</option>
        {types.map((item) => (
          <option key={item.name} value={item.name}>
            {item.name}
          </option>
        ))}
      </select>

      {/* 節日：藝術節、藝穗節、小戲節等，選了就只留下那個節日的節目 */}
      <select
        className={getClass(festival)}
        aria-label="節日"
        value={festival}
        onChange={(event) => onChangeFestival(event.target.value)}
      >
        <option value="全部">全部節日</option>
        {festivals.map((name) => (
          <option key={name} value={name}>
            {name}
          </option>
        ))}
      </select>
    </>
  )
}

export default FilterSelects
