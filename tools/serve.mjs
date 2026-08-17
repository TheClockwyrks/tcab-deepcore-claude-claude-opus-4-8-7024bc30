// Minimal static file server that serves ./dist under a sub-path, to verify the
// build works when not mounted at the origin root.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(__dirname, "..", "dist");
const PREFIX = "/runs/testrun/build";
const PORT = process.env.PORT ? Number(process.env.PORT) : 5178;

const types = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".css": "text/css",
  ".png": "image/png",
  ".wav": "audio/wav",
  ".json": "application/json",
  ".mid": "audio/midi",
  ".svg": "image/svg+xml",
};

const server = http.createServer((req, res) => {
  let url = decodeURIComponent((req.url || "/").split("?")[0]);
  if (url.startsWith(PREFIX)) url = url.slice(PREFIX.length);
  if (url === "" || url === "/") url = "/index.html";
  const filePath = path.join(root, url);
  if (!filePath.startsWith(root)) {
    res.writeHead(403);
    res.end("forbidden");
    return;
  }
  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(404);
      res.end("not found: " + url);
      return;
    }
    const ext = path.extname(filePath);
    res.writeHead(200, { "Content-Type": types[ext] || "application/octet-stream" });
    res.end(data);
  });
});
server.listen(PORT, () => console.log(`serving dist at http://localhost:${PORT}${PREFIX}/`));
