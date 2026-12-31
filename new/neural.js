/**
 * Neural Joe is a small neural network that runs in the browser.
 * It learns from the same training files as Joe.
 *
 * How it works:
 *  1. Text becomes a bag of word (and question bigram) embeddings.
 *  2. The mean embedding goes through one hidden layer with tanh.
 *  3. The output is a unit vector (an embedding of the text).
 *  4. Training pulls each question vector toward its answer vector and
 *     pushes it away from random other answers (softmax over cosine scores).
 *  5. At reply time, the network encodes the user text and picks the
 *     answer vector with the highest cosine score.
 * The old keyword matcher in joe.js is the fallback for low scores.
 */
import { JoeModelCore, NO_DATA_MESSAGE } from "./joe.js";

const DIM = 24;
const HID = 48;
const EPOCHS = 3;
const NEG = 2;
const LR = 0.12;
const TEMP = 0.12;
const MAX_WORDS = 160000;
const MAX_VOCAB = 350000;

const SCORE_THRESHOLD = 0.42;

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

function stripUnknownNote(text) {
  return String(text).replace(
    /^I do not recognize (?:the word "[^"]+"|these words: (?:\"[^\"]+\"(?:, | and )?)+)\. /,
    "",
  );
}
const NEURAL_WEIGHT = 0.55;
const LEXICAL_WEIGHT = 0.45;

/* Lexical helpers (word and character bigram overlap, like joe.js). */

const STOP_WORDS = new Set([
  "a", "an", "the", "is", "are", "am", "was", "were", "be", "been", "being",
  "to", "of", "and", "or", "in", "on", "at", "it", "this", "that", "these",
  "those", "i", "you", "he", "she", "we", "they", "me", "him", "her", "us",
  "them", "my", "your", "his", "its", "our", "their", "do", "does", "did",
  "so", "as", "but", "if", "then", "than", "too", "very", "can", "could",
  "would", "should", "will", "just", "about", "for", "with", "from", "by",
  "have", "has", "had", "not", "no", "yes", "please", "tell", "say", "said",
  "know", "think", "want", "like", "get", "got", "make", "some", "any", "all",
  "one", "what", "who", "how", "when", "where", "why", "which", "there", "here",
  "now", "out", "up", "down",
]);

function contentSet(norm) {
  const set = new Set();
  for (const w of norm.split(" ")) {
    if (w && !STOP_WORDS.has(w)) set.add(w);
  }
  return set;
}

function normalize(text) {
  return String(text)
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[\u2019']/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function bigramSet(compact) {
  const set = new Set();
  for (let i = 0; i < compact.length - 1; i += 1) set.add(compact.slice(i, i + 2));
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

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function words(text) {
  const found = String(text).toLowerCase().match(/[a-z0-9]+/g);
  if (!found) return [];
  const out = [];
  for (let w of found) {
    if (w.length > 20) w = w.slice(0, 20);
    if (w.length > 3 && w.endsWith("s") && !w.endsWith("ss")) w = w.slice(0, -1);
    out.push(w);
  }
  return out;
}

const Q_RE = /^(?:q|question|user)\s*:\s*(.*)$/i;
const A_RE = /^(?:a|answer|assistant|joe)\s*:\s*(.*)$/i;

function parsePairs(files) {
  const pairs = [];
  for (const file of files) {
    const lines = String(file.content || "").replace(/\r\n?/g, "\n").split("\n");
    let question = null;
    let answer = [];
    let inAnswer = false;

    const flush = () => {
      if (question && answer.length) {
        const text = answer.join("\n").trim();
        if (text) pairs.push({ question: question.trim(), answer: text });
      }
      question = null;
      answer = [];
      inAnswer = false;
    };

    for (const raw of lines) {
      const line = raw.trim();
      const q = Q_RE.exec(line);
      const a = A_RE.exec(line);
      if (q) {
        flush();
        question = q[1];
        continue;
      }
      if (a && question) {
        if (inAnswer) {
          flush();
          continue;
        }
        inAnswer = true;
        if (a[1]) answer.push(a[1]);
        continue;
      }
      if (!line) {
        if (inAnswer) flush();
        continue;
      }
      if (inAnswer && question) answer.push(line);
    }
    flush();
  }
  return pairs;
}

/* Scratch buffers (the network runs one calculation at a time). */
const dZBuf = new Float32Array(HID);
const dXBuf = new Float32Array(DIM);

function encodeIds(ids, net, ctx, out) {
  const { E, W, b } = net;
  const x = ctx.x;
  const t = ctx.t;
  const idf = net.idf;
  let sum = 0;
  for (const id of ids) sum += idf[id];
  ctx.sum = sum;
  x.fill(0);
  for (const id of ids) {
    const w = idf[id] / sum;
    const base = id * DIM;
    for (let d = 0; d < DIM; d += 1) x[d] += w * E[base + d];
  }

  for (let h = 0; h < HID; h += 1) {
    let z = b[h];
    const wb = h * DIM;
    for (let d = 0; d < DIM; d += 1) z += W[wb + d] * x[d];
    t[h] = Math.tanh(z);
  }
  let norm = 0;
  for (let h = 0; h < HID; h += 1) norm += t[h] * t[h];
  norm = Math.sqrt(norm) + 1e-8;
  ctx.norm = norm;
  for (let h = 0; h < HID; h += 1) out[h] = t[h] / norm;
}

function backwardIds(ids, net, ctx, out, gradOut, lr) {
  const { E, W, b } = net;
  const t = ctx.t;
  const x = ctx.x;
  const norm = ctx.norm;

  let uDot = 0;
  for (let h = 0; h < HID; h += 1) uDot += gradOut[h] * out[h];
  for (let h = 0; h < HID; h += 1) {
    const dT = (gradOut[h] - out[h] * uDot) / norm;
    dZBuf[h] = dT * (1 - t[h] * t[h]);
  }

  dXBuf.fill(0);
  for (let d = 0; d < DIM; d += 1) {
    let g = 0;
    for (let h = 0; h < HID; h += 1) g += W[h * DIM + d] * dZBuf[h];
    dXBuf[d] = g;
  }

  for (let h = 0; h < HID; h += 1) {
    const dz = dZBuf[h];
    if (dz === 0) continue;
    b[h] -= lr * dz;
    const wb = h * DIM;
    for (let d = 0; d < DIM; d += 1) W[wb + d] -= lr * dz * x[d];
  }

  const idf = net.idf;
  for (const id of ids) {
    const scale = (lr * idf[id]) / ctx.sum;
    const base = id * DIM;
    for (let d = 0; d < DIM; d += 1) E[base + d] -= scale * dXBuf[d];
  }
}

function makeCtx() {
  return { x: new Float32Array(DIM), t: new Float32Array(HID), norm: 1, sum: 1 };
}

export class NeuralJoe {
  constructor() {
    this.state = null;
  }

  features(tokens) {
    const vocab = this.vocab;
    const seen = new Set();
    const out = [];
    for (let i = 0; i < tokens.length; i += 1) {
      const id = vocab.get(tokens[i]);
      if (id !== undefined && !seen.has(id)) {
        seen.add(id);
        out.push(id);
      }
      if (i + 1 < tokens.length) {
        const bid = vocab.get(`^${tokens[i]}_${tokens[i + 1]}`);
        if (bid !== undefined && !seen.has(bid)) {
          seen.add(bid);
          out.push(bid);
        }
      }
    }
    if (!out.length) out.push(0);
    return out;
  }

  trainFromTexts(prompt, files) {
    const list = (Array.isArray(files) ? files : []).filter(
      (f) => f && typeof f.name === "string" && typeof f.content === "string" && f.content.trim(),
    );
    const pairs = parsePairs(list);
    const chars = list.reduce((sum, f) => sum + f.content.length, 0);
    const fileNames = list.map((f) => f.name);

    // Vocabulary: common words, plus bigrams seen in questions.
    const freq = new Map();
    for (const pair of pairs) {
      for (const w of words(pair.question)) freq.set(w, (freq.get(w) || 0) + 1);
      for (const w of words(pair.answer)) freq.set(w, (freq.get(w) || 0) + 1);
    }
    const sorted = [...freq.entries()].sort((a, b) => b[1] - a[1]);
    const vocab = new Map();
    let next = 1;
    for (const [w] of sorted) {
      if (next >= MAX_WORDS) break;
      vocab.set(w, next);
      next += 1;
    }
    for (const pair of pairs) {
      const qw = words(pair.question);
      for (let i = 0; i + 1 < qw.length; i += 1) {
        const key = `^${qw[i]}_${qw[i + 1]}`;
        if (next < MAX_VOCAB && !vocab.has(key)) {
          vocab.set(key, next);
          next += 1;
        }
      }
    }
    this.vocab = vocab;
    const vocabSize = next; // ids 0..next-1, 0 is UNK
    const wordCount = freq.size;

    // Random start (seeded so Joe behaves the same every load).
    const rng = mulberry32(20261230);
    const randn = () => {
      const u = Math.max(rng(), 1e-9);
      const v = rng();
      return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
    };

    const qFeats = pairs.map((p) => this.features(words(p.question)));
    const aFeats = pairs.map((p) => this.features(words(p.answer)));
    const n = pairs.length;

    // Lexical index for each question (used together with neural scores).
    const lexIndex = pairs.map((p) => {
      const wordsSet = contentSet(normalize(p.question));
      const compact = [...wordsSet].join("");
      return {
        words: wordsSet,
        compact,
        bigrams: bigramSet(compact),
      };
    });

    // Inverse document frequency: rare words count more than common words.
    const df = new Float32Array(vocabSize);
    for (const ids of [...qFeats, ...aFeats]) {
      for (const id of new Set(ids)) df[id] += 1;
    }
    const idf = new Float32Array(vocabSize);
    for (let id = 0; id < vocabSize; id += 1) {
      idf[id] = id === 0 ? 1 : Math.log((2 * n + 1) / (df[id] + 1)) + 0.5;
    }

    const net = {
      E: new Float32Array(vocabSize * DIM),
      W: new Float32Array(HID * DIM),
      b: new Float32Array(HID),
      idf,
    };
    for (let i = 0; i < net.E.length; i += 1) net.E[i] = randn() * 0.3;
    for (let i = 0; i < net.W.length; i += 1) net.W[i] = randn() * 0.25;

    let loss = 0;
    let epochsRun = 0;
    if (n > 0) {
      const u = new Float32Array(HID);
      const uCtx = makeCtx();
      const cand = [];
      for (let k = 0; k < NEG + 1; k += 1) {
        cand.push({ v: new Float32Array(HID), ctx: makeCtx(), feats: null });
      }
      const gradU = new Float32Array(HID);
      const gradV = [];
      for (let k = 0; k < NEG + 1; k += 1) gradV.push(new Float32Array(HID));
      const probs = new Float32Array(NEG + 1);

      for (let epoch = 0; epoch < EPOCHS; epoch += 1) {
        epochsRun = epoch + 1;
        const lr = LR * (1 - 0.75 * (epoch / EPOCHS));
        const order = Array.from({ length: n }, (_, i) => i);
        for (let i = n - 1; i > 0; i -= 1) {
          const j = (rng() * (i + 1)) | 0;
          [order[i], order[j]] = [order[j], order[i]];
        }

        let epochLoss = 0;
        for (const idx of order) {
          // Dropout on the question features (keeps at least one feature).
          const qIds = qFeats[idx].filter((_, i) => i === 0 || rng() > 0.25);
          encodeIds(qIds, net, uCtx, u);
          let mass = 0;

          for (let k = 0; k < NEG + 1; k += 1) {
            let pick = idx;
            if (k > 0) {
              while (pick === idx) pick = (rng() * n) | 0;
            }
            cand[k].feats = aFeats[pick];
            encodeIds(cand[k].feats, net, cand[k].ctx, cand[k].v);
            let dot = 0;
            for (let h = 0; h < HID; h += 1) dot += u[h] * cand[k].v[h];
            probs[k] = dot / TEMP;
            mass += Math.exp(probs[k]);
          }

          let maxLogit = probs[0];
          for (let k = 0; k < NEG + 1; k += 1) {
            if (probs[k] > maxLogit) maxLogit = probs[k];
          }
          let zsum = 0;
          for (let k = 0; k < NEG + 1; k += 1) {
            probs[k] = Math.exp(probs[k] - maxLogit);
            zsum += probs[k];
          }
          for (let k = 0; k < NEG + 1; k += 1) probs[k] /= zsum;
          epochLoss += -Math.log(Math.max(probs[0], 1e-12));

          gradU.fill(0);
          for (let k = 0; k < NEG + 1; k += 1) {
            const coef = (probs[k] - (k === 0 ? 1 : 0)) / TEMP;
            const gv = gradV[k];
            for (let h = 0; h < HID; h += 1) {
              gradU[h] += cand[k].v[h] * coef;
              gv[h] = u[h] * coef;
            }
          }
          backwardIds(qIds, net, uCtx, u, gradU, lr);
          for (let k = 0; k < NEG + 1; k += 1) {
            backwardIds(cand[k].feats, net, cand[k].ctx, cand[k].v, gradV[k], lr);
          }
        }
        loss = epochLoss / n;
      }
    }

    // Precompute answer vectors.
    const answerVecs = [];
    if (n > 0) {
      const ctx = makeCtx();
      for (let i = 0; i < n; i += 1) {
        const v = new Float32Array(HID);
        encodeIds(aFeats[i], net, ctx, v);
        answerVecs.push(v);
      }
    }

    // Fallback: the original keyword model in joe.js.
    this.fallback = new JoeModelCore();
    try {
      this.fallback.trainFromTexts(prompt, list);
    } catch {
      this.fallback = null;
    }

    const params = vocabSize * DIM + HID * DIM + HID;
    const knownWords = new Set();
    for (const key of vocab.keys()) {
      if (!key.startsWith("^")) knownWords.add(key);
    }
    this.state = {
      ready: n > 0,
      fileNames,
      pairs,
      chars,
      words: wordCount,
      knownWords,
      answerVecs,
      lexIndex,
      net,
      epochs: epochsRun,
      loss,
      params,
    };
  }

  info() {
    const state = this.state;
    if (!state) {
      return { ready: false, files: 0, pairs: 0, words: 0, chars: 0 };
    }
    return {
      ready: state.ready,
      files: state.fileNames.length,
      fileList: state.fileNames,
      pairs: state.pairs.length,
      words: state.words,
      chars: state.chars,
      epochs: state.epochs,
      loss: Number(state.loss.toFixed(3)),
      params: state.params,
    };
  }

  unknownWords(text) {
    const state = this.state;
    if (!state || !state.ready) return [];
    const known = state.knownWords;
    const raw = String(text || "").toLowerCase().match(/[a-z]+/g) || [];
    const out = [];
    const seen = new Set();
    for (const word of raw) {
      if (word.length < 2 || seen.has(word)) continue;
      const stem = word.length > 3 && word.endsWith("s") && !word.endsWith("ss") ? word.slice(0, -1) : word;
      if (known.has(word) || known.has(stem)) continue;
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

    const unknown = this.unknownWords(input);
    const note = unknownNote(unknown);

    const ids = this.features(words(input));
    if (ids.length === 1 && ids[0] === 0) {
      return {
        reply: `${note}I do not know what that means yet. Ask me about something in my training data, like Tow Mater, Krys, popcorn or an animal.`,
        source: "unknown",
        unknown,
      };
    }
    const u = new Float32Array(HID);
    encodeIds(ids, state.net, makeCtx(), u);

    const inWords = contentSet(normalize(input));
    const inCompact = [...inWords].join("");
    const inBigrams = bigramSet(inCompact);

    let best = -1;
    let bestScore = -2;
    let bestNeural = 0;
    for (let i = 0; i < state.answerVecs.length; i += 1) {
      const v = state.answerVecs[i];
      let neural = 0;
      for (let h = 0; h < HID; h += 1) neural += u[h] * v[h];

      const lex = state.lexIndex[i];
      let lexScore = 0.62 * diceSets(inBigrams, lex.bigrams) + 0.38 * jaccard(inWords, lex.words);
      if (inWords.size && lex.words.size) {
        const [small, large] = inWords.size <= lex.words.size ? [inWords, lex.words] : [lex.words, inWords];
        let allIn = true;
        for (const w of small) {
          if (!large.has(w)) {
            allIn = false;
            break;
          }
        }
        if (allIn && inWords.size <= lex.words.size) lexScore += 0.25;
        else if (inCompact.length >= 4 && inCompact.length <= lex.compact.length && lex.compact.includes(inCompact)) lexScore += 0.2;
      }
      if (lexScore > 1) lexScore = 1;

      const combined = NEURAL_WEIGHT * neural + LEXICAL_WEIGHT * lexScore;
      if (combined > bestScore) {
        bestScore = combined;
        bestNeural = neural;
        best = i;
      }
    }

    const old = this.fallback ? this.fallback.reply(input) : null;
    const oldReply = old && typeof old.reply === "string" && old.reply.trim() ? old : null;

    // If the keyword matcher is very sure about an exact question, trust it.
    if (oldReply && oldReply.source === "qa" && oldReply.score >= 0.9 && bestScore < 0.75) {
      return {
        reply: note + stripUnknownNote(oldReply.reply),
        source: "keywords",
        score: oldReply.score,
        unknown,
      };
    }

    // With unknown words, only answer when the network is very sure.
    if (best >= 0 && bestScore >= (unknown.length ? 0.85 : SCORE_THRESHOLD)) {
      return {
        reply: note + state.pairs[best].answer,
        source: "neural",
        score: Number(bestScore.toFixed(3)),
        cosine: Number(bestNeural.toFixed(3)),
        unknown,
      };
    }

    if (unknown.length) {
      return {
        reply: `${note}I do not know how to answer that yet.`,
        source: "unknown-words",
        score: Number(bestScore.toFixed(3)),
        unknown,
      };
    }

    if (oldReply) {
      return { reply: oldReply.reply, source: `fallback:${oldReply.source || "old"}` };
    }
    return {
      reply: "I am not sure about that yet. Tell me more, or teach me in the training-data folder.",
      source: "unsure",
      score: Number(bestScore.toFixed(3)),
    };
  }
}
