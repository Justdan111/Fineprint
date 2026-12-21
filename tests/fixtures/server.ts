// Tiny static server for the fixtures. `/watched-terms.html` serves terms-v1 until
// a test calls `/__set?watched=v2`, which is how the watch flow swaps versions.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";

const DIR = import.meta.dirname;
const port = Number(process.argv[2] ?? 4317);

const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".pdf": "application/pdf",
  ".js": "text/javascript",
  ".css": "text/css",
};

let watchedVersion = "v1";

const server = createServer((req, res) => {
  void (async () => {
    const url = new URL(req.url ?? "/", `http://localhost:${port}`);
    if (url.pathname === "/__set") {
      watchedVersion = url.searchParams.get("watched") ?? "v1";
      res.writeHead(200, { "content-type": "text/plain" }).end(`watched=${watchedVersion}`);
      return;
    }
    let name = url.pathname === "/" ? "/index.html" : url.pathname;
    if (name === "/watched-terms.html") name = `/terms-${watchedVersion}.html`;
    // Extensionless legal paths (/terms, /privacy) are how real sites link, so map them.
    if (!path.extname(name)) name += ".html";
    const file = path.join(DIR, path.normalize(name).replace(/^(\.\.[/\\])+/, ""));
    if (!file.startsWith(DIR)) {
      res.writeHead(403).end();
      return;
    }
    try {
      const body = await readFile(file);
      res
        .writeHead(200, {
          "content-type": TYPES[path.extname(file)] ?? "application/octet-stream",
          "cache-control": "no-store",
        })
        .end(body);
    } catch {
      res.writeHead(404, { "content-type": "text/plain" }).end("Not found");
    }
  })();
});

server.listen(port, () => {
  console.log(`fixtures on http://localhost:${port}`);
});
