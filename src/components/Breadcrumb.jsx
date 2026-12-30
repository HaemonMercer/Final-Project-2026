// 目前在哪裡，例如「全台灣 / 高雄市」，按了可以回到上一層
function Breadcrumb({ countyName, venue, onShowTaiwan, onSelectCounty }) {
  // 還在全台灣的時候，沒有上一層，不用顯示
  if (!countyName) {
    return null
  }

  return (
    <nav className="breadcrumb" aria-label="目前位置">
      <button type="button" className="text-button" onClick={onShowTaiwan}>
        全台灣
      </button>
      {venue && (
        <>
          <span aria-hidden="true">/</span>
          <button
            type="button"
            className="text-button"
            onClick={() => onSelectCounty(countyName)}
          >
            {countyName}
          </button>
        </>
      )}
    </nav>
  )
}

export default Breadcrumb
