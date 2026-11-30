import { defineConfig } from "vite";
import react from "@vitejs/plugin-react-swc";
import { VitePWA } from "vite-plugin-pwa";
import path from "path";

export default defineConfig({
  server: {
    host: "::",
    port: 8080,
    hmr: {
      overlay: false,
    },
  },
  plugins: [
    react(),
    VitePWA({
      // autoUpdate (skipWaiting + clientsClaim) + registrazione in src/lib/pwaUpdate.ts:
      // la nuova versione si applica appena pubblicata (controllo ogni 15 min e al
      // ritorno sull'app) con ricarica automatica, ma NON mentre si compila un modulo.
      registerType: "autoUpdate",
      injectRegister: false,
      includeAssets: ["favicon.png", "apple-touch-icon.png", "icon-192.png", "icon-512.png", "icon-maskable-512.png"],
      manifest: {
        name: "Measure Master — Pratelli Rappresentanze",
        short_name: "Measure Master",
        description: "Portale misurazioni e preventivi Pratelli Rappresentanze",
        start_url: "/",
        scope: "/",
        display: "standalone",
        background_color: "#0A1017",
        theme_color: "#F77114",
        orientation: "portrait-primary",
        lang: "it",
        categories: ["business", "productivity"],
        icons: [
          { src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
          { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
          { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
      },
      workbox: {
        // nuova versione attiva subito su tutte le schede (la ricarica la gestisce pwaUpdate.ts)
        skipWaiting: true,
        clientsClaim: true,
        globPatterns: ["**/*.{js,css,html,svg,png,jpg,jpeg,ico,woff,woff2}"],
        // L'intro si vede una volta sola: inutile farla scaricare al service worker.
        globIgnores: ["**/intro*", "**/*.woff", "**/*-latin-ext-*", "**/*-cyrillic*", "**/*-greek*", "**/*-vietnamese*"],
        // font: in cache offline solo il set latino woff2 (gli altri si scaricano se servono)
        // SPA: naviga sempre all'app shell in offline (escluse API/edge functions).
        navigateFallback: "/index.html",
        navigateFallbackDenylist: [/^\/rest\//, /^\/auth\//, /^\/functions\//, /^\/storage\//],
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
        runtimeCaching: [
          {
            // Dati Supabase (REST/Storage): ONLINE sempre fresco (network first),
            // OFFLINE fallback all'ultima copia vista. Solo GET (le scritture vanno
            // sempre in rete). Nessuna regressione online.
            urlPattern: ({ url }) => url.hostname.endsWith(".supabase.co"),
            handler: "NetworkFirst",
            method: "GET",
            options: {
              cacheName: "supabase-data",
              networkTimeoutSeconds: 8,
              expiration: { maxEntries: 300, maxAgeSeconds: 7 * 24 * 3600 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
          {
            // Tile mappa (Leaflet/OSM): utili anche offline se già viste.
            urlPattern: ({ url }) => /tile\.openstreetmap|tile\./.test(url.hostname),
            handler: "StaleWhileRevalidate",
            options: {
              cacheName: "map-tiles",
              expiration: { maxEntries: 500, maxAgeSeconds: 30 * 24 * 3600 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
        ],
      },
    }),
  ],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
    dedupe: ["react", "react-dom", "react/jsx-runtime", "react/jsx-dev-runtime"],
  },
});
