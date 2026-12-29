import { readFile, readdir, stat } from "node:fs/promises";
import path from "node:path";

/**
 * Joe is a small language model that trains itself on the text files in the
 * training-data folder. It uses no outside model and no network.
 *
 * It learns three things:
 *  1. Q/A pairs (for direct answers).
 *  2. Sentences (to remember facts and lines).
 *  3. Word patterns (an order-2 word chain, to make new text).
 *
 * Supported training files:
 *  - Plain text, Markdown or CSV-style text.
 *  - Q/A blocks: "Q: ..." / "A: ..." (also Question/Answer, User/Assistant, Joe).
 *  - JSON arrays or objects, and JSON Lines chat logs.
 */

const MAX_FILE_BYTES = 4_000_000;
const MAX_TOTAL_CHARS = 2_000_000;
const MAX_SENTENCES = 60_000;
const MAX_PAIRS = 30_000;
const MAX_SENTENCE_CHARS = 400;
const MAX_CANDIDATES = 4_000;
const MAX_REPLY_CHARS = 700;

const QA_THRESHOLD = 0.42;
const SENTENCE_THRESHOLD = 0.5;

export const NO_DATA_MESSAGE =
  "I do not know anything yet. The training-data folder is empty. Add text files with things to say or Q/A pairs, then talk to me again.";

const ENDERS = new Set([".", "!", "?"]);

const STOP_WORDS = new Set([
  "a", "an", "the", "is", "are", "am", "was", "were", "be", "been", "being",
  "to", "of", "and", "or", "in", "on", "at", "it", "this", "that", "these",
  "those", "i", "you", "he", "she", "we", "they", "me", "him", "her", "us",
  "them", "my", "your", "his", "its", "our", "their", "do", "does", "did",
  "so", "as", "but", "if", "then", "than", "too", "very", "can", "could",
  "would", "should", "will", "just", "about", "for", "with", "from", "by",
  "have", "has", "had", "not", "no", "yes", "hello", "hi", "hey", "ok",
  "okay", "please", "thanks", "thank", "tell", "say", "said", "know",
  "think", "want", "like", "get", "got", "make", "go", "going", "thing",
  "things", "some", "any", "all", "one", "two", "what", "who", "how", "when",
  "where", "why", "which", "there", "here", "now", "out", "up", "down",
]);

/* ---------- Text helpers ---------- */

const TOKEN_RE = /[A-Za-z0-9]+(?:['’][A-Za-z0-9]+)*|[^\sA-Za-z0-9]/g;

const NO_SPACE_BEFORE = new Set([".", ",", "!", "?", ";", ":", "%", ")", "]", "}"]);
const NO_SPACE_AFTER = new Set(["(", "[", "{", "$", "#"]);

function tokenize(text) {
  return String(text).match(TOKEN_RE) || [];
}

function detokenize(tokens) {
  let out = "";
  for (const token of tokens) {
    if (!out) out = token;
    else if (NO_SPACE_BEFORE.has(token)) out += token;
    else if (NO_SPACE_AFTER.has(out[out.length - 1])) out += token;
    else out += ` ${token}`;
  }
  return out;
}

function normalize(text) {
  return String(text)
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[’']/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function bigramSet(compactText) {
  const set = new Set();
  for (let i = 0; i < compactText.length - 1; i += 1) {
    set.add(compactText.slice(i, i + 2));
  }
  return set;
}

function diceSets(a, b) {
  if (!a.size || !b.size) return 0;
  const [small, large] = a.size <= b.size ? [a, b] : [b, a];
  let common = 0;
  for (const item of small) if (large.has(item)) common += 1;
  return (2 * common) / (a.size + b.size);
}

function jaccard(a, b) {
  if (!a.size || !b.size) return 0;
  const [small, large] = a.size <= b.size ? [a, b] : [b, a];
  let common = 0;
  for (const item of small) if (large.has(item)) common += 1;
  return common / (a.size + b.size - common);
}

function contentOf(norm) {
  if (!norm) return new Set();
  const set = new Set();
  for (const word of norm.split(" ")) {
    if (word.length >= 2 && !STOP_WORDS.has(word)) set.add(word);
  }
  return set;
}

function splitSentences(text) {
  const out = [];
  for (const line of String(text).split(/\n+/)) {
    for (const part of line.split(/(?<=[.!?])\s+/)) {
      const sentence = part.trim();
      if (sentence) out.push(sentence);
    }
  }
  return out;
}

function cleanReply(text) {
  let out = String(text).replace(/\s+/g, " ").trim();
  if (!out) return "";
  out = out.replace(/^[,;:.\-–—]+\s*/, "");
  out = out.charAt(0).toUpperCase() + out.slice(1);
  if (out.length > MAX_REPLY_CHARS) {
    out = out.slice(0, MAX_REPLY_CHARS);
    const cut = out.lastIndexOf(" ");
    if (cut > 300) out = out.slice(0, cut);
    out = `${out.replace(/[\s,;:\-–—]+$/, "")}…`;
  }
  return out;
}

/* ---------- Training data parsing ---------- */

const QUESTION_RE = /^(?:q|question|user|human|prompt|input|asked|you said)\s*[:>\-]\s*(.*)$/i;
const ANSWER_RE = /^(?:a|answer|assistant|joe|joe ai|bot|ai|reply|response|output|completion)\s*[:>\-]\s*(.*)$/i;

function parseMarker(line) {
  const cleaned = line.replace(/^[#>*\-\s]+/, "").replace(/\*\*/g, "");
  let match = cleaned.match(QUESTION_RE);
  if (match) return { kind: "question", text: match[1].trim() };
  match = cleaned.match(ANSWER_RE);
  if (match) return { kind: "answer", text: match[1].trim() };
  return null;
}

function addPair(pairs, question, answer) {
  if (pairs.length >= MAX_PAIRS) return;
  const q = String(question || "").trim();
  const a = String(answer || "").trim();
  if (q && a) pairs.push({ question: q, answer: a });
}

function parseDialogueText(text, pairs, texts) {
  const lines = String(text).replace(/\r\n?/g, "\n").split("\n");
  let current = null;
  let pendingQuestion = null;
  let plainBuffer = [];

  const flushPlain = () => {
    if (!plainBuffer.length) return;
    const block = plainBuffer.join("\n").trim();
    if (block) texts.push(block);
    plainBuffer = [];
  };

  const flushAnswer = () => {
    if (!current) return;
    const question = (current.question || "").trim();
    const answer = current.answerLines.join("\n").trim();
    if (question && answer) {
      addPair(pairs, question, answer);
      texts.push(question);
      texts.push(answer);
    } else if (answer) {
      texts.push(answer);
    } else if (question) {
      texts.push(question);
    }
    current = null;
    pendingQuestion = null;
  };

  for (const raw of lines) {
    const line = raw.trim();

    if (!line) {
      flushPlain();
      if (current && current.answerLines.length) flushAnswer();
      continue;
    }

    const marker = parseMarker(line);

    if (marker?.kind === "question") {
      flushPlain();
      if (current && !current.answerLines.length) {
        current.question = marker.text || current.question;
        pendingQuestion = current.question;
      } else {
        flushAnswer();
        current = { question: marker.text, answerLines: [] };
        pendingQuestion = marker.text;
      }
      continue;
    }

    if (marker?.kind === "answer") {
      flushPlain();
      if (!current) {
        if (pendingQuestion) {
          current = { question: pendingQuestion, answerLines: [] };
        } else {
          if (marker.text) texts.push(marker.text);
          continue;
        }
      }
      if (marker.text) current.answerLines.push(marker.text);
      pendingQuestion = null;
      continue;
    }

    if (current && current.question) {
      current.answerLines.push(line);
    } else {
      plainBuffer.push(line);
    }
  }

  flushPlain();
  flushAnswer();
}

const JSON_QUESTION_KEYS = ["question", "prompt", "input", "user", "q", "instruction"];
const JSON_ANSWER_KEYS = ["answer", "response", "output", "assistant", "a", "reply", "completion"];

function firstString(object, keys) {
  for (const key of keys) {
    const value = object[key];
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return "";
}

function ingestJson(value, pairs, texts, depth = 0) {
  if (depth > 6 || value == null) return;

  if (typeof value === "string") {
    if (value.trim()) texts.push(value.trim());
    return;
  }

  if (Array.isArray(value)) {
    for (const item of value) ingestJson(item, pairs, texts, depth + 1);
    return;
  }

  if (typeof value !== "object") return;

  const question = firstString(value, JSON_QUESTION_KEYS);
  const answer = firstString(value, JSON_ANSWER_KEYS);

  if (question && answer) {
    addPair(pairs, question, answer);
    texts.push(question);
    texts.push(answer);
  } else if (question) {
    texts.push(question);
  } else if (answer) {
    texts.push(answer);
  }

  if (Array.isArray(value.messages)) {
    const chat = value.messages.filter(
      (message) =>
        message &&
        typeof message.content === "string" &&
        (message.role === "user" || message.role === "assistant"),
    );
    for (let i = 0; i < chat.length - 1; i += 1) {
      if (chat[i].role === "user" && chat[i + 1].role === "assistant") {
        addPair(pairs, chat[i].content, chat[i + 1].content);
      }
    }
    for (const message of chat) {
      const text = message.content.trim();
      if (text) texts.push(`${message.role === "user" ? "Q" : "A"}: ${text}`);
    }
  }

  const skip = new Set([
    ...JSON_QUESTION_KEYS,
    ...JSON_ANSWER_KEYS,
    "messages",
  ]);

  for (const [key, child] of Object.entries(value)) {
    if (skip.has(key)) continue;
    if (child && typeof child === "object") {
      ingestJson(child, pairs, texts, depth + 1);
    } else if (typeof child === "string" && child.length > 40) {
      texts.push(child);
    }
  }
}

function parseJsonFile(content, isJsonLines, pairs, texts) {
  if (isJsonLines) {
    let parsedAny = false;
    for (const line of content.split(/\n+/)) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      try {
        ingestJson(JSON.parse(trimmed), pairs, texts);
        parsedAny = true;
      } catch {
        /* Not JSON. The caller falls back to plain text parsing. */
      }
    }
    return parsedAny;
  }

  try {
    ingestJson(JSON.parse(content), pairs, texts);
    return true;
  } catch {
    return false;
  }
}

/* ---------- File access ---------- */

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

/* ---------- The model ---------- */

function addTransition(map, context, next) {
  let nextMap = map.get(context);
  if (!nextMap) {
    nextMap = new Map();
    map.set(context, nextMap);
  }
  nextMap.set(next, (nextMap.get(next) || 0) + 1);
}

export class JoeModel {
  constructor({ trainingDir, prompt }) {
    this.trainingDir = trainingDir;
    this.prompt = String(prompt || "").trim();
    this.state = null;
    this._pending = null;
  }

  async ensureFresh() {
    const signature = await computeSignature(this.trainingDir);
    if (this.state && this.state.signature === signature) return;

    if (this._pending) {
      try {
        await this._pending;
      } catch {
        /* The next train attempt reports its own error. */
      }
      if (this.state && this.state.signature === signature) return;
    }

    const task = this.train(signature).finally(() => {
      if (this._pending === task) this._pending = null;
    });
    this._pending = task;
    await task;
  }

  async train(signature) {
    const files = await readTrainingFiles(this.trainingDir);
    const pairs = [];
    const texts = [];

    // Joe's internal prompt is the first thing he learns, once he has data.
    if (this.prompt && files.length > 0) texts.push(this.prompt);

    const fileNames = [];
    for (const file of files) {
      fileNames.push(file.name);
      const lower = file.name.toLowerCase();
      let parsedAsJson = false;
      if (lower.endsWith(".json") || lower.endsWith(".jsonl") || lower.endsWith(".ndjson")) {
        parsedAsJson = parseJsonFile(
          file.content,
          lower.endsWith(".jsonl") || lower.endsWith(".ndjson"),
          pairs,
          texts,
        );
      }
      if (!parsedAsJson) parseDialogueText(file.content, pairs, texts);
    }

    // Q/A index for direct answers.
    const pairEntries = [];
    for (const pair of pairs) {
      const norm = normalize(pair.question);
      if (!norm) continue;
      const compact = norm.replace(/ /g, "");
      pairEntries.push({
        question: pair.question,
        answer: pair.answer,
        norm,
        compact,
        words: new Set(norm.split(" ").filter(Boolean)),
        bigrams: bigramSet(compact),
      });
    }

    // Word chain and sentence memory.
    const order1 = new Map();
    const order2 = new Map();
    const sentences = [];
    const wordIndex = new Map();
    const vocab = new Set();
    let chars = 0;

    for (const text of texts) {
      chars += text.length;
      const stream = tokenize(text);
      for (const token of stream) {
        if (/[A-Za-z0-9]/.test(token)) vocab.add(token.toLowerCase());
      }
      for (let i = 1; i < stream.length; i += 1) {
        addTransition(order1, stream[i - 1], stream[i]);
      }
      for (let i = 2; i < stream.length; i += 1) {
        addTransition(order2, `${stream[i - 2]}\u0001${stream[i - 1]}`, stream[i]);
      }

      if (sentences.length >= MAX_SENTENCES) continue;

      for (const rawSentence of splitSentences(text)) {
        if (sentences.length >= MAX_SENTENCES) break;
        if (rawSentence.length > MAX_SENTENCE_CHARS) continue;

        const tokens = tokenize(rawSentence);
        if (tokens.length < 2) continue;

        const norm = normalize(rawSentence);
        if (!norm) continue;

        const compact = norm.replace(/ /g, "");
        const words = new Set(norm.split(" ").filter(Boolean));
        const content = contentOf(norm);

        const sentence = {
          text: rawSentence,
          norm,
          compact,
          words,
          content,
          tokens,
          bigrams: bigramSet(compact),
        };
        const idx = sentences.length;
        sentences.push(sentence);

        for (const word of content) {
          let list = wordIndex.get(word);
          if (!list) {
            list = [];
            wordIndex.set(word, list);
          }
          if (list.length < 200) list.push(idx);
        }
      }
    }

    this.state = {
      signature,
      ready: files.length > 0,
      fileNames,
      pairs: pairEntries,
      sentences,
      wordIndex,
      order1,
      order2,
      words: vocab.size,
      chars,
    };
  }

  info() {
    const state = this.state;
    if (!state) {
      return { ready: false, files: 0, fileList: [], pairs: 0, sentences: 0, words: 0, chars: 0 };
    }
    return {
      ready: state.ready,
      files: state.fileNames.length,
      fileList: state.fileNames,
      pairs: state.pairs.length,
      sentences: state.sentences.length,
      words: state.words,
      chars: state.chars,
    };
  }

  /* ----- Answering ----- */

  reply(userText) {
    const state = this.state;
    const input = String(userText || "").trim();

    if (!state || !state.ready) {
      return { reply: NO_DATA_MESSAGE, source: "no-data" };
    }
    if (!input) {
      return { reply: "Say something and I will answer.", source: "empty" };
    }

    const norm = normalize(input);
    if (!norm) {
      return { reply: "I only understand words and numbers. Try a real message.", source: "empty" };
    }

    const inWords = new Set(norm.split(" ").filter(Boolean));
    const inCompact = norm.replace(/ /g, "");
    const inBigrams = bigramSet(inCompact);
    const inContent = contentOf(norm);

    // 1. Best Q/A pair.
    let bestPair = null;
    let bestPairScore = 0;
    for (const pair of state.pairs) {
      let score =
        0.62 * diceSets(inBigrams, pair.bigrams) +
        0.38 * jaccard(inWords, pair.words);

      if (inWords.size && pair.words.size) {
        const [small, large] =
          inWords.size <= pair.words.size
            ? [inWords, pair.words]
            : [pair.words, inWords];
        let allContained = true;
        for (const word of small) {
          if (!large.has(word)) {
            allContained = false;
            break;
          }
        }
        if (allContained && inWords.size <= pair.words.size) score += 0.25;
        else if (
          inCompact.length >= 4 &&
          inCompact.length <= pair.compact.length &&
          pair.compact.includes(inCompact)
        )
          score += 0.2;
      }

      if (score > bestPairScore) {
        bestPairScore = score;
        bestPair = pair;
      }
    }

    if (bestPair && bestPairScore >= QA_THRESHOLD) {
      return {
        reply: bestPair.answer,
        source: "qa",
        score: Number(bestPairScore.toFixed(3)),
      };
    }

    // 2. A sentence from the training data that shares the topic.
    let bestSentence = null;
    let bestSentenceScore = 0;

    if (inContent.size) {
      for (const idx of this.candidateSentences(inContent)) {
        const sentence = state.sentences[idx];
        if (!sentence) continue;

        let score =
          0.62 * diceSets(inBigrams, sentence.bigrams) +
          0.38 * jaccard(inContent, sentence.content);

        let bonus = 0;
        for (const word of inContent) {
          if (sentence.words.has(word)) bonus += 0.1;
        }
        score += Math.min(0.3, bonus);

        if (score > bestSentenceScore) {
          bestSentenceScore = score;
          bestSentence = sentence;
        }
      }
    }

    if (bestSentence && bestSentenceScore >= SENTENCE_THRESHOLD) {
      const tokens = this.continueTokens(bestSentence.tokens, 18);
      return {
        reply: cleanReply(detokenize(tokens)),
        source: "memory",
        score: Number(bestSentenceScore.toFixed(3)),
      };
    }

    // 3. Make new text from the word patterns Joe learned.
    const generated = this.generate(inContent, 34);
    if (generated) {
      return { reply: generated, source: "generated" };
    }

    return {
      reply: "I learned some words, but I could not find an answer. Teach me more.",
      source: "fallback",
    };
  }

  candidateSentences(words) {
    const state = this.state;
    const seen = new Set();
    const out = [];

    for (const word of words) {
      const list = state.wordIndex.get(word);
      if (!list) continue;
      for (const idx of list) {
        if (seen.has(idx)) continue;
        seen.add(idx);
        out.push(idx);
        if (out.length >= MAX_CANDIDATES) return out;
      }
    }
    return out;
  }

  generate(keywords, maxNew) {
    const state = this.state;
    if (!state.sentences.length) return "";

    let pool = [];
    if (keywords && keywords.size) {
      const candidates = this.candidateSentences(keywords);
      let bestHits = 0;
      for (const idx of candidates) {
        const sentence = state.sentences[idx];
        let hits = 0;
        for (const word of keywords) {
          if (sentence.words.has(word)) hits += 1;
        }
        if (hits > bestHits) bestHits = hits;
      }
      if (bestHits > 0) {
        for (const idx of candidates) {
          const sentence = state.sentences[idx];
          let hits = 0;
          for (const word of keywords) {
            if (sentence.words.has(word)) hits += 1;
          }
          if (hits === bestHits) pool.push(sentence);
        }
      }
    }

    if (!pool.length) pool = state.sentences;

    const seed = pool[Math.floor(Math.random() * pool.length)];
    if (!seed) return "";

    const seedTokens = seed.tokens.slice(0, 60);
    const tokens = this.continueTokens(seedTokens, maxNew);
    return cleanReply(detokenize(tokens));
  }

  continueTokens(startTokens, maxNew) {
    const state = this.state;
    const out = [...startTokens];
    const bigramUses = new Map();
    for (let i = 1; i < out.length; i += 1) {
      const key = `${out[i - 1]}\u0001${out[i]}`;
      bigramUses.set(key, (bigramUses.get(key) || 0) + 1);
    }
    let added = 0;

    while (added < maxNew) {
      const n = out.length;
      const prev = out[n - 1];
      const prev2 = n >= 2 ? out[n - 2] : null;

      let nextMap = null;
      if (prev2 !== null) {
        nextMap = state.order2.get(`${prev2}\u0001${prev}`);
      }
      if (!nextMap || nextMap.size === 0) {
        nextMap = state.order1.get(prev);
      }
      if (!nextMap || nextMap.size === 0) break;

      const next = this.pickNext(nextMap, prev, prev2, bigramUses);
      if (next === null) break;

      out.push(next);
      added += 1;
      const key = `${prev}\u0001${next}`;
      bigramUses.set(key, (bigramUses.get(key) || 0) + 1);

      if (ENDERS.has(next) && added >= 4) break;
    }

    return out;
  }

  pickNext(nextMap, prev, prev2, bigramUses) {
    const options = [];
    let total = 0;

    for (const [token, count] of nextMap) {
      if (token === prev && token === prev2) continue; // No triple repeat.
      const key = `${prev}\u0001${token}`;
      if ((bigramUses.get(key) || 0) >= 1 && nextMap.size > 1) continue;
      options.push([token, count]);
      total += count;
    }

    if (!options.length) {
      for (const [token, count] of nextMap) {
        options.push([token, count]);
        total += count;
      }
    }
    if (!total) return null;

    let roll = Math.random() * total;
    for (const [token, count] of options) {
      roll -= count;
      if (roll <= 0) return token;
    }
    return options[options.length - 1][0];
  }
}
