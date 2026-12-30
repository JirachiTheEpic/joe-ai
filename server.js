import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { JoeModel } from "./lib/joe.js";
import { SYSTEM_PROMPT } from "./lib/prompt.js";

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(ROOT, "public");
const NEW_DIR = path.join(ROOT, "new");
const TRAINING_DIR = path.join(ROOT, "training-data");
const PORT = Number(process.env.PORT) || 3000;

const MAX_HISTORY_MESSAGES = 24;
const MAX_MESSAGE_CHARS = 8_000;
const MAX_BODY_BYTES = 1_000_000;

const joe = new JoeModel({ trainingDir: TRAINING_DIR, prompt: SYSTEM_PROMPT });

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

async function handleChat(body) {
  const incoming = Array.isArray(body?.messages) ? body.messages : null;
  if (!incoming) throw new HttpError(400, "messages must be a list.");

  const history = incoming
    .filter(
      (m) =>
        m &&
        (m.role === "user" || m.role === "assistant") &&
        typeof m.content === "string",
    )
    .map((m) => ({
      role: m.role,
      content: m.content.trim().slice(0, MAX_MESSAGE_CHARS),
    }))
    .filter((m) => m.content.length > 0)
    .slice(-MAX_HISTORY_MESSAGES);

  if (!history.length || history[history.length - 1].role !== "user") {
    throw new HttpError(400, "The last message must come from the user.");
  }

  await joe.ensureFresh();
  const result = joe.reply(history[history.length - 1].content);

  return {
    reply: result.reply,
    source: result.source,
    ...joe.info(),
  };
}

async function handleConfig() {
  await joe.ensureFresh();
  return {
    ...joe.info(),
    local: true,
  };
}

async function handleTraining() {
  await joe.ensureFresh();
  return joe.trainingPayload();
}

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".txt": "text/plain; charset=utf-8",
};

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "Content-Length": Buffer.byteLength(body),
  });
  res.end(body);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    let tooLarge = false;

    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        tooLarge = true;
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      if (tooLarge) {
        reject(new HttpError(413, "Request is too large."));
        return;
      }
      if (!chunks.length) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString("utf8")));
      } catch {
        reject(new HttpError(400, "Request body must be valid JSON."));
      }
    });
    req.on("error", (error) => reject(error));
  });
}

async function serveStatic(req, res, pathname) {
  let baseDir = PUBLIC_DIR;
  let rel = pathname === "/" ? "/index.html" : pathname;
  if (pathname === "/new" || pathname.startsWith("/new/")) {
    baseDir = NEW_DIR;
    rel = pathname === "/new" || pathname === "/new/" ? "/index.html" : pathname.slice("/new".length);
  }
  try {
    rel = decodeURIComponent(rel);
  } catch {
    throw new HttpError(400, "Bad path.");
  }

  const filePath = path.normalize(path.join(baseDir, rel));
  if (filePath !== baseDir && !filePath.startsWith(baseDir + path.sep)) {
    throw new HttpError(403, "Forbidden.");
  }

  let data;
  try {
    const info = await stat(filePath);
    if (!info.isFile()) throw new Error("not a file");
    data = await readFile(filePath);
  } catch {
    throw new HttpError(404, "Not found.");
  }

  const ext = path.extname(filePath).toLowerCase();
  res.writeHead(200, {
    "Content-Type": MIME[ext] || "application/octet-stream",
    "Cache-Control": "no-cache",
    "Content-Length": data.length,
  });
  if (req.method === "HEAD") res.end();
  else res.end(data);
}

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
    const pathname = url.pathname;

    if (pathname === "/api/config" && req.method === "GET") {
      sendJson(res, 200, await handleConfig());
      return;
    }

    if (pathname === "/api/training" && req.method === "GET") {
      sendJson(res, 200, await handleTraining());
      return;
    }

    if (pathname === "/api/chat") {
      if (req.method !== "POST") {
        sendJson(res, 405, { error: "Use POST." });
        return;
      }
      const body = await readBody(req);
      sendJson(res, 200, await handleChat(body));
      return;
    }

    if (pathname.startsWith("/api/")) {
      sendJson(res, 404, { error: "Unknown API route." });
      return;
    }

    if (req.method !== "GET" && req.method !== "HEAD") {
      sendJson(res, 405, { error: "Method not allowed." });
      return;
    }

    await serveStatic(req, res, pathname);
  } catch (error) {
    const status = error instanceof HttpError ? error.status : 500;
    const message =
      error instanceof HttpError
        ? error.message
        : "Something went wrong on the server.";
    if (status >= 500) console.error("[joe-ai]", error);
    if (!res.headersSent) sendJson(res, status, { error: message });
    else res.end();
  }
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(`Joe is listening on http://localhost:${PORT}`);
  joe
    .ensureFresh()
    .then(() => {
      const info = joe.info();
      if (info.ready) {
        console.log(
          `Joe trained on ${info.files} file(s): ${info.pairs} Q/A pairs, ${info.words} words, ${info.chars} characters.`,
        );
      } else {
        console.log(
          "Joe has no training data yet. Add files to training-data/. Joe reads them on the next message.",
        );
      }
    })
    .catch((error) => console.error("[joe-ai] Training failed:", error));
});
