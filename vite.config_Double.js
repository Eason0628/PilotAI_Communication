import { defineConfig } from "vite";
import vue from "@vitejs/plugin-vue";
import path from "path";
import { viteMockServe } from "vite-plugin-mock";
import { viteSingleFile } from "vite-plugin-singlefile";

export default defineConfig({
  base: "./",

  plugins: [
    vue(),

    viteMockServe({
      mockPath: "src/mock",
      logger: true,
      supportTs: false,
    }),

    // 建议放在插件列表后面
    viteSingleFile({
      // JS 已全部内嵌，不再保留 Vite 的模块加载器
      removeViteModuleLoader: true,
    }),
  ],

  resolve: {
    alias: {
      "@": path.resolve(__dirname, "src"),
    },
  },

  server: {
    port: 3000,
    host: "0.0.0.0",

    proxy: {
      "/api": {
        target: "http://127.0.0.1:9090",
        changeOrigin: true,
        rewrite: (requestPath) => requestPath.replace(/^\/api/, ""),

        onProxyReq: (proxyReq, req) => {
          console.log("原始请求:", req.url);
          console.log("代理路径:", proxyReq.path);
        },
      },
    },
  },

  build: {
    outDir: path.resolve(__dirname, "dist"),

    // 你的最终运行环境是 Qt WebEngine Chromium 87
    target: "chrome87",
    cssTarget: "chrome87",

    minify: "terser",
    sourcemap: false,

    terserOptions: {
      compress: {
        drop_console: true,
        drop_debugger: true,
      },
    },
  },
});