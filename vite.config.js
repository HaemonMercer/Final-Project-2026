import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  // 用相對路徑，放到 GitHub Pages 的 /專案名稱/ 底下才找得到檔案
  base: './',
  build: {
    // 打包到 docs 資料夾，GitHub Pages 可以直接使用
    outDir: 'docs',
  },
  devtools: {
    // Remove this `apply` property to enable devtools for build as well
    apply: 'serve',
  },
  plugins: [react()],
})
