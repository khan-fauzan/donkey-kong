import { createReadStream, existsSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join, normalize, resolve } from "node:path";

const root = resolve(".");
const port = Number(process.env.PORT || 80);

const types = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml"
};

function assetPath(url) {
  const clean = normalize(decodeURIComponent(url.split("?")[0])).replace(/^(\.\.[/\\])+/, "");
  const target = join(root, clean === "/" ? "index.html" : clean);
  return target.startsWith(root) ? target : join(root, "index.html");
}

createServer((req, res) => {
  let file = assetPath(req.url || "/");
  if (!existsSync(file) || statSync(file).isDirectory()) {
    file = join(root, "index.html");
  }

  res.writeHead(200, {
    "Content-Type": types[extname(file)] || "application/octet-stream",
    "Cache-Control": file.endsWith("index.html") ? "no-cache" : "public, max-age=3600"
  });
  createReadStream(file).pipe(res);
}).listen(port, "0.0.0.0", () => {
  console.log(`Greenhouse Sprayer listening on http://0.0.0.0:${port}`);
});
