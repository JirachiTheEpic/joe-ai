import { readFile, readdir, stat } from "node:fs/promises";
import path from "node:path";
import { JoeModelCore, NO_DATA_MESSAGE } from "../public/joe.js";

/**
 * Node.js wrapper around Joe's core model (public/joe.js).
 * It reads the training-data folder and gives the files to Joe.
 */

export { NO_DATA_MESSAGE };

const MAX_FILE_BYTES = 4_000_000;
const MAX_TOTAL_CHARS = 15_000_000;

async function listTrainingFiles(trainingDir) {
  let entries;
  try {
    entries = await readdir(trainingDir, { withFileTypes: true });
  } catch {
    return [];
  }
  return entries
    .filter((entry) => entry.isFile() && !entry.name.startsWith("."))
    .map((entry) => entry.name)
    .sort((a, b) => a.localeCompare(b));
}

async function computeSignature(trainingDir) {
  const names = await listTrainingFiles(trainingDir);
  const parts = [];
  for (const name of names) {
    try {
      const info = await stat(path.join(trainingDir, name));
      if (!info.isFile() || info.size === 0 || info.size > MAX_FILE_BYTES) continue;
      parts.push(`${name}:${info.size}:${Math.trunc(info.mtimeMs)}`);
    } catch {
      /* The file vanished between readdir and stat. Skip it. */
    }
  }
  return parts.join("|") || "empty";
}

async function readTrainingFiles(trainingDir) {
  const names = await listTrainingFiles(trainingDir);
  const files = [];
  let total = 0;

  for (const name of names) {
    const filePath = path.join(trainingDir, name);
    let info;
    try {
      info = await stat(filePath);
    } catch {
      continue;
    }
    if (!info.isFile() || info.size === 0 || info.size > MAX_FILE_BYTES) continue;

    let content;
    try {
      content = await readFile(filePath, "utf8");
    } catch {
      continue;
    }
    if (content.includes("\u0000")) continue; // Skip binary files.
    content = content.replace(/^\uFEFF/, "");

    const remaining = MAX_TOTAL_CHARS - total;
    if (remaining <= 0) break;
    if (content.length > remaining) content = content.slice(0, remaining);
    total += content.length;
    files.push({ name, content });
  }

  return files;
}

export class JoeModel {
  constructor({ trainingDir, prompt }) {
    this.trainingDir = trainingDir;
    this.prompt = String(prompt || "").trim();
    this.core = null;
    this.files = [];
    this.signature = null;
    this._pending = null;
  }

  async ensureFresh() {
    const signature = await computeSignature(this.trainingDir);
    if (this.core && this.signature === signature) return;

    if (this._pending) {
      try {
        await this._pending;
      } catch {
        /* The next train attempt reports its own error. */
      }
      if (this.core && this.signature === signature) return;
    }

    const task = this.train(signature).finally(() => {
      if (this._pending === task) this._pending = null;
    });
    this._pending = task;
    await task;
  }

  async train(signature) {
    const files = await readTrainingFiles(this.trainingDir);
    const core = new JoeModelCore();
    core.trainFromTexts(this.prompt, files);
    this.core = core;
    this.files = files;
    this.signature = signature;
  }

  info() {
    if (!this.core) {
      return { ready: false, files: 0, fileList: [], pairs: 0, sentences: 0, words: 0, chars: 0 };
    }
    return this.core.info();
  }

  reply(userText) {
    if (!this.core) return { reply: NO_DATA_MESSAGE, source: "no-data" };
    return this.core.reply(userText);
  }

  /** Everything the browser needs to run Joe by itself. */
  trainingPayload() {
    return { ...this.info(), prompt: this.prompt, files: this.files };
  }
}
