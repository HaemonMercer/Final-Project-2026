import { useState } from 'react'
import { useNavigate } from 'react-router'
import types from '../data/types.js'
import venues, { cities } from '../data/venues.js'
import { formatRange } from '../formatDate.js'

// 新增戲劇頁，addDrama 是從 App 傳進來的函式
function AddDrama({ addDrama }) {
  // 每個欄位用一個 State 記住使用者輸入的內容
  const [title, setTitle] = useState('')
  const [type, setType] = useState('話劇')
  const [venueId, setVenueId] = useState(venues[0].id)
  const [startDate, setStartDate] = useState('')
  const [endDate, setEndDate] = useState('')
  const [description, setDescription] = useState('')
  const [image, setImage] = useState('')

  // 記住打不開的圖片網址，才能提醒使用者
  const [brokenImage, setBrokenImage] = useState('')

  // 記住有沒有按過「新增」，按過之後才顯示錯誤提示
  const [submitted, setSubmitted] = useState(false)

  // 用程式切換頁面
  const navigate = useNavigate()

  // 目前選的場館，以及同一個縣市的所有場館
  const venue = venues.find((item) => item.id === venueId)
  const cityVenues = venues.filter((item) => item.city === venue.city)

  // 沒有填圖片網址，或是網址打不開，就用這個類型的圖片
  const typeImage = types.find((item) => item.name === type).image
  const isBroken = image.trim() !== '' && image.trim() === brokenImage
  const poster = image.trim() === '' || isBroken ? typeImage : image.trim()

  // 檢查欄位，空字串代表沒有錯誤
  // trim() 會去掉前後空白，所以只打空白鍵也算沒有填
  const titleError = title.trim() === '' ? '請輸入劇名' : ''
  const startError = startDate === '' ? '請選擇開始日期' : ''

  let endError = ''
  if (endDate === '') {
    endError = '請選擇結束日期'
  } else if (endDate < startDate) {
    // 日期格式是 2027-01-08，可以直接比較先後
    endError = '結束日期不能比開始日期早'
  }

  // 換縣市時，先選那個縣市的第一個場館
  function handleCityChange(event) {
    const first = venues.find((item) => item.city === event.target.value)
    setVenueId(first.id)
  }

  function handleSubmit(event) {
    // 表單送出時，瀏覽器原本會重新整理頁面，這行可以阻止它
    event.preventDefault()
    setSubmitted(true)

    // 只要有一個錯誤，就停在這裡，不新增
    if (titleError || startError || endError) {
      return
    }

    addDrama({
      title: title.trim(),
      type: type,
      venueId: venueId,
      startDate: startDate,
      endDate: endDate,
      description: description.trim(),
      image: poster,
    })

    // 新增完成，回到列表頁
    navigate('/dramas')
  }

  return (
    <div className="page">
      <h1>新增戲劇</h1>

      <div className="add-layout">
        <form className="form" onSubmit={handleSubmit}>
          <div className="field">
            <label htmlFor="title">劇名</label>
            <input
              id="title"
              type="text"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
            />
            {submitted && titleError && <p className="error">{titleError}</p>}
          </div>

          <div className="field" role="group" aria-labelledby="type-label">
            <span id="type-label" className="field-name">
              類型
            </span>
            <div className="filters">
              {types.map((item) => (
                <button
                  key={item.name}
                  type="button"
                  className="chip"
                  aria-pressed={type === item.name}
                  onClick={() => setType(item.name)}
                >
                  {item.name}
                </button>
              ))}
            </div>
          </div>

          <div className="field-row">
            <div className="field">
              <label htmlFor="city">縣市</label>
              <select id="city" value={venue.city} onChange={handleCityChange}>
                {cities.map((city) => (
                  <option key={city} value={city}>
                    {city}
                  </option>
                ))}
              </select>
            </div>

            <div className="field">
              <label htmlFor="venue">場館</label>
              <select
                id="venue"
                value={venueId}
                onChange={(event) => setVenueId(event.target.value)}
              >
                {cityVenues.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="field-row">
            <div className="field">
              <label htmlFor="start-date">開始日期</label>
              <input
                id="start-date"
                type="date"
                value={startDate}
                onChange={(event) => setStartDate(event.target.value)}
              />
              {submitted && startError && <p className="error">{startError}</p>}
            </div>

            <div className="field">
              <label htmlFor="end-date">結束日期</label>
              <input
                id="end-date"
                type="date"
                value={endDate}
                onChange={(event) => setEndDate(event.target.value)}
              />
              {submitted && endError && <p className="error">{endError}</p>}
            </div>
          </div>

          <div className="field">
            <label htmlFor="image">海報圖片網址（可不填）</label>
            <input
              id="image"
              type="text"
              value={image}
              onChange={(event) => setImage(event.target.value)}
            />
            {isBroken && (
              <p className="error">這個網址打不開圖片，會改用預設的圖片</p>
            )}
          </div>

          <div className="field">
            <label htmlFor="description">介紹（可不填）</label>
            <textarea
              id="description"
              rows="4"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
            />
          </div>

          <button type="submit" className="button button-primary">
            新增
          </button>
        </form>

        {/* 預覽：用的是同樣的 State，所以邊填就會邊改變 */}
        <aside className="preview">
          <p className="field-name">完成後的樣子</p>
          <div className="drama-card">
            <img
              src={poster}
              alt=""
              onError={() => setBrokenImage(image.trim())}
            />
            <h3>{title.trim() === '' ? '劇名' : title}</h3>
            <p>
              {startDate && endDate
                ? formatRange({ startDate: startDate, endDate: endDate })
                : '日期'}
            </p>
            <p className="muted">{venue.name}</p>
          </div>
        </aside>
      </div>
    </div>
  )
}

export default AddDrama
