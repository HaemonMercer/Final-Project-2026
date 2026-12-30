import { Link } from 'react-router'
import venues from '../data/venues.js'
import { getToday } from '../timeline.js'
import DramaCard from '../components/DramaCard.jsx'
import ModelPicture from '../components/ModelPicture.jsx'

// 首頁上面要展示的四個場館
const heroIds = ['ntt', 'ntch', 'npmsouth', 'wwy']

// 首頁
function Home({ dramas, toggleWant }) {
  const today = getToday()

  // 還沒演完的戲，從最早開演的開始排，只拿前 6 部
  // filter 會做出新的陣列，所以 sort 不會改到原本的 dramas
  const nextDramas = dramas
    .filter((drama) => drama.endDate >= today)
    .sort((a, b) => a.startDate.localeCompare(b.startDate))
    .slice(0, 6)

  return (
    <>
      <section className="hero">
        <div className="hero-content">
          <div className="hero-text">
            <h1>台灣戲劇地圖</h1>
            <p>選日期，看看台灣各地有什麼戲劇、音樂會和演唱會。</p>
            <Link to="/dramas?view=map" className="button button-primary">
              打開地圖
            </Link>
          </div>

          <div className="hero-models">
            {venues
              .filter((venue) => heroIds.includes(venue.id))
              .map((venue) => (
                <Link
                  key={venue.id}
                  to={'/dramas?view=map&venue=' + venue.id}
                  aria-label={'在地圖上看' + venue.name}
                >
                  <ModelPicture venue={venue} />
                </Link>
              ))}
          </div>
        </div>
      </section>

      <section className="page">
        <div className="title-row">
          <h2>接下來的演出</h2>
          <Link to="/dramas">看全部演出</Link>
        </div>

        {nextDramas.length === 0 && <p>目前沒有接下來的演出。</p>}

        <div className="drama-grid">
          {nextDramas.map((drama) => (
            <DramaCard key={drama.id} drama={drama} toggleWant={toggleWant} />
          ))}
        </div>
      </section>
    </>
  )
}

export default Home
