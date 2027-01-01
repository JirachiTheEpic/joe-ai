/**
 * Joe's music maker. Joe writes the worst music possible: random notes with
 * random lengths, random instruments, random tempos and random drums.
 *
 * All of it is real MIDI:
 *  - Joe builds a Standard MIDI File (.mid) in your browser.
 *  - Joe plays the same notes with Web Audio (no samples, no MP3).
 *  - You can download the .mid file and open it in any MIDI player.
 *
 * This file runs in the browser and in Node.js. It uses no outside code.
 */

const PPQ = 480;

const MELODIC_CHANNELS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 10, 11, 12, 13, 14, 15];
const WAVES = ["square", "sawtooth", "triangle", "sine"];
const BPM_SET = [24, 37, 53, 68, 79, 92, 103, 118, 131, 147, 166, 189, 214, 242, 277, 331, 360];
const STEP_SECONDS = [0.04, 0.06, 0.08, 0.11, 0.14, 0.17, 0.2, 0.25, 0.3, 0.36, 0.44, 0.55, 0.7, 0.85, 1];
const SIGNATURES = [1, 2, 3, 4, 5, 6, 7, 9, 11, 13, 15];

const TITLE_A = [
  "Wet", "Soggy", "Burnt", "Lumpy", "Sticky", "Broken", "Screaming", "Sad",
  "Haunted", "Sweaty", "Crunchy", "Melted", "Rusty", "Beige", "Desperate",
  "Moldy", "Suspicious", "Unpaid",
];
const TITLE_B = [
  "Toast", "Pigeon", "Lawnmower", "Gremlin", "Toaster", "Sock", "Puddle",
  "Raccoon", "Oven", "Dentist", "Mop", "Tax Form", "Potato", "Spoon",
  "Chainsaw", "Waffle", "Forklift", "Lizard",
];
const TITLE_C = [
  "in B Flat", "in D Minor", "in F# Major", "in C", "in G", "in E",
  "in A Flat", "in B", "in A", "in D", "(Live)", "(Remix)", "(Unplugged)",
  "Opus 1", "No. 7", "Suite",
];

const MUSIC_NOUN =
  /\b(?:music|song|songs|tune|tunes|melody|melodies|midi|jingle|anthem|track|tracks|beat|beats|album|symphony|noise)\b/;
const REQUEST_VERB =
  /\b(?:make|play|compose|write|create|generate|sing|hum|whistle|perform|produce|drop|burp|give|send|gimme)\b/;
const SOLO_MUSIC = /\b(?:sing|hum|whistle|compose|midi)\b/;

function hash(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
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

function pick(rand, list) {
  return list[Math.floor(rand() * list.length) % list.length];
}

function randInt(rand, min, max) {
  return min + Math.floor(rand() * (max - min + 1));
}

/* ---------- Chat commands ---------- */

export function parseStopMusicRequest(input) {
  const text = String(input || "").trim().toLowerCase().replace(/[’']/g, "'");
  if (!text) return false;
  if (!/\b(?:stop|shut|quiet|silence|off|kill|end|cease|enough)\b/.test(text)) return false;
  if (/\b(?:music|song|tune|midi|noise|that|it)\b/.test(text)) return true;
  return /^(?:please\s+|joe[\s,!]*)?(?:stop|shut up|be quiet|quiet|silence|enough)[\s.!]*$/.test(text);
}

export function parseMusicRequest(input) {
  const text = String(input || "").replace(/\s+/g, " ").trim();
  if (!text) return null;
  const low = text.toLowerCase().replace(/[’']/g, "'");

  const hasNoun = MUSIC_NOUN.test(low);
  const hasVerb = REQUEST_VERB.test(low);
  const solo = SOLO_MUSIC.test(low);
  if (!hasNoun && !solo) return null;

  const asksQuestion =
    /^(?:what|who|where|when|why|how|which|is|are|was|were|do|does|did|can|could|would|should|will)\b/.test(
      low,
    );
  if (asksQuestion && !hasVerb) return null;

  if (!hasVerb) {
    // A short bare command is fine: "music", "a song please", "midi now".
    if (/\b(?:like|love|hate|listen|listening|heard|hear|about|mean|means|definition|define)\b/.test(low)) {
      return null;
    }
    const filler = new Set([
      "please", "pls", "joe", "hey", "ok", "okay", "now", "just", "more", "again",
      "another", "a", "an", "the", "some", "me", "us", "one", "bad", "worst",
      "terrible", "awful", "horrible", "random", "new", "short", "quick", "for",
      "go", "gimme", "and", "really", "very", "i", "want", "wanna", "need", "let",
      "lets", "to", "you", "that", "this", "is", "it", "give", "send",
    ]);
    const words = low.split(/[^a-z]+/).filter(Boolean);
    const rest = words.filter((w) => !filler.has(w) && !MUSIC_NOUN.test(w));
    if (rest.length) return null;
  }

  return { prompt: text.slice(0, 80) };
}

/* ---------- MIDI file writer ---------- */

function vlq(value) {
  let v = value >>> 0;
  const out = [v & 0x7f];
  v >>>= 7;
  while (v > 0) {
    out.unshift((v & 0x7f) | 0x80);
    v >>>= 7;
  }
  return out;
}

/**
 * Write one terrible song. The same seed always gives the same notes, so a
 * song can be replayed or downloaded again from the chat history.
 * Returns { title, seed, bytes, notes, seconds, endTick }.
 */
export function composeSong(promptOrTitle, seedInput) {
  const prompt =
    String(promptOrTitle || "music").replace(/\s+/g, " ").trim().slice(0, 80) || "music";
  const seed = Number.isFinite(seedInput)
    ? seedInput >>> 0
    : (hash(prompt) ^ Math.floor(Math.random() * 0xffffffff)) >>> 0;
  const rand = mulberry32(seed);
  const title = `${pick(rand, TITLE_A)} ${pick(rand, TITLE_B)} ${pick(rand, TITLE_C)}`;

  const events = [];
  const notes = [];
  const pushEvent = (tick, order, bytes) => events.push({ tick, order, bytes });

  const tempoAt = (tick, bpm) => {
    const us = Math.max(1, Math.round(60000000 / bpm));
    pushEvent(tick, 0, [0xff, 0x51, 0x03, (us >> 16) & 0xff, (us >> 8) & 0xff, us & 0xff]);
  };
  const timeSigAt = (tick, numerator, denominatorPower) => {
    pushEvent(tick, 0, [0xff, 0x58, 0x04, numerator & 0x7f, denominatorPower & 0x7f, 24, 8]);
  };

  // Track name.
  const nameBytes = [];
  for (let i = 0; i < title.length && nameBytes.length < 60; i += 1) {
    nameBytes.push(title.charCodeAt(i) & 0x7f);
  }
  pushEvent(0, 0, [0xff, 0x03, nameBytes.length, ...nameBytes]);

  // Random instrument on every melodic channel.
  const program = new Array(16).fill(0);
  for (const ch of MELODIC_CHANNELS) {
    program[ch] = randInt(rand, 0, 127);
    pushEvent(0, 2, [0xc0 | ch, program[ch]]);
  }

  let bpm = pick(rand, BPM_SET);
  tempoAt(0, bpm);
  timeSigAt(0, pick(rand, SIGNATURES), pick(rand, [0, 1, 2, 3, 4, 5]));

  let tick = 0;
  let sec = 0;
  let step = 0;
  const targetSec = 18 + rand() * 16;
  const stepLimit = 320;

  while (sec < targetSec && step < stepLimit) {
    if (step > 0 && rand() < 0.24) {
      bpm = pick(rand, BPM_SET);
      tempoAt(tick, bpm);
    }
    if (rand() < 0.12) {
      timeSigAt(tick, pick(rand, SIGNATURES), pick(rand, [1, 2, 3, 4, 5]));
    }
    if (rand() < 0.3) {
      const ch = pick(rand, MELODIC_CHANNELS);
      const prog = randInt(rand, 0, 127);
      program[ch] = prog;
      pushEvent(tick, 2, [0xc0 | ch, prog]);
    }
    if (rand() < 0.22) {
      const ch = randInt(rand, 0, 15);
      const controller = randInt(rand, 0, 119);
      pushEvent(tick, 2, [0xb0 | ch, controller, randInt(rand, 0, 127)]);
    }
    if (rand() < 0.28) {
      const ch = pick(rand, MELODIC_CHANNELS);
      const bend = randInt(rand, 0, 16383);
      pushEvent(tick, 2, [0xe0 | ch, bend & 0x7f, (bend >> 7) & 0x7f]);
    }

    // Steps have a real time length, so even a 24 BPM song has many notes.
    const stepSec = pick(rand, STEP_SECONDS);
    const stepTicks = Math.max(6, Math.round(((stepSec * bpm) / 60) * PPQ));

    if (rand() >= 0.14) {
      const roll = rand();
      let count = 1;
      if (roll > 0.94) count = randInt(rand, 4, 7);
      else if (roll > 0.82) count = 3;
      else if (roll > 0.6) count = 2;

      for (let i = 0; i < count; i += 1) {
        const drum = rand() < 0.13;
        const ch = drum ? 9 : pick(rand, MELODIC_CHANNELS);
        const note = drum ? randInt(rand, 27, 87) : randInt(rand, 0, 127);
        const vel = randInt(rand, drum ? 44 : 24, 127);
        const sloppy = rand() < 0.35 ? randInt(rand, 0, 60) : 0;
        const startTick = tick + sloppy;
        const lengthSec = Math.max(0.04, stepSec * (0.3 + rand() * 0.95));
        const lengthTicks = Math.max(6, Math.round(((lengthSec * bpm) / 60) * PPQ));
        const startSec = sec + ((sloppy / PPQ) * 60) / bpm;

        pushEvent(startTick, 3, [0x90 | ch, note, vel]);
        pushEvent(startTick + lengthTicks, 1, [0x80 | ch, note, 0]);
        notes.push({
          sec: startSec,
          dur: lengthSec,
          note,
          vel,
          drum,
          wave: WAVES[(program[ch] + ch) % WAVES.length],
          detune: drum ? 0 : randInt(rand, -70, 70),
        });
      }
    }

    tick += stepTicks;
    sec += stepSec;
    step += 1;
  }

  let maxTick = tick + PPQ;
  for (const event of events) {
    if (event.tick > maxTick) maxTick = event.tick;
  }
  const endTick = maxTick + 4;
  pushEvent(endTick, 0, [0xff, 0x2f, 0x00]);

  // Sort by time. Meta events and note-offs go before note-ons at the same tick.
  const sorted = events.slice().sort((a, b) => a.tick - b.tick || a.order - b.order);
  const track = [];
  let lastTick = 0;
  for (const event of sorted) {
    track.push(...vlq(event.tick - lastTick), ...event.bytes);
    lastTick = event.tick;
  }

  const header = [
    0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, // MThd, length 6
    0, 0, // format 0 (one track)
    0, 1, // one track
    (PPQ >> 8) & 0xff, PPQ & 0xff, // ticks per quarter note
    0x4d, 0x54, 0x72, 0x6b, // MTrk
    (track.length >> 24) & 0xff,
    (track.length >> 16) & 0xff,
    (track.length >> 8) & 0xff,
    track.length & 0xff,
  ];
  const bytes = new Uint8Array(header.length + track.length);
  bytes.set(header, 0);
  bytes.set(track, header.length);

  return { title, seed, bytes, notes, seconds: sec, endTick };
}

export function songFileName(title) {
  const slug =
    String(title || "song")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60) || "song";
  return `joe-${slug}.mid`;
}

/* ---------- Browser playback (Web Audio, no samples) ---------- */

let sharedCtx = null;
let noiseBuffer = null;
let playback = null;

function getAudio() {
  if (sharedCtx) return sharedCtx;
  const Ctor = window.AudioContext || window.webkitAudioContext;
  if (!Ctor) return null;
  sharedCtx = new Ctor();
  return sharedCtx;
}

export function playSong(song) {
  if (typeof window === "undefined" || !song || !Array.isArray(song.notes)) return false;
  stopMusic();
  const ctx = getAudio();
  if (!ctx) return false;
  if (ctx.state === "suspended") {
    try {
      ctx.resume().catch(() => {});
    } catch {
      /* The browser may block sound. The download still works. */
    }
  }

  if (!noiseBuffer) {
    const length = Math.max(1, Math.floor(ctx.sampleRate * 0.4));
    noiseBuffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) data[i] = Math.random() * 2 - 1;
  }

  const master = ctx.createGain();
  master.gain.value = 0.14;
  master.connect(ctx.destination);

  const sources = [];
  const t0 = ctx.currentTime + 0.12;

  for (const n of song.notes) {
    const start = t0 + Math.max(0, n.sec);
    const end = start + Math.max(0.05, n.dur);
    const gain = ctx.createGain();
    const peak = Math.max(0.03, (n.vel / 127) * 0.55);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(peak, start + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, end);
    gain.connect(master);

    if (n.drum) {
      const src = ctx.createBufferSource();
      src.buffer = noiseBuffer;
      src.playbackRate.value = 0.35 + (n.note / 127) * 3.2;
      src.connect(gain);
      src.start(start);
      src.stop(end + 0.02);
      sources.push(src, gain);
    } else {
      const osc = ctx.createOscillator();
      osc.type = WAVES.includes(n.wave) ? n.wave : "square";
      osc.frequency.setValueAtTime(440 * Math.pow(2, (n.note - 69) / 12), start);
      osc.detune.setValueAtTime(n.detune || 0, start);
      osc.connect(gain);
      osc.start(start);
      osc.stop(end + 0.02);
      sources.push(osc, gain);
    }
  }

  const timeout = setTimeout(() => {
    if (playback && playback.master === master) stopMusic();
  }, (song.seconds + 1.5) * 1000);
  playback = { master, sources, timeout };
  return true;
}

export function stopMusic() {
  const cur = playback;
  if (!cur) return;
  playback = null;
  clearTimeout(cur.timeout);
  for (const node of cur.sources) {
    try {
      if (typeof node.stop === "function") node.stop(0);
    } catch {
      /* The node already stopped. */
    }
    try {
      node.disconnect();
    } catch {
      /* The node is already gone. */
    }
  }
  try {
    cur.master.disconnect();
  } catch {
    /* The master is already gone. */
  }
}
