// 一個場館的模型圖片，用在首頁、詳細頁和清單
// 圖片是用地圖上同一個 3D 模型拍的照片；地圖和場館資料用的是真正的 3D 模型，看 map 資料夾
// isSmall：圖片顯示得很小時傳 true，會用小張的圖片，下載比較快
function ModelPicture({ venue, isSmall }) {
  return (
    <span className="model-frame">
      <img
        src={isSmall ? venue.modelSmall : venue.model}
        alt=""
        // 清單很長時，捲動到了才下載圖片
        loading="lazy"
        draggable={false}
      />
    </span>
  )
}

export default ModelPicture
