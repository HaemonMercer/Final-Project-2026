import { Link, NavLink } from 'react-router'

// 導覽列：NavLink 會在「目前所在的頁面」自動加上 active 這個 class，
// 我們在 App.css 用 .active 畫出紅色底線
function Navbar() {
  return (
    <header className="navbar">
      <Link to="/" className="logo">
        台灣戲劇地圖
      </Link>

      <nav className="nav-links" aria-label="主選單">
        {/* end：網址完全等於 / 才算在首頁，不然每一頁都會被當成首頁 */}
        <NavLink to="/" end>
          首頁
        </NavLink>
        <NavLink to="/dramas">戲劇列表</NavLink>
        <NavLink to="/add">新增戲劇</NavLink>
      </nav>
    </header>
  )
}

export default Navbar
