import fs from 'node:fs';
import path from 'node:path';
import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';

/* 本机系统 Temp 目录对 esbuild 的临时目录「创建后删除」会报 Access denied
 * （Defender 受控文件夹访问类策略），统一固定到项目内 .tmp，构建/开发都稳定。 */
const localTmp = path.resolve(process.cwd(), '.tmp');
fs.mkdirSync(localTmp, { recursive: true });
process.env.TMP = localTmp;
process.env.TEMP = localTmp;

// Tauri 官方约定：固定端口 1420 + strictPort，tauri.conf.json 的 devUrl 与之对应
export default defineConfig({
  plugins: [vue()],
  base: './',
  clearScreen: false,
  server: {
    port: 1420,
    strictPort: true,
    host: '127.0.0.1',
    watch: { ignored: ['**/src-tauri/**'] }
  },
  build: {
    target: 'es2021',
    outDir: 'dist',
    emptyOutDir: true,
    // sprites.js 内嵌 base64 贴图，产物体积大属预期，不做额外拆分
    chunkSizeWarningLimit: 4096
  },
  // Vitest：只跑纯函数单测（协议解析 / 告警等级）
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts']
  }
});
