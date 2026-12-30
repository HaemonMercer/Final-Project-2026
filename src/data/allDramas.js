import dramas from './dramas.js'
import performances from './performances.js'

// 網站預設的全部演出：戲劇，加上音樂會、演唱會和舞蹈
const allDramas = [...dramas, ...performances]

export default allDramas
