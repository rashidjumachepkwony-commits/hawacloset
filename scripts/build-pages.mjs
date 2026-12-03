import { copyFile, mkdir, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = fileURLToPath(new URL("../", import.meta.url));
const output = path.join(root, "dist");

await mkdir(output, { recursive: true });
await Promise.all([
  copyFile(path.join(root, "index.html"), path.join(output, "index.html")),
  copyFile(path.join(root, "_headers"), path.join(output, "_headers")),
  copyFile(path.join(root, "admin-products.js"), path.join(output, "admin-products.js")),
  writeFile(
    path.join(output, "api-config.js"),
    `window.HAWA_API_BASE=${JSON.stringify(
      process.argv.includes("--local")
        ? "http://127.0.0.1:8787"
        : process.env.HAWA_API_BASE ||
          "https://hawa-closet-worker.rashidjumachepkwony.workers.dev",
    )};\n`,
  ),
]);

console.log("Cloudflare Pages files prepared in dist/.");
