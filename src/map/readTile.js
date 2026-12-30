// 讀街道圖磚（.pbf 檔案）
// 圖磚是一格一格的地圖資料，格式叫做 Mapbox Vector Tile，內容是壓縮過的數字
// 規格：https://github.com/mapbox/vector-tile-spec

// 從一串 byte 裡面，一個一個把數字讀出來
class Reader {
  constructor(bytes, start = 0, end = bytes.length) {
    this.bytes = bytes
    this.now = start
    this.end = end
  }

  // 還有沒有東西可以讀
  hasMore() {
    return this.now < this.end
  }

  // 讀一個整數：每個 byte 只用 7 個 bit 存數字，最前面的 bit 是 1 就代表後面還有
  readNumber() {
    let result = 0
    let times = 1
    let byte
    do {
      byte = this.bytes[this.now]
      this.now += 1
      result += (byte & 127) * times
      times *= 128
    } while (byte > 127)
    return result
  }

  // 讀一段資料，回傳只讀那一段的 Reader
  readPart() {
    const length = this.readNumber()
    const part = new Reader(this.bytes, this.now, this.now + length)
    this.now += length
    return part
  }

  // 讀一段文字
  readText() {
    const part = this.readPart()
    return new TextDecoder().decode(this.bytes.subarray(part.now, part.end))
  }

  // 讀一個欄位的開頭：id 是第幾個欄位，type 是哪一種資料
  readField() {
    const number = this.readNumber()
    return { id: number >> 3, type: number & 7 }
  }

  // 不需要的欄位就跳過
  skip(type) {
    if (type === 0) {
      this.readNumber()
    } else if (type === 1) {
      this.now += 8
    } else if (type === 2) {
      this.readPart()
    } else {
      this.now += 4
    }
  }
}

// 0、1、2、3、4... 代表 0、-1、1、-2、2...，這樣負數也可以存得很短
function toSigned(number) {
  return number % 2 === 0 ? number / 2 : -(number + 1) / 2
}

// 屬性的值，可能是文字、數字或 true/false
function readValue(reader) {
  let value = null
  while (reader.hasMore()) {
    const { id, type } = reader.readField()
    const view = new DataView(reader.bytes.buffer, reader.bytes.byteOffset)
    if (id === 1) {
      value = reader.readText()
    } else if (id === 2) {
      value = view.getFloat32(reader.now, true)
      reader.now += 4
    } else if (id === 3) {
      value = view.getFloat64(reader.now, true)
      reader.now += 8
    } else if (id === 6) {
      value = toSigned(reader.readNumber())
    } else if (type === 0) {
      value = reader.readNumber()
    } else {
      reader.skip(type)
    }
  }
  return value
}

// 一個東西的形狀：很多條線，每條線是 [x, y, x, y, ...]
// 資料像是畫圖的步驟：1 是把筆移到新的地方，2 是畫線，7 是連回起點
function readLines(reader) {
  const lines = []
  let x = 0
  let y = 0

  while (reader.hasMore()) {
    const step = reader.readNumber()
    const action = step & 7
    const count = step >> 3
    if (action === 7) {
      continue
    }
    for (let i = 0; i < count; i++) {
      x += toSigned(reader.readNumber())
      y += toSigned(reader.readNumber())
      if (action === 1) {
        lines.push([])
      }
      lines.at(-1).push(x, y)
    }
  }
  return lines
}

// 一個圖層，例如道路、房子
function readLayer(reader, names) {
  let name = ''
  let size = 4096
  const parts = []
  const keys = []
  const values = []

  while (reader.hasMore()) {
    const { id, type } = reader.readField()
    if (id === 1) {
      name = reader.readText()
    } else if (id === 2) {
      parts.push(reader.readPart())
    } else if (id === 3) {
      keys.push(reader.readText())
    } else if (id === 4) {
      values.push(reader.readPart())
    } else if (id === 5) {
      size = reader.readNumber()
    } else {
      reader.skip(type)
    }
  }

  if (!names.includes(name)) {
    return null
  }
  const allValues = values.map(readValue)

  const items = parts.map((part) => {
    // 屬性是兩個一組的編號：第幾個 key、第幾個 value
    const item = { lines: [] }
    while (part.hasMore()) {
      const { id, type } = part.readField()
      if (id === 2) {
        const numbers = part.readPart()
        while (numbers.hasMore()) {
          const key = keys[numbers.readNumber()]
          item[key] = allValues[numbers.readNumber()]
        }
      } else if (id === 4) {
        item.lines = readLines(part.readPart())
      } else {
        part.skip(type)
      }
    }
    return item
  })

  // 圖磚的寬度通常是 4096，統一換成 0 到 1
  items.forEach((item) => {
    item.lines = item.lines.map((line) => line.map((number) => number / size))
  })

  return { name, items }
}

// 讀整個圖磚，回傳 { transportation: [...], building: [...], ... }
// 每個東西是 { lines, 其他屬性 }，lines 裡的位置是 0 到 1（左上角是 0, 0）
// names：需要哪些圖層，其他的跳過，比較快
export function readTile(buffer, names) {
  const reader = new Reader(new Uint8Array(buffer))
  const layers = {}

  while (reader.hasMore()) {
    const { id, type } = reader.readField()
    if (id === 3) {
      const layer = readLayer(reader.readPart(), names)
      if (layer) {
        layers[layer.name] = layer.items
      }
    } else {
      reader.skip(type)
    }
  }
  return layers
}
