// @ts-check
import { defineConfig } from "astro/config";
import preact from "@astrojs/preact";
import preloadScripts from "./preload.mjs";

// The portal: team area (/), applications (/apply) and network site (/network).
// The design tokens are imported from the main site (../src/styles), so the
// parent folder has to be readable for the dev server.
export default defineConfig({
  integrations: [preact(), preloadScripts()],
  vite: {
    server: { fs: { allow: [".."] } },
    build: {
      rolldownOptions: {
        output: {
          // The phone number library is large and only needed where a phone number is entered or shown
          codeSplitting: { groups: [{ name: "phone", test: /libphonenumber-js/ }] },
        },
      },
    },
  },
});
