import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";

const dist = fileURLToPath(new URL("../dist/", import.meta.url));
const manifest = JSON.parse(await readFile(join(dist, ".vite/manifest.json"), "utf8"));
const entries = Object.entries(manifest);
const app = entries.find(([, record]) => record.isEntry && record.file.endsWith(".js"));
const pages = entries.filter(([, record]) => record.isDynamicEntry && record.file.endsWith(".js"));
const pageBudget = 150 * 1024;
const initialBudget = 300 * 1024;

if (!app) {
  throw new Error("构建清单缺少 JavaScript 入口，无法校验首屏体积。");
}

const gzipSizes = new Map();

async function size(file) {
  if (!gzipSizes.has(file)) {
    const content = await readFile(join(dist, file));
    gzipSizes.set(file, gzipSync(content).byteLength);
  }
  return gzipSizes.get(file);
}

function staticScripts(entryKeys) {
  const remaining = [...entryKeys];
  const visited = new Set();
  const scripts = new Set();
  while (remaining.length) {
    const key = remaining.pop();
    if (visited.has(key)) continue;
    visited.add(key);
    const record = manifest[key];
    if (!record) throw new Error("构建清单缺少依赖 " + key);
    if (record.file.endsWith(".js")) scripts.add(record.file);
    remaining.push(...(record.imports ?? []));
  }
  return scripts;
}

function kib(bytes) {
  return (bytes / 1024).toFixed(2) + " KiB gzip";
}

async function checkInitial(label, roots) {
  const scripts = staticScripts(roots);
  let bytes = 0;
  for (const file of scripts) bytes += await size(file);
  if (bytes > initialBudget) {
    throw new Error(label + " 的首屏 JS 为 " + kib(bytes) + "，超过 300 KiB gzip。");
  }
  return bytes;
}

const [appKey] = app;
let largestInitial = await checkInitial(appKey, [appKey]);
let largestPage = 0;
for (const [key, record] of pages) {
  const bytes = await size(record.file);
  if (bytes > pageBudget) {
    throw new Error(key + " 的异步页面包为 " + kib(bytes) + "，超过 150 KiB gzip。");
  }
  largestPage = Math.max(largestPage, bytes);
  largestInitial = Math.max(largestInitial, await checkInitial(key, [appKey, key]));
}

console.log(
  "包体预算通过",
  "首屏最大 " + kib(largestInitial),
  "异步页面最大 " + kib(largestPage),
);
