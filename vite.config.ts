import path from "path";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";
import { defineConfig } from "vitest/config";

export default defineConfig(({ command }) => {
  const base = command === "build" ? "/overload-coach/" : "/";

  return {
    base,
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        registerType: "prompt",
        includeAssets: [
          "favicon.svg",
          "icons/icon-192.png",
          "icons/icon-512.png",
          "icons/maskable-512.png",
          "icons/apple-touch-icon.png",
        ],
        manifest: {
          name: "Overload Coach",
          short_name: "Overload",
          description:
            "Personal, offline-first progressive overload workout tracker. All data stays local in your browser.",
          start_url: "/overload-coach/",
          scope: "/overload-coach/",
          display: "standalone",
          orientation: "portrait-primary",
          theme_color: "#0f172a",
          background_color: "#0f172a",
          icons: [
            {
              src: "icons/icon-192.png",
              sizes: "192x192",
              type: "image/png",
            },
            {
              src: "icons/icon-512.png",
              sizes: "512x512",
              type: "image/png",
            },
            {
              src: "icons/maskable-512.png",
              sizes: "512x512",
              type: "image/png",
              purpose: "maskable",
            },
          ],
        },
        workbox: {
          globPatterns: ["**/*.{js,css,html,ico,png,svg,woff2}"],
          globIgnores: [
            "**/*transformers*",
            "**/*ort-wasm*",
            "**/*llm.worker*",
            "**/*.onnx",
            "**/*.wasm",
          ],
          maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
          runtimeCaching: [
            {
              // Lazily cache RepDB flat WebP previews when viewed online; never precached
              urlPattern:
                /^https:\/\/huggingface\.co\/datasets\/RepDB\/exercise-dataset\/resolve\/main\/images\/flat\/.+\.webp$/i,
              handler: "CacheFirst",
              options: {
                cacheName: "repdb-exercise-images",
                expiration: {
                  maxEntries: 120,
                  maxAgeSeconds: 60 * 60 * 24 * 30,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
          ],
        },
        devOptions: {
          enabled: false,
        },
      }),
    ],
    worker: {
      format: "es",
    },
    resolve: {
      alias: {
        "@": path.resolve(__dirname, "./src"),
      },
    },
    server: {
      port: 5173,
      strictPort: true,
    },
    test: {
      environment: "jsdom",
      globals: true,
      setupFiles: ["./src/tests/setup.ts"],
    },
  };
});
