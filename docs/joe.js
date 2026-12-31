/**
 * Joe is a small language model that trains itself on the text files in the
 * training-data folder. It uses no outside model and no network.
 *
 * This file is the core of Joe. It runs in the browser (and in Node.js).
 * The Node wrapper in lib/joe.js reads the training-data folder and calls
 * trainFromTexts() here.
 *
 * Joe learns three things:
 *  1. Q/A pairs (for direct answers).
 *  2. Sentences (to remember facts and lines).
 *  3. Word patterns (an order-2 word chain, to make new text).
 *
 * Supported training files:
 *  - Plain text, Markdown or CSV-style text.
 *  - Q/A blocks: "Q: ..." / "A: ..." (also Question/Answer, User/Assistant, Joe).
 *  - JSON arrays or objects, and JSON Lines chat logs.
 */

const MAX_SENTENCES = 60_000;
const MAX_PAIRS = 130_000;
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

/* ---------- The model ---------- */

function addTransition(map, context, next) {
  let nextMap = map.get(context);
  if (!nextMap) {
    nextMap = new Map();
    map.set(context, nextMap);
  }
  nextMap.set(next, (nextMap.get(next) || 0) + 1);
}

function unknownNote(words) {
  if (!words.length) return "";
  const quoted = words.map((w) => `"${w}"`);
  const list =
    quoted.length === 1
      ? quoted[0]
      : `${quoted.slice(0, -1).join(", ")} and ${quoted[quoted.length - 1]}`;
  return quoted.length === 1
    ? `I do not recognize the word ${list}. `
    : `I do not recognize these words: ${list}. `;
}

function knownVariant(word, known) {
  if (word.length > 3 && word.endsWith("s") && known.has(word.slice(0, -1))) return true;
  if (word.length > 4 && word.endsWith("es") && known.has(word.slice(0, -2))) return true;
  if (word.length > 5 && word.endsWith("ies") && known.has(`${word.slice(0, -3)}y`)) return true;
  if (word.length > 5 && word.endsWith("ed") && (known.has(word.slice(0, -2)) || known.has(word.slice(0, -1)))) return true;
  if (word.length > 6 && word.endsWith("ing") && (known.has(word.slice(0, -3)) || known.has(`${word.slice(0, -3)}e`))) return true;
  if (word.length > 5 && word.endsWith("ly") && known.has(word.slice(0, -2))) return true;
  return false;
}

export class JoeModelCore {
  constructor() {
    this.state = null;
  }

  /**
   * Train from text files: [{ name, content }].
   * Joe's internal prompt is learned as the first text, when he has data.
   */
  trainFromTexts(prompt, files) {
    const list = (Array.isArray(files) ? files : []).filter(
      (file) =>
        file &&
        typeof file.name === "string" &&
        typeof file.content === "string" &&
        file.content.trim().length > 0,
    );

    const pairs = [];
    const texts = [];

    const promptText = String(prompt || "").trim();
    if (promptText && list.length > 0) texts.push(promptText);

    const fileNames = [];
    for (const file of list) {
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

    const knownWords = new Set();
    for (const token of vocab) {
      for (const piece of token.toLowerCase().split(/[^a-z0-9]+/)) {
        if (piece.length >= 2) knownWords.add(piece);
      }
    }

    this.state = {
      ready: list.length > 0,
      fileNames,
      pairs: pairEntries,
      sentences,
      wordIndex,
      order1,
      order2,
      vocab,
      knownWords,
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

  unknownWords(text) {
    const state = this.state;
    if (!state || !state.ready) return [];
    const known = state.knownWords;
    const raw = String(text || "").toLowerCase().match(/[a-z]+/g) || [];
    const out = [];
    const seen = new Set();
    for (const word of raw) {
      if (word.length < 2 || seen.has(word)) continue;
      if (known.has(word) || knownVariant(word, known)) continue;
      seen.add(word);
      out.push(word);
    }
    return out;
  }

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

    const unknown = this.unknownWords(input);
    const note = unknownNote(unknown);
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
      let trustworthy = true;
      if (unknown.length) {
        const unknownSet = new Set(unknown);
        const knownInput = new Set([...inWords].filter((w) => !unknownSet.has(w)));
        let shares = false;
        for (const w of bestPair.words) {
          if (knownInput.has(w) && !STOP_WORDS.has(w)) {
            shares = true;
            break;
          }
        }
        const allPairWordsKnown = [...bestPair.words].every((w) => knownInput.has(w));
        trustworthy = shares || allPairWordsKnown;
      }
      if (trustworthy) {
        return {
          reply: note + bestPair.answer,
          source: "qa",
          score: Number(bestPairScore.toFixed(3)),
          unknown,
        };
      }
      return {
        reply: `${note}I do not know how to answer that yet.`,
        source: "unknown-words",
        unknown,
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

    if (bestSentence && bestSentenceScore >= SENTENCE_THRESHOLD && !unknown.length) {
      const tokens = this.continueTokens(bestSentence.tokens, 18);
      return {
        reply: note + cleanReply(detokenize(tokens)),
        source: "memory",
        score: Number(bestSentenceScore.toFixed(3)),
        unknown,
      };
    }

    // Unknown words and no good match: say which words were not recognized.
    if (unknown.length) {
      return {
        reply: `${note}I do not know how to answer that yet.`,
        source: "unknown-words",
        unknown,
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
