// OpenAI-compatible mock. Canned map/reduce/diff replies arrive in M4.
import { createServer } from "node:http";

const port = Number(process.argv[2] ?? 4318);
createServer((_req, res) => {
  res.writeHead(200, { "content-type": "application/json" }).end("{}");
}).listen(port, () => {
  console.log(`mock LLM on http://localhost:${port}`);
});
