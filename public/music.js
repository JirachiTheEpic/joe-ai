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

// Joe builds every song from scratch in the browser with random numbers. He
// does not pick tempos, step lengths, time signatures or titles from fixed
// lists. These small letter and note tables only build new words and names.
const NAME_START = [
  "b", "br", "ch", "d", "dr", "f", "fl", "g", "gl", "gr", "h", "j", "k", "kr",
  "l", "m", "n", "p", "pl", "pr", "qu", "r", "s", "sh", "sk", "sl", "sn", "st",
  "t", "th", "tr", "v", "w", "z", "zh",
];
const NAME_VOWEL = [
  "a", "e", "i", "o", "u", "ai", "ea", "ee", "ia", "oo", "ou", "y",
  "a", "e", "i", "o", "u",
];
const NAME_END = [
  "b", "ck", "d", "f", "g", "k", "l", "m", "n", "nd", "ng", "p", "r", "rk",
  "s", "sh", "st", "t", "th", "x", "z",
];
const NOTE_NAMES = ["A", "A#", "B", "C", "C#", "D", "D#", "E", "F", "F#", "G", "G#"];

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

function makeWord(rand) {
  const syllables = randInt(rand, 2, 4);
  let word = "";
  for (let i = 0; i < syllables; i += 1) {
    word += pick(rand, NAME_START) + pick(rand, NAME_VOWEL);
    if (rand() < 0.45 || i === syllables - 1) word += pick(rand, NAME_END);
  }
  return word.charAt(0).toUpperCase() + word.slice(1);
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
  const titleSuffix = pick(rand, [
    "",
    ` in ${pick(rand, NOTE_NAMES)} ${pick(rand, ["major", "minor", "flat", "sharp", "doom"])}`,
    ` (${randInt(rand, 120, 999)} BPM)`,
    ` Op. ${randInt(rand, 1, 99999)}`,
    ` (${pick(rand, ["Live", "Remix", "Unplugged", "Rushed", "Sloppy", "Fast", "Loud", "Broken"])})`,
  ]);
  const title = `${makeWord(rand)} ${makeWord(rand)}${titleSuffix}`;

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

  let bpm = Math.round(150 + rand() * 570); // 150 to 720 BPM: fast.
  tempoAt(0, bpm);
  timeSigAt(0, randInt(rand, 1, 15), randInt(rand, 0, 5));

  let tick = 0;
  let sec = 0;
  let step = 0;
  const targetSec = 12 + rand() * 12;
  const stepLimit = 400;

  while (sec < targetSec && step < stepLimit && notes.length < 360) {
    if (step > 0 && rand() < 0.3) {
      bpm = Math.round(100 + rand() * 680); // jumps from 100 to 780 BPM.
      tempoAt(tick, bpm);
    }
    if (rand() < 0.14) {
      timeSigAt(tick, randInt(rand, 1, 15), randInt(rand, 0, 5));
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

    // Steps are random real seconds, mostly very short so the song feels fast.
    const stepSec = 0.025 + Math.pow(rand(), 2.2) * 0.4;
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
          family: drum ? 0 : Math.min(15, program[ch] >> 3),
          variant: drum ? 0 : program[ch] & 7,
          program: drum ? 0 : program[ch],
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

// General MIDI has 16 instrument families (8 programs each): piano, bells,
// organ, guitar, bass, strings, ensemble, brass, reed, pipe, synth lead,
// synth pad, synth effects, ethnic, percussive and sound effects. Joe plays
// each family with a different Web Audio voice.
let sharedCtx = null;
let noiseBuffer = null;
let playback = null;
let periodicCache = new Map();

function getAudio() {
  if (sharedCtx) return sharedCtx;
  const Ctor = window.AudioContext || window.webkitAudioContext;
  if (!Ctor) return null;
  sharedCtx = new Ctor();
  periodicCache = new Map();
  return sharedCtx;
}

function pulseHarmonics(duty, count) {
  const out = [];
  for (let i = 1; i < count; i += 1) {
    out.push((2 / (i * Math.PI)) * Math.sin(Math.PI * i * duty));
  }
  return out;
}

function makePeriodic(ctx, key, harmonics) {
  if (periodicCache.has(key)) return periodicCache.get(key);
  let wave = null;
  if (typeof ctx.createPeriodicWave === "function") {
    const size = harmonics.length + 1;
    const real = new Float32Array(size);
    const imag = new Float32Array(size);
    harmonics.forEach((value, index) => {
      imag[index + 1] = value;
    });
    try {
      wave = ctx.createPeriodicWave(real, imag);
    } catch {
      wave = null;
    }
  }
  periodicCache.set(key, wave);
  return wave;
}

// Each General MIDI program gets its own mix: 16 families times 8 variants
// gives 128 instrument voices.
const EXTRA_WAVES = ["sine", "square", "sawtooth", "triangle"];
const FM_RATIOS = [0.5, 1, 1.41, 2, 3.5, 5.13, 7.13, 11.3];
const FM_INDEX = [1.2, 1.8, 2.4, 3.2, 4.2, 5.5, 7, 9.5];
const PULSE_DUTIES = [0.5, 0.38, 0.3, 0.25, 0.2, 0.15, 0.11, 0.07];
const ATTACK_SCALE = [0.5, 0.7, 0.85, 1, 1.3, 1.7, 2.2, 3];
const PLUCK_SCALE = [0.6, 0.75, 0.9, 1, 1.15, 1.3, 1.6, 2];

// Fast-decaying families cut their notes short, like a pluck or a hit.
function voiceShape(family) {
  switch (family) {
    case 0:
    case 3:
    case 13:
      return { pluck: 0.5, attack: 0.004 };
    case 1:
      return { pluck: 0.8, attack: 0.003 };
    case 14:
      return { pluck: 0.14, attack: 0.002 };
    case 15:
      return { pluck: 0.6, attack: 0.005 };
    case 5:
    case 11:
      return { attack: 0.09 };
    case 6:
      return { attack: 0.06 };
    case 7:
    case 9:
      return { attack: 0.03 };
    case 8:
      return { attack: 0.02 };
    default:
      return { attack: 0.006 };
  }
}

function scheduleVoice(ctx, dest, n, start, end, noise, push) {
  const family = Math.max(0, Math.min(15, n.family | 0));
  const variant = Math.max(0, Math.min(7, n.variant | 0));
  const shape = voiceShape(family);
  const attack = Math.max(0.002, shape.attack * ATTACK_SCALE[variant]);
  if (shape.pluck) end = Math.min(end, start + shape.pluck * PLUCK_SCALE[variant]);
  end = Math.max(end, start + 0.05);

  const freq = 440 * Math.pow(2, (n.note - 69) / 12);
  const peak = Math.max(0.03, (n.vel / 127) * 0.5);
  const extra = EXTRA_WAVES[variant % EXTRA_WAVES.length];
  const spread = 8 + variant * 4;
  const out = ctx.createGain();
  out.gain.setValueAtTime(0.0001, start);
  out.gain.linearRampToValueAtTime(peak, start + attack);
  out.gain.exponentialRampToValueAtTime(0.0001, end);
  out.connect(dest);
  push(out);

  const osc = (type, f, level = 1, detune = 0, vibrato = 0, vibratoRate = 5.5, wave = null) => {
    const node = ctx.createOscillator();
    if (wave && typeof node.setPeriodicWave === "function") node.setPeriodicWave(wave);
    else node.type = type;
    node.frequency.setValueAtTime(Math.max(1, f), start);
    node.detune.setValueAtTime((n.detune || 0) * 0.3 + detune, start);
    let target = node;
    if (level !== 1) {
      const g = ctx.createGain();
      g.gain.value = level;
      node.connect(g);
      target = g;
      push(g);
    }
    if (vibrato) {
      const lfo = ctx.createOscillator();
      lfo.type = "sine";
      lfo.frequency.setValueAtTime(vibratoRate, start);
      const depth = ctx.createGain();
      depth.gain.setValueAtTime(vibrato, start);
      lfo.connect(depth);
      depth.connect(node.detune);
      lfo.start(start);
      lfo.stop(end + 0.03);
      push(lfo, depth);
    }
    target.connect(out);
    node.start(start);
    node.stop(end + 0.03);
    push(node);
  };

  const fm = (ratio, index, level = 1) => {
    const carrier = ctx.createOscillator();
    carrier.type = "sine";
    carrier.frequency.setValueAtTime(Math.max(1, freq), start);
    const mod = ctx.createOscillator();
    mod.type = "sine";
    mod.frequency.setValueAtTime(Math.max(1, freq * ratio), start);
    const modGain = ctx.createGain();
    modGain.gain.setValueAtTime(freq * index, start);
    mod.connect(modGain);
    modGain.connect(carrier.frequency);
    let target = carrier;
    if (level !== 1) {
      const g = ctx.createGain();
      g.gain.value = level;
      carrier.connect(g);
      target = g;
      push(g);
    }
    target.connect(out);
    mod.start(start);
    mod.stop(end + 0.03);
    carrier.start(start);
    carrier.stop(end + 0.03);
    push(mod, modGain, carrier);
  };

  const noiseHit = (rate, level) => {
    if (!noise) return;
    const src = ctx.createBufferSource();
    src.buffer = noise;
    src.playbackRate.value = rate;
    const g = ctx.createGain();
    g.gain.value = level;
    src.connect(g);
    g.connect(out);
    src.start(start);
    src.stop(end + 0.03);
    push(src, g);
  };

  switch (family) {
    case 1: // Chromatic percussion: FM bells with a shifting ratio.
      fm(FM_RATIOS[variant], FM_INDEX[variant]);
      osc(extra, freq * 2, 0.12);
      break;
    case 2: { // Organ: stacked harmonics, shifted per variant.
      const base = [1, 0.7, 0.45, 0.55, 0.2, 0.3, 0.12, 0.2];
      const harm = base.map((amp, i) =>
        i === 0 ? 1 : base[(i + variant) % base.length] * (0.4 + variant * 0.1),
      );
      const organ = makePeriodic(ctx, `organ:${variant}`, harm);
      if (organ) osc("triangle", freq, 1, 0, 0, 0, organ);
      else osc("triangle", freq);
      osc(extra, freq * 2, 0.18);
      break;
    }
    case 3: // Guitar: plucked saw plus a second wave.
      osc("sawtooth", freq);
      osc(extra, freq * 2, 0.35, spread * 0.5);
      break;
    case 4: // Bass: square or saw with a sub sine and a soft layer.
      osc(variant % 2 ? "sawtooth" : "square", freq);
      osc("sine", freq / 2, 0.8);
      osc(extra, freq, 0.15, spread * 0.4);
      break;
    case 5: // Strings: vibrato saws and a soft extra wave.
      osc("sawtooth", freq, 1, 0, 10 + variant * 3);
      osc("sawtooth", freq, 0.5, spread * 0.5, 10 + variant * 3);
      osc(extra, freq, 0.2, -spread);
      break;
    case 6: // Ensemble: detuned saws with a wider spread per variant.
      osc("sawtooth", freq, 0.4, -spread);
      osc("sawtooth", freq, 0.4, 0);
      osc("sawtooth", freq, 0.4, spread);
      osc(extra, freq * 2, 0.15, spread * 0.5);
      break;
    case 7: // Brass: saw plus square with a wobble.
      osc("sawtooth", freq, 1, 0, 3 + variant * 2);
      osc("square", freq, 0.3, spread * 0.5);
      break;
    case 8: { // Reed: narrow pulse wave with vibrato.
      const duty = PULSE_DUTIES[variant];
      const reed = makePeriodic(ctx, `reed:${duty}`, pulseHarmonics(duty, 24));
      if (reed) osc("square", freq, 1, 0, 6 + variant * 3, 5.2, reed);
      else osc("square", freq, 1, 0, 6 + variant * 3);
      osc(extra, freq, 0.12, spread);
      break;
    }
    case 9: // Pipe: soft wave with wide vibrato and a breathy layer.
      osc("sine", freq, 1, 0, 12 + variant * 3, 4.8);
      osc(extra, freq, 0.22, spread * 0.4);
      break;
    case 10: { // Synth lead: very narrow pulse plus a detuned saw.
      const duty = PULSE_DUTIES[variant];
      const lead = makePeriodic(ctx, `lead:${duty}`, pulseHarmonics(duty, 24));
      if (lead) osc("square", freq, 1, -spread, 0, 0, lead);
      else osc("square", freq, 1, -spread);
      osc("sawtooth", freq, 0.3, spread);
      osc(extra, freq * 2, 0.12);
      break;
    }
    case 11: // Synth pad: detuned triangles, octave sine and a soft wave.
      osc("triangle", freq, 0.55, -spread);
      osc("triangle", freq, 0.55, spread);
      osc("sine", freq * 2, 0.2);
      osc(extra, freq, 0.15);
      break;
    case 12: // Synth effects: two FM stacks with odd ratios.
      fm(FM_RATIOS[variant], 2.5 + variant * 0.5);
      fm(1.41 + variant * 0.3, 1.5, 0.4);
      break;
    case 13: // Ethnic: bright pluck with an extra layer.
      osc("triangle", freq);
      osc(extra, freq * 2, 0.4, spread * 0.4);
      break;
    case 14: // Percussive: tiny blip with a noise hit.
      osc(variant % 2 ? "square" : extra, freq, 0.7);
      noiseHit(1.4 + variant * 0.4, 0.3 + variant * 0.03);
      break;
    case 15: // Sound effects: screaming FM plus noise.
      fm(FM_RATIOS[variant], 3 + variant);
      noiseHit(0.5 + (n.note / 127) * 1.5 + variant * 0.3, 0.4 + variant * 0.05);
      break;
    default: // 0 Piano: triangle with a quiet octave layer.
      osc("triangle", freq);
      osc(extra, freq * 2, 0.25, spread * 0.3);
      break;
  }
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
  const push = (...nodes) => {
    for (const node of nodes) sources.push(node);
  };
  const t0 = ctx.currentTime + 0.12;

  for (const n of song.notes) {
    const start = t0 + Math.max(0, n.sec);
    const end = start + Math.max(0.05, n.dur);

    if (n.drum) {
      const gain = ctx.createGain();
      const peak = Math.max(0.03, (n.vel / 127) * 0.55);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(peak, start + 0.006);
      gain.gain.exponentialRampToValueAtTime(0.0001, end);
      gain.connect(master);
      const src = ctx.createBufferSource();
      src.buffer = noiseBuffer;
      src.playbackRate.value = 0.35 + (n.note / 127) * 3.2;
      src.connect(gain);
      src.start(start);
      src.stop(end + 0.02);
      push(src, gain);
    } else {
      scheduleVoice(ctx, master, n, start, end, noiseBuffer, push);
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
