# 台灣戲劇地圖

選一天或一段時間，看看台灣各地的場館在演什麼。這是用 React 做的期末專題，同一批演出可以用列表、3D 地圖和日曆三種方式看。

![在 3D 地圖上看國家戲劇院](screenshots/map.jpg)

## 可以做什麼

- **三種看法**：列表、地圖、日曆共用同一組篩選條件，換一種方式看，條件還在。
- **篩選**：地區、縣市、類型、節日、一段日期，還有「想看的」，可以一起用。
- **全 3D 地圖**：用滾輪從全台灣一直放大到街道，看得到地形、房子、道路，以及場館、景點和車站的 3D 模型。
- **場館資料**：按一個場館，會列出在那裡的演出，也可以 360 度轉動它的模型。
- **附近和資料表**：找出幾公里內的其他場館，或用表格看全部的場館。
- **自己的清單**：可以新增、刪除演出，或按愛心加入想看。資料存在瀏覽器的 `localStorage`，重新整理後還在。

目前有 3,395 個演出（2026 年 7 月到 2027 年 6 月）和 302 個場館，遍布 22 個縣市。

## 在自己的電腦執行

需要先安裝 [Node.js](https://nodejs.org/)（22.12 以上）。

```bash
npm install
npm run dev
```

再用瀏覽器打開終端機顯示的網址，通常是 `http://localhost:5173`。地圖的街道和部分海報要有網路才會顯示。

修改程式後，用 `npm run build` 重新打包，結果會放在 `docs` 資料夾。

## 使用的技術

- [React](https://react.dev/)：畫面和資料
- [React Router](https://reactrouter.com/)：換頁
- [three.js](https://threejs.org/)：3D 地圖和模型
- [Vite](https://vite.dev/)：開發和打包

## 資料夾

| 位置 | 內容 |
| --- | --- |
| `src/pages` | 首頁、戲劇列表、詳細頁、新增戲劇 |
| `src/components` | 各頁面用到的元件 |
| `src/map` | 3D 地圖的程式 |
| `src/data` | 演出、場館、景點等資料 |
| `src/filters.js` | 篩選演出的條件 |
| `public` | 圖片、3D 模型、地形高度 |
| `data` | 整理好的原始演出資料（CSV、JSON） |
| `docs` | 打包好的網站 |

每一項功能的詳細說明和完整的資料來源，都寫在 [report.md](report.md)。

## 資料來源和注意事項

- 演出資料整理自售票網站、各場館和文化局官網，部分大型演唱會的日期來自維基百科（CC BY-SA）。實際場次以官網為準。
- 海報的著作權屬於各主辦單位，網站直接讀取原網站的圖片。
- 街道、房子和地名：[OpenFreeMap](https://openfreemap.org)、© OpenMapTiles、© [OpenStreetMap 貢獻者](https://www.openstreetmap.org/copyright)（ODbL）。
- 道路路網和縣市界線：內政部國土測繪中心。地形高度：Terrain Tiles（Mapzen、AWS Open Data）。
- 3D 模型是用 AI 協助製作的簡化版，有些高度和細節是推測的，不是測量的結果。
