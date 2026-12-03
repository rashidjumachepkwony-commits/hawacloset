import { copyFile, mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = fileURLToPath(new URL("../", import.meta.url));
const output = path.join(root, "dist");

await mkdir(output, { recursive: true });
await Promise.all([
  copyFile(path.join(root, "index.html"), path.join(output, "index.html")),
  copyFile(path.join(root, "_headers"), path.join(output, "_headers")),
]);

console.log("Cloudflare Pages files prepared in dist/.");
