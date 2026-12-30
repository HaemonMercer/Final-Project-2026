// 這個瀏覽器能不能畫 3D；很舊的瀏覽器沒有 WebGL，就是 false
export const hasWebGL = Boolean(
  document.createElement('canvas').getContext('webgl2'),
)
