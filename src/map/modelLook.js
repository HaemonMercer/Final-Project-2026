import * as THREE from 'three'
import { FAR_COLOR } from './sky.js'

// 讓場館、景點、車站的模型近看更細緻，不需要任何圖片
//
// 模型檔案裡每個頂點的顏色有 4 個數字，第 4 個是「花紋編號」
// （由 old-map/model-tool/export.py 寫進去）。這裡在顯示卡裡照編號畫出：
//   0–223：格子（磚、磁磚、石板、木板），編號裡藏著格子的寬、高、要不要交錯、縫是亮或暗
//   224：玻璃、230：屋瓦、231：草地、232：樹葉、233：水、240：水泥或油漆的牆、255：什麼都不畫
// 另外，牆腳會暗一點，玻璃和金屬會映出天空的顏色
// 離得遠的時候花紋會先變粗再慢慢消失，才不會閃爍
//
// 場館的模型還會多做一件事：地板（廣場、草地）遇到馬路就不畫，
// 馬路在哪裡是 roadMask.js 畫的一張黑白小圖（LOOK_CUT）

const SKY_HIGH = new THREE.Color('#7fb0cf')
const SKY_LOW = new THREE.Color(FAR_COLOR)
const SKY_GROUND = new THREE.Color('#8f8a7c')

// 模型的地板最高到幾公尺（石板是 0.08、草地是 0.12）
const FLOOR_HEIGHT = '0.3'

// 加在「頂點」程式最前面：把每個點在模型裡的位置（公尺）傳給下一步
const VERTEX_TOP = `
uniform mat4 lookFrame;
varying vec3 vLookPos;
`

const VERTEX_MAIN = `
vLookPos = (lookFrame * vec4(position, 1.0)).xyz;
`

// 加在「像素」程式最前面：亂數和幾種花紋
const FRAGMENT_TOP = `
uniform float lookShiny;
uniform vec3 lookSkyHigh;
uniform vec3 lookSkyLow;
uniform vec3 lookSkyGround;
varying vec3 vLookPos;

#ifdef LOOK_CUT
uniform sampler2D lookCutMap;
uniform float lookCutSize;
#endif

const float lookWidths[8] = float[8](0.3, 0.5, 0.8, 1.2, 1.8, 2.5, 4.0, 50.0);
const float lookHeights[7] = float[7](0.3, 0.45, 0.8, 1.2, 2.0, 3.0, 50.0);

// 同一個位置永遠得到同一個 0 到 1 的亂數
float lookHash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}

// 平滑的亂數，像雲一樣慢慢變化
float lookNoise(vec2 p) {
  vec2 corner = floor(p);
  vec2 part = fract(p);
  part = part * part * (3.0 - 2.0 * part);
  return mix(
    mix(lookHash(corner), lookHash(corner + vec2(1.0, 0.0)), part.x),
    mix(lookHash(corner + vec2(0.0, 1.0)), lookHash(corner + vec2(1.0, 1.0)), part.x),
    part.y);
}

// 格子：回傳 (這裡是不是縫, 這一格比較亮還是比較暗)
// size 是一格的寬和高（公尺），px 是畫面上 1px 等於幾公尺
vec2 lookCells(vec2 uv, vec2 size, bool stagger, float px) {
  vec2 cell = uv / size;
  if (stagger) {
    cell.x += 0.5 * mod(floor(cell.y), 2.0);
  }
  vec2 part = fract(cell);
  vec2 edge = min(part, 1.0 - part) * size;
  float small = min(size.x, size.y);
  float gap = small * (small > 0.5 ? 0.05 : 0.1);
  // 縫至少畫 1px 寬，太細的縫改成比較淡
  float strength = mix(0.35, 1.0, clamp(gap / px, 0.0, 1.0));
  gap = max(gap, px);
  // 寬或高是 50 代表那個方向沒有縫
  float away = min(size.x > 40.0 ? 1000.0 : edge.x, size.y > 40.0 ? 1000.0 : edge.y);
  float line = clamp((gap * 0.5 + px * 0.5 - away) / px, 0.0, 1.0) * strength;
  return vec2(line, lookHash(floor(cell)) - 0.5);
}

// 屋瓦：一排壓著一排，回傳 (上面那排的影子, 這一片的深淺)
vec2 lookTiles(vec2 uv, float row, float px) {
  vec2 cell = uv / vec2(row * 0.6, row);
  float part = fract(cell.y);
  // 每一排最下面（part 接近 0）被上面那排蓋住，所以比較暗
  float soft = clamp(px / row, 0.02, 0.5);
  float shadow = 1.0 - smoothstep(0.0, 0.35 + soft, part);
  return vec2(shadow, lookHash(floor(cell)) - 0.5);
}
`

// 加在算完「這個面朝哪裡」之後：改顏色
const FRAGMENT_MAIN = `
#ifdef LOOK_CUT
  // 貼在地上的東西（離地 ${FLOOR_HEIGHT} 公尺以內）遇到馬路就不畫
  if (vLookPos.y < ${FLOOR_HEIGHT}) {
    vec2 cutUv = vLookPos.xz / lookCutSize + 0.5;
    bool isInside = all(lessThan(abs(cutUv - 0.5), vec2(0.5)));
    if (isInside && texture2D(lookCutMap, cutUv).r > 0.5) {
      discard;
    }
  }
#endif
{
  #ifdef USE_COLOR_ALPHA
    int lookId = int(vColor.a * 255.0 + 0.5);
  #else
    int lookId = 255;
  #endif

  // 這個面朝哪個方向（在模型裡），從旁邊兩個像素的位置算出來
  vec3 lookDx = dFdx(vLookPos);
  vec3 lookDy = dFdy(vLookPos);
  vec3 lookCross = cross(lookDx, lookDy);
  vec3 lookFace = lookCross / max(length(lookCross), 1e-12);
  float lookUp = abs(lookFace.y);
  float lookPx = max(max(length(lookDx), length(lookDy)), 1e-4);

  // 牆面：橫的是沿著牆、直的是高度；屋頂和地面：用東西和南北
  vec2 lookAlong = vec2(-lookFace.z, lookFace.x);
  lookAlong /= max(length(lookAlong), 1e-5);
  vec2 lookUv = lookUp > 0.8
    ? vLookPos.xz
    : vec2(dot(vLookPos.xz, lookAlong), vLookPos.y);

  vec3 lookColor = diffuseColor.rgb;
  float lookWall = 1.0 - smoothstep(0.5, 0.8, lookUp);

  if (lookId < 224) {
    // 格子：太遠看不清楚時，一格變成兩倍大（level 多 1），最多放大 4 倍，再遠就消失
    int lookSize = lookId / 4;
    vec2 size = vec2(lookWidths[lookSize / 7], lookHeights[lookSize - (lookSize / 7) * 7]);
    bool stagger = (lookId / 2) % 2 == 1;
    bool light = lookId % 2 == 1;
    float small = min(size.x, size.y);
    float level = clamp(log2(max(5.0 * lookPx / small, 1.0)), 0.0, 2.6);
    float low = floor(level);
    vec2 near = lookCells(lookUv, size * exp2(low), stagger, lookPx);
    vec2 far = lookCells(lookUv, size * exp2(low + 1.0), stagger, lookPx);
    vec2 cells = mix(near, far, smoothstep(0.5, 1.0, level - low));
    float fade = (1.0 - smoothstep(2.0, 2.6, level)) / (1.0 + 0.9 * level);
    lookColor *= 1.0 + cells.y * (small < 0.6 ? 0.2 : 0.1) * fade;
    lookColor = mix(
      lookColor,
      light ? lookColor * 1.2 + 0.025 : lookColor * 0.66,
      cells.x * fade);
  } else if (lookId == 230) {
    // 屋瓦：排的方向是沿著斜面往上，所以用高度除以斜度
    float steep = sqrt(max(1.0 - lookFace.y * lookFace.y, 0.05));
    vec2 uv = vec2(dot(vLookPos.xz, lookAlong), vLookPos.y / steep);
    float level = clamp(log2(max(5.0 * lookPx / 0.45, 1.0)), 0.0, 2.6);
    float low = floor(level);
    vec2 near = lookTiles(uv, 0.45 * exp2(low), lookPx);
    vec2 far = lookTiles(uv, 0.45 * exp2(low + 1.0), lookPx);
    vec2 tiles = mix(near, far, smoothstep(0.5, 1.0, level - low));
    float fade = (1.0 - smoothstep(2.0, 2.6, level)) / (1.0 + 0.5 * level);
    lookColor *= 1.0 + (tiles.y * 0.16 - tiles.x * 0.24 + 0.05) * fade;
  } else if (lookId == 231) {
    // 草地：深深淺淺
    float fade = 1.0 - smoothstep(1.0, 4.0, lookPx);
    float blotch = lookNoise(lookUv * 0.35) * 0.6 + lookNoise(lookUv * 1.7) * 0.4;
    lookColor *= 1.0 + (blotch - 0.5) * 0.22 * fade;
  } else if (lookId == 232) {
    // 樹葉：大塊的深淺，加上一小撮一小撮的葉子
    vec2 uv = vLookPos.xz + vLookPos.y * vec2(0.7, 0.3);
    float blotch = lookNoise(uv * 0.6) - 0.5;
    float leaves = lookNoise(uv * 3.1) - 0.5;
    float fine = 1.0 - smoothstep(0.1, 0.4, lookPx);
    float fade = 1.0 - smoothstep(1.0, 4.0, lookPx);
    lookColor *= 1.0 + (blotch * 0.3 + leaves * 0.3 * fine) * fade;
  }

  if (lookId < 224 || lookId == 240) {
    // 牆面不會完全一樣的顏色：大塊的深淺，加上雨水往下流的痕跡
    float fade = 1.0 - smoothstep(1.5, 5.0, lookPx);
    float blotch = lookNoise(lookUv * 0.45) - 0.5;
    float streak = lookNoise(lookUv * vec2(1.4, 0.09)) - 0.5;
    lookColor *= 1.0 + (blotch * 0.09 + streak * 0.11 * lookWall) * fade;
  }

  // 牆腳比較暗，建築才像是站在地上；樹葉和地面不用
  if (lookId != 232) {
    lookColor *= mix(1.0, 0.78 + 0.22 * smoothstep(0.0, 3.5, vLookPos.y), lookWall);
  }

  // 玻璃和金屬映出天空
  if (lookShiny > 0.5) {
    vec3 viewDirection = normalize(vViewPosition);
    vec3 bounce = normalize((vec4(reflect(-viewDirection, normal), 0.0) * viewMatrix).xyz);
    vec3 skyColor = mix(lookSkyLow, lookSkyHigh, pow(clamp(bounce.y, 0.0, 1.0), 0.6));
    // 從空中往下看，牆上的玻璃其實會映出地面；這裡多給它一點天空，看起來才像玻璃
    vec3 mirror = mix(lookSkyGround, skyColor, smoothstep(-0.95, 0.25, bounce.y));
    float cloud = lookNoise(vec2(atan(bounce.z, bounce.x) * 2.5, bounce.y * 4.0));
    float pane = lookNoise(lookUv * vec2(0.45, 0.3));
    float edge = pow(1.0 - abs(dot(viewDirection, normal)), 2.0);
    float amount = mix(0.08, 0.35, edge);
    if (lookId == 224) {
      // 玻璃：每一塊反光的程度不太一樣
      amount = mix(0.25, 0.75, edge) * (0.3 + 0.3 * cloud + 0.65 * pane);
    } else if (lookId == 233) {
      // 水：小小的波紋
      float ripple = lookNoise(vLookPos.xz * vec2(0.5, 1.6)) * (1.0 - smoothstep(0.5, 2.0, lookPx));
      amount = mix(0.3, 0.8, edge) * (0.7 + 0.5 * ripple);
    }
    lookColor *= 1.0 - amount * 0.75;
    totalEmissiveRadiance += mirror * amount;
  }

  diffuseColor.rgb = lookColor;
}
`

// 把上面的程式加進一個材質；frame 是這個零件在模型裡的位置和大小
// （模型檔案壓縮過，零件裡的數字要經過 frame 才會變回公尺）
// cut 只有場館的模型會給：{ texture, size }，地板遇到馬路就不畫
export function addModelLook(material, frame, cut) {
  // 之後要複製這個材質時（cutModelFloor）還用得到
  material.lookFrame = frame

  const uniforms = {
    lookFrame: { value: frame },
    lookShiny: { value: material.roughness < 0.5 ? 1 : 0 },
    lookSkyHigh: { value: SKY_HIGH },
    lookSkyLow: { value: SKY_LOW },
    lookSkyGround: { value: SKY_GROUND },
  }
  if (cut) {
    uniforms.lookCutMap = { value: cut.texture }
    uniforms.lookCutSize = { value: cut.size }
  }

  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms)

    shader.vertexShader =
      VERTEX_TOP +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>' + VERTEX_MAIN,
      )

    shader.fragmentShader =
      (cut ? '#define LOOK_CUT\n' : '') +
      FRAGMENT_TOP +
      shader.fragmentShader.replace(
        '#include <normal_fragment_maps>',
        '#include <normal_fragment_maps>' + FRAGMENT_MAIN,
      )
  }

  // 所有模型共用同一份顯示卡程式，不用每個材質都重新編譯
  // （要挖掉馬路的是另一份）
  material.customProgramCacheKey = () => (cut ? 'model-look-cut' : 'model-look')
}

// 讓一個模型的地板遇到馬路就不畫；cut 是 roadMask.js 做的 { texture, size }
// 同一個檔案的模型共用材質（場館資料卡裡的模型也是），所以要複製一份再改
export function cutModelFloor(model, cut) {
  model.traverse((part) => {
    if (part.material?.lookFrame) {
      const frame = part.material.lookFrame
      part.material = part.material.clone()
      // 記下這是複製出來的，模型不用的時候可以直接刪（看 loadModel.js）
      part.material.isCopy = true
      addModelLook(part.material, frame, cut)
    }
  })
}
