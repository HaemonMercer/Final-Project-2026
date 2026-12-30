// 台灣的地區，依照觀光署的分法，澎湖、金門、連江（馬祖）是離島
const regions = [
  {
    name: '北部',
    cities: ['臺北市', '新北市', '基隆市', '桃園市', '新竹市', '新竹縣'],
  },
  { name: '中部', cities: ['苗栗縣', '臺中市', '彰化縣', '南投縣', '雲林縣'] },
  {
    name: '南部',
    cities: ['嘉義市', '嘉義縣', '臺南市', '高雄市', '屏東縣'],
  },
  { name: '東部', cities: ['宜蘭縣', '花蓮縣', '臺東縣'] },
  { name: '離島', cities: ['澎湖縣', '金門縣', '連江縣'] },
]

// 這個縣市在不在選的地區裡，選「全部」就都算
export function isInRegion(city, regionName) {
  return (
    regionName === '全部' ||
    regions.find((region) => region.name === regionName).cities.includes(city)
  )
}

export default regions
