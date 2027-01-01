import { NeuralJoe } from "./neural.js";
import { parseDrawRequest, drawPicture } from "./art.js";
import {
  composeSong,
  parseMusicRequest,
  parseStopMusicRequest,
  playSong,
  songFileName,
  stopMusic,
} from "./music.js";

const STORAGE_KEY = "joe-ai-chat-neural-v1";

const els = {
  chat: document.getElementById("chat"),
  messages: document.getElementById("messages"),
  empty: document.getElementById("emptyState"),
  input: document.getElementById("input"),
  composer: document.getElementById("composer"),
  send: document.getElementById("send"),
  newChat: document.getElementById("newChat"),
  notice: document.getElementById("notice"),
  statusDot: document.getElementById("statusDot"),
  statusText: document.getElementById("statusText"),
  footnote: document.getElementById("footnote"),
  chips: document.getElementById("chips"),
};

let messages = loadHistory();
let busy = false;
let joe = null;

/* ---------- History ---------- */

function loadHistory() {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
    if (!Array.isArray(raw)) return [];
    return raw
      .filter(
        (m) =>
          m &&
          (m.role === "user" || m.role === "assistant") &&
          typeof m.content === "string" &&
          m.content.trim(),
      )
      .map((m) => {
        const kept = { role: m.role, content: m.content };
        if (
          typeof m.image === "string" &&
          m.image.startsWith("<svg") &&
          m.image.length < 200000
        ) {
          kept.image = m.image;
          kept.alt = typeof m.alt === "string" ? m.alt.slice(0, 200) : "";
        }
        if (
          m.music &&
          typeof m.music === "object" &&
          typeof m.music.title === "string" &&
          Number.isFinite(Number(m.music.seed))
        ) {
          kept.music = {
            title: m.music.title.slice(0, 80),
            seed: Number(m.music.seed) >>> 0,
          };
        }
        return kept;
      })
      .slice(-60);
  } catch {
    return [];
  }
}

function saveHistory() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(messages.slice(-60)));
  } catch {
    /* Storage can be full or blocked. The chat still works. */
  }
}

/* ---------- Safe message formatting ---------- */

function escapeHtml(text) {
  return String(text).replace(/[&<>"']/g, (ch) => {
    return {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    }[ch];
  });
}

function formatInline(escaped) {
  const codes = [];
  let out = escaped.replace(/`([^`\n]+)`/g, (_, code) => {
    codes.push(code);
    return `\u0000${codes.length - 1}\u0000`;
  });

  out = out.replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>");
  out = out.replace(
    /(^|[\s(])\*([^*\n]+)\*(?=[\s).,!?:;]|$)/g,
    "$1<em>$2</em>",
  );
  out = out.replace(
    /\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g,
    '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>',
  );
  out = out.replace(/\u0000(\d+)\u0000/g, (_, i) => {
    return `<code>${codes[Number(i)]}</code>`;
  });

  return out;
}

function formatMessage(text) {
  const parts = String(text).split(/```/);
  let html = "";

  parts.forEach((part, index) => {
    if (index % 2 === 1) {
      const code = part.replace(/^[a-zA-Z0-9_+-]*\n/, "").replace(/\n$/, "");
      html += `<pre><code>${escapeHtml(code)}</code></pre>`;
      return;
    }

    const escaped = escapeHtml(part).trim();
    if (!escaped) return;

    html += escaped
      .split(/\n{2,}/)
      .map((para) => `<p>${formatInline(para).replace(/\n/g, "<br>")}</p>`)
      .join("");
  });

  return html || `<p>${escapeHtml(text)}</p>`;
}

/* ---------- Rendering ---------- */

function makeAvatar() {
  const avatar = document.createElement("div");
  avatar.className = "avatar small";
  avatar.setAttribute("aria-hidden", "true");
  const img = document.createElement("img");
  img.src = "favicon.svg";
  img.alt = "";
  img.width = 28;
  img.height = 28;
  avatar.appendChild(img);
  return avatar;
}

function messageRow(role, content, image, alt, music, index) {
  const row = document.createElement("div");
  row.className = `row ${role}`;

  if (role === "assistant") row.appendChild(makeAvatar());

  const bubble = document.createElement("div");
  bubble.className = "bubble";
  bubble.innerHTML = formatMessage(content);

  // Pictures come only from our own painter (public/art.js).
  if (typeof image === "string" && image.startsWith("<svg")) {
    const art = document.createElement("div");
    art.className = "art";
    art.setAttribute("role", "img");
    art.setAttribute("aria-label", alt || "Joe's drawing");
    art.innerHTML = image;
    bubble.prepend(art);
  }

  // Joe's MIDI songs have a small player and a .mid download.
  if (music && typeof music === "object") {
    const tune = document.createElement("div");
    tune.className = "tune";

    const makeButton = (action, label) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "tune-btn";
      button.dataset.musicAction = action;
      button.dataset.msgIndex = String(index);
      button.textContent = label;
      return button;
    };

    const tag = document.createElement("span");
    tag.className = "tune-tag";
    tag.textContent = "MIDI file";

    tune.append(
      makeButton("play", "Play"),
      makeButton("stop", "Stop"),
      makeButton("download", "Download .mid"),
      tag,
    );
    bubble.appendChild(tune);
  }

  row.appendChild(bubble);

  return row;
}

function scrollToBottom() {
  els.chat.scrollTop = els.chat.scrollHeight;
}

function render() {
  els.messages.replaceChildren();
  els.empty.hidden = messages.length > 0;

  const frag = document.createDocumentFragment();
  messages.forEach((m, index) => {
    frag.appendChild(messageRow(m.role, m.content, m.image, m.alt, m.music, index));
  });
  els.messages.appendChild(frag);
  scrollToBottom();
}

function showTyping() {
  const row = document.createElement("div");
  row.className = "row assistant";
  row.id = "typingRow";
  row.appendChild(makeAvatar());

  const bubble = document.createElement("div");
  bubble.className = "bubble typing-bubble";
  bubble.setAttribute("aria-label", "Joe is typing");
  for (let i = 0; i < 3; i += 1) {
    const pulse = document.createElement("span");
    pulse.className = "pulse";
    bubble.appendChild(pulse);
  }
  row.appendChild(bubble);

  els.empty.hidden = true;
  els.messages.appendChild(row);
  scrollToBottom();
}

function hideTyping() {
  document.getElementById("typingRow")?.remove();
}

function showError(text) {
  const row = document.createElement("div");
  row.className = "row assistant";

  const bubble = document.createElement("div");
  bubble.className = "bubble error-bubble";
  bubble.textContent = text;

  row.appendChild(bubble);
  els.empty.hidden = true;
  els.messages.appendChild(row);
  scrollToBottom();

  els.notice.textContent = text;
  els.notice.hidden = false;
}

function applyInfo(info) {
  const ready = Boolean(info?.ready);
  els.statusDot.classList.toggle("online", ready);
  els.statusText.textContent = ready
    ? "Online · neural network"
    : "Waiting for training data";

  if (ready) {
    const fileCount = Number(info.files) || 0;
    const pairCount = Number(info.pairs) || 0;
    const wordCount = Number(info.words) || 0;
    els.notice.hidden = true;
    const epochs = Number(info.epochs) || 0;
    const loss = info.loss;
    els.footnote.textContent = `Joe (neural) trained a neural network in your browser on ${fileCount} file${
      fileCount === 1 ? "" : "s"
    } from training-data/: ${pairCount} Q/A pair${
      pairCount === 1 ? "" : "s"
    }, ${wordCount} words, ${epochs} training rounds${
      loss !== undefined ? `, final loss ${loss}` : ""
    }. He learns only from that data and can be wrong.`;
  } else {
    els.footnote.textContent =
      "Joe is a local AI. He knows only what is in the training-data folder.";
    els.notice.textContent =
      "Joe has no training data yet. Add .txt, .md or .json files to the training-data folder. Joe learns from them on your next message.";
    els.notice.hidden = false;
  }
}

/* ---------- Joe runs in the browser ---------- */

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function downloadSong(song) {
  const blob = new Blob([song.bytes], { type: "audio/midi" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = songFileName(song.title);
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function loadTrainingData() {
  // On a normal host, try the local Node server first so new files in
  // training-data/ work right away without a rebuild.
  const isGitHubPages = window.location.hostname.endsWith("github.io");
  if (!isGitHubPages) {
    try {
      const res = await fetch("../api/training", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        if (data && Array.isArray(data.files)) return data;
      }
    } catch {
      /* No local server. Use the bundled training data below. */
    }
  }

  // Static site (GitHub Pages): the build put the training data in training-data.js.
  const bundle = await import("./training-data.js");
  return {
    prompt: typeof bundle.prompt === "string" ? bundle.prompt : "",
    files: Array.isArray(bundle.files) ? bundle.files : [],
  };
}

async function initJoe() {
  setBusy(true);
  try {
    const data = await loadTrainingData();
    els.statusText.textContent = "Training neural network…";
    await sleep(30);
    const core = new NeuralJoe();
    core.trainFromTexts(data.prompt || "", data.files || []);
    joe = core;
    applyInfo(joe.info());
  } catch (error) {
    joe = null;
    applyInfo({ ready: false });
    showError("Joe could not load his training data. Reload the page and try again.");
  } finally {
    setBusy(false);
  }
}

/* ---------- Sending ---------- */

function setBusy(value) {
  busy = value;
  els.send.disabled = value;
  els.input.disabled = value;
}

function autoGrow() {
  els.input.style.height = "auto";
  els.input.style.height = `${Math.min(els.input.scrollHeight, 160)}px`;
}

async function sendMessage(text) {
  const content = text.trim();
  if (!content || busy) return;

  setBusy(true);
  els.notice.hidden = true;

  messages.push({ role: "user", content });
  saveHistory();
  render();

  els.input.value = "";
  autoGrow();
  showTyping();

  try {
    await sleep(350);

    const drawReq = parseDrawRequest(content);
    if (drawReq) {
      const art = drawPicture(drawReq.prompt);
      const idea = drawReq.prompt === "something silly" ? "something silly" : `"${drawReq.prompt}"`;
      const hasKrys = Array.isArray(art.keys) && art.keys.includes("krys");
      const reply = art.known
        ? hasKrys
          ? `Here is your picture of ${art.title}. I put Krys in the scene. The Krys art is the one you gave me; the rest is drawn by me with code.`
          : `Here is your picture of ${art.title}. I drew it myself with code, right here in your browser.`
        : `I do not know how to draw ${idea} yet, so here is a silly doodle of it. Ask me to draw Tow Mater, Krys, a lion, an elephant, a panda, a giraffe plushie, a rocket or a cat.`;

      hideTyping();
      messages.push({
        role: "assistant",
        content: reply,
        image: art.svg,
        alt: `Joe's drawing of ${drawReq.prompt}`,
      });
      saveHistory();
      render();
      return;
    }

    if (parseStopMusicRequest(content)) {
      stopMusic();
      hideTyping();
      messages.push({ role: "assistant", content: "Okay. I stopped the music." });
      saveHistory();
      render();
      return;
    }

    const musicReq = parseMusicRequest(content);
    if (musicReq) {
      stopMusic();
      const song = composeSong(musicReq.prompt);
      const reply = `Here is my new song: "${song.title}". It is the worst music ever made. Every note is random. It is all MIDI, so you can download the .mid file and play it in any MIDI player.`;
      hideTyping();
      messages.push({
        role: "assistant",
        content: reply,
        music: { title: song.title, seed: song.seed },
      });
      saveHistory();
      render();
      playSong(song);
      return;
    }

    if (!joe) throw new Error("Joe is still loading. Wait a second and try again.");

    const result = joe.reply(content);
    const reply = typeof result?.reply === "string" ? result.reply.trim() : "";
    if (!reply) throw new Error("Joe sent an empty answer.");

    hideTyping();
    messages.push({ role: "assistant", content: reply });
    saveHistory();
    render();
  } catch (error) {
    hideTyping();
    showError(error?.message || "Joe could not answer. Try again.");
  } finally {
    setBusy(false);
    els.input.focus();
  }
}

/* ---------- Events ---------- */

els.composer.addEventListener("submit", (event) => {
  event.preventDefault();
  sendMessage(els.input.value);
});

els.input.addEventListener("input", autoGrow);

els.input.addEventListener("keydown", (event) => {
  if (event.key === "Enter" && !event.shiftKey && !event.isComposing) {
    event.preventDefault();
    sendMessage(els.input.value);
  }
});

els.newChat.addEventListener("click", () => {
  if (busy) return;
  messages = [];
  saveHistory();
  render();
  els.input.focus();
});

els.chips.addEventListener("click", (event) => {
  const chip = event.target.closest(".chip");
  if (!chip) return;
  sendMessage(chip.textContent);
});

els.messages.addEventListener("click", (event) => {
  const button = event.target.closest("[data-music-action]");
  if (!button) return;
  const m = messages[Number(button.dataset.msgIndex)];
  if (!m || !m.music) return;
  if (button.dataset.musicAction === "stop") {
    stopMusic();
    return;
  }
  const song = composeSong(m.music.title, m.music.seed);
  if (button.dataset.musicAction === "play") {
    playSong(song);
  } else if (button.dataset.musicAction === "download") {
    downloadSong(song);
  }
});

/* ---------- Start ---------- */

render();
autoGrow();
initJoe();
