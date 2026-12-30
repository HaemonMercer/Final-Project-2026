import { streetLayers, taiwanLayers } from '../data/layers.js'
import themes from '../data/themes.js'

// 圖層：選縣市的顏色代表什麼，以及打開或關閉每一種圖層
// isStreet：是不是已經放大到看得到街道，venue：正在看的場館，沒有就是 undefined
function LayerPanel({
  isStreet,
  venue,
  layers,
  onToggleLayer,
  theme,
  onChangeTheme,
}) {
  const list = isStreet ? streetLayers : taiwanLayers

  return (
    <>
      {/* 街道地圖看不到縣市，所以不用選主題圖 */}
      {!isStreet && (
        <div>
          <label className="field-name" htmlFor="theme">
            主題圖
          </label>
          <select
            id="theme"
            className="panel-select"
            value={theme.id}
            onChange={(event) => onChangeTheme(event.target.value)}
          >
            {themes.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>

          {/* 圖例：每一種顏色代表幾部戲 */}
          <div className="legend">
            {theme.labels.map((label, level) => (
              <div key={label}>
                <span className={'legend-color level-' + level}></span>
                {label}
              </div>
            ))}
          </div>
        </div>
      )}

      <div>
        <p className="field-name">{isStreet ? '街道圖層' : '圖層'}</p>
        {list.map((layer) => (
          <label key={layer.id} className="layer-row">
            <input
              type="checkbox"
              checked={layers[layer.id]}
              onChange={() => onToggleLayer(layer.id)}
            />
            {layer.name}
            <span className={'symbol symbol-' + layer.symbol}>
              {layer.symbol === 'text' && '文字'}
            </span>
          </label>
        ))}
      </div>

      {isStreet && venue && (
        <div>
          <p className="field-name">場館位置</p>
          <p>
            北緯 {venue.lat.toFixed(4)}°，東經 {venue.lng.toFixed(4)}°
          </p>
        </div>
      )}
    </>
  )
}

export default LayerPanel
