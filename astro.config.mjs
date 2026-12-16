import { defineConfig } from "astro/config";
import sitemap from "@astrojs/sitemap";
import orderPreview, {
  orderPreviewRoutes,
} from "./scripts/order-preview/server.mjs";
import { getDraftCatalogPaths } from "./src/data/productRegistry.ts";

const draftCatalogPaths = new Set(getDraftCatalogPaths());

export default defineConfig({
  site: "https://www.isecure.fi",
  base: "/",
  build: {
    sourcemap: false,
  },
  integrations: [
    orderPreviewRoutes(),
    sitemap({
      filter: (page) =>
        !new URL(page).pathname.startsWith("/preview/") &&
        new URL(page).pathname !== "/odoo/" &&
        !page.includes("/thankyou/") &&
        !["/tilaa/", "/oma-tilaus/"].some((path) =>
          new URL(page).pathname.startsWith(path),
        ) &&
        !draftCatalogPaths.has(new URL(page).pathname) &&
        !page.includes("/images/logo-candidates/"),
    }),
  ],
  vite: {
    plugins: [orderPreview()],
    build: {
      cssCodeSplit: true,
      sourcemap: false,
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (id.includes("node_modules/bootstrap")) return "vendor";
            if (id.includes("/src/utils/")) return "utils";
          },
        },
      },
    },
    css: {
      devSourcemap: process.env.NODE_ENV === "development",
    },
    ssr: {
      noExternal: ["bootstrap"],
    },
  },
});
