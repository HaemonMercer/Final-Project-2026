import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { HashRouter } from 'react-router'
import './index.css'
import App from './App.jsx'

// HashRouter：網址會變成 /#/dramas 這種格式，放到 GitHub Pages 重新整理也不會找不到頁面
// useTransitions={false}：讓換頁和資料同時更新，刪除後不會閃過「找不到這部戲」
createRoot(document.getElementById('root')).render(
  <StrictMode>
    <HashRouter useTransitions={false}>
      <App />
    </HashRouter>
  </StrictMode>,
)
