import { defineConfig } from "vitepress";

const BASE = "/Price-PoE2-Checker/";

export default defineConfig({
  title: "Price PoE2 Checker",
  description: "App for price-checking items in Path of Exile 2",
  base: BASE,
  mpa: true,
  head: [
    [
      "link",
      { rel: "shortcut icon", type: "image/png", href: `${BASE}favicon.png` },
    ],
  ],
  markdown: {
    theme: "light-plus",
    attrs: {
      leftDelimiter: "{:",
      rightDelimiter: "}",
    },
  },
  themeConfig: {
    // logo: 'TODO', https://github.com/vuejs/vitepress/issues/1401
    appVersion: "1.0.104",
    github: {
      releasesUrl: "https://github.com/DiabloodOfficial/Price-PoE2-Checker/releases",
    },
    socialLinks: [
      {
        text: "GitHub",
        color: "#181717",
        link: "https://github.com/DiabloodOfficial/Price-PoE2-Checker",
      },
    ],
    sidebar: [
      {
        items: [
          {
            text: "Download",
            link: "/download",
          },
          {
            text: "Quick Start",
            link: "/quick-start",
          },
        ],
      },
      {
        items: [
          {
            text: "Chat commands",
            link: "/chat-commands",
          },
          {
            text: "OCR Guide",
            link: "/ocr-guide",
          },
        ],
      },
      {
        items: [
          {
            text: "Common issues",
            link: "/issues",
          },
          {
            text: "FAQ",
            link: "/faq",
          },
        ],
      },
    ],
  },
});
