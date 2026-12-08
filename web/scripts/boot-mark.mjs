import { loadingReflectionArt } from "../src/ui/statusArt/loadingReflection.js";

// 冷打开显影页（D-115）：构建时把站内同一份「指间映水」线稿写进入口网页，
// 并把主样式表挪到显影页后面。浏览器先画出前面的显影页，脚本仍会等样式表到齐再执行。
export function bootMark() {
  const { viewBox, orb, wave1, wave2, ink } = loadingReflectionArt;
  const path = (name, d) => `<path class="boot-${name}" d="${d}" fill="currentColor" fill-rule="evenodd"/>`;
  const svg = `<svg viewBox="${viewBox}" fill="none" focusable="false">${path("orb", orb)}${path("wave-1", wave1)}${path("wave-2", wave2)}${path("ink", ink)}</svg>`;
  return {
    name: "yingmo-boot-mark",
    transformIndexHtml: {
      order: "post",
      handler(html) {
        if (!html.includes("<!-- yingmo:boot-mark -->") || !html.includes("<!-- yingmo:boot-styles -->")) {
          throw new Error("入口网页缺少显影页的占位。");
        }
        const head = html.slice(0, html.indexOf("</head>"));
        const sheets = head.match(/<link rel="stylesheet"[^>]*>\s*/g) ?? [];
        let out = html;
        for (const sheet of sheets) out = out.replace(sheet, "");
        return out
          .replace("<!-- yingmo:boot-mark -->", svg)
          .replace("<!-- yingmo:boot-styles -->", sheets.map((sheet) => sheet.trim()).join("\n    "));
      },
    },
  };
}
