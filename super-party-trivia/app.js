// ============================================================================
// SUPER PARTY TRIVIA: TABLERO & MINIJUEGOS — MOTOR DEL JUEGO EN TIEMPO REAL
// Firebase SDK v10.14.1 modular (CDN) · Realtime Database · Auth anónima
// Nodo raíz: triviaRooms/${roomPin}
// ============================================================================

import { initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import { getAuth, signInAnonymously, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import {
  getDatabase, ref, set, get, update, remove, onValue, onChildAdded, off, push, onDisconnect
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-database.js";

// ---------------------------------------------------------------------------
// 1. CONFIGURACIÓN DIRECTA DE FIREBASE (texto plano, con databaseURL explícita)
// ---------------------------------------------------------------------------
const firebaseConfig = {
  apiKey: "AIzaSyD5MpR1xeQ_ZeUOa7O2khEcttbJJNWbgE8",
  authDomain: "oca-trivia.firebaseapp.com",
  databaseURL: "https://oca-trivia-default-rtdb.firebaseio.com",
  projectId: "oca-trivia",
  storageBucket: "oca-trivia.firebasestorage.app",
  messagingSenderId: "784744544448",
  appId: "1:784744544448:web:a7fe673e4a04c1f0be5525"
};

function validateFirebaseConfig(cfg) {
  const required = ["apiKey", "authDomain", "databaseURL", "projectId", "appId"];
  const placeholders = /(TU_|YOUR_|REEMPLAZA|REPLACE|xxx|XXXX|<|>|example|changeme|\.\.\.)/i;
  const problems = [];
  required.forEach((key) => {
    const val = cfg[key];
    if (!val || typeof val !== "string" || !val.trim()) problems.push(`Falta "${key}"`);
    else if (placeholders.test(val)) problems.push(`"${key}" tiene un valor de relleno`);
  });
  if (cfg.databaseURL && !/^https:\/\/.+\.(firebaseio\.com|firebasedatabase\.app)\/?$/.test(cfg.databaseURL)) {
    problems.push(`"databaseURL" no parece una URL de Realtime Database`);
  }
  return problems;
}

// ---------------------------------------------------------------------------
// 2. CONSTANTES DEL JUEGO
// ---------------------------------------------------------------------------
const ROOT = "triviaRooms";
const GOAL = 40;
const QUESTION_TIME_MS = 20000;
const STEAL_TIME_MS = 15000;
const STEP_DELAY_MS = 270;

const AVATARS = ["🦁", "🦊", "🐼", "🐸", "🦄", "🦖", "🐙", "🤖", "👽", "🐶", "🐯", "🐵", "🦉", "🐧", "🦈", "🐉"];

const LEVELS = {
  preescolar: { label: "Preescolar", icon: "🧸" },
  primaria: { label: "Primaria", icon: "🎒" },
  secundaria: { label: "Secundaria", icon: "📘" },
  preparatoria: { label: "Preparatoria", icon: "🎓" },
  universidad: { label: "Universidad", icon: "🏛️" },
  maestria: { label: "Maestría", icon: "🧠" }
};

const TILES = {
  steal: [6, 13, 21, 29, 35],
  star: [4, 11, 18, 26, 33],
  pipe: [5, 10, 16, 24],
  trap: [8, 15, 23, 31, 38],
  box: [3, 9, 17, 25, 32]
};
const TILE_META = {
  start: { icon: "🏁", cls: "tile-start", name: "Salida" },
  goal: { icon: "🏆", cls: "tile-goal", name: "Castillo Meta" },
  steal: { icon: "🏴‍☠️", cls: "tile-steal", name: "Casilla Pirata" },
  star: { icon: "⭐", cls: "tile-star", name: "Casilla Estrella" },
  pipe: { icon: "🟢", cls: "tile-pipe", name: "Tubería Warp" },
  trap: { icon: "🍌", cls: "tile-trap", name: "Trampa" },
  box: { icon: "🎁", cls: "tile-box", name: "Bloque Sorpresa" },
  normal: { icon: "", cls: "", name: "" }
};

const ITEMS = {
  shield: { icon: "🛡️", name: "Escudo Anti-Robo", desc: "Te protege automáticamente del próximo robo o congelamiento." },
  double: { icon: "🎲", name: "Dado Doble x2", desc: "Tu próxima respuesta correcta avanza el doble." },
  freeze: { icon: "❄️", name: "Congelar Rival", desc: "Un rival retrocede 2 casillas." }
};

const MINIGAMES = {
  mash: { emoji: "👊", title: "¡Machaca el Botón!", desc: "Toca el botón gigante la mayor cantidad de veces en 10 segundos.", duration: 10, better: "high", physical: false, unit: "toques" },
  words: { emoji: "🔤", title: "Cazador de Palabras", desc: "Escribe todas las palabras que puedas que empiecen con la letra indicada (15 s).", duration: 15, better: "high", physical: false, unit: "palabras" },
  reflex: { emoji: "⚡", title: "Reflejos de Rayo", desc: "Toca la pantalla en cuanto cambie de ROJO a VERDE. ¡Si te adelantas, quedas fuera!", duration: 12, better: "low", physical: false, unit: "ms" },
  clock: { emoji: "⏱️", title: "Reloj Mental", desc: "Inicia el cronómetro oculto y detenlo lo más cerca posible de 7.00 segundos.", duration: 20, better: "low", physical: false, unit: "ms de diferencia" },
  jump: { emoji: "🦘", title: "¡A Brincar!", desc: "Da 15 saltos en la sala y toca LISTO en tu celular. ¡Los más rápidos ganan!", duration: 20, better: "low", physical: true, unit: "ms" },
  color: { emoji: "🎨", title: "Busca el Color / Pose Estatua", desc: "Cumple el reto físico que aparece en la pantalla y toca LISTO.", duration: 20, better: "low", physical: true, unit: "ms" }
};
const WORD_LETTERS = ["A", "B", "C", "D", "E", "F", "G", "L", "M", "N", "P", "R", "S", "T"];
const PHYSICAL_CHALLENGES = [
  "🔴 Encuentra algo ROJO y tócalo",
  "🔵 Encuentra algo AZUL y tócalo",
  "🟡 Encuentra algo AMARILLO y tócalo",
  "🟢 Encuentra algo VERDE y tócalo",
  "🦩 Pose de estatua: flamenco en un pie",
  "🦸 Pose de estatua: superhéroe volando",
  "🧘 Pose de estatua: árbol de yoga",
  "🤖 Pose de estatua: robot congelado",
  "👟 Trae un zapato que no sea tuyo",
  "🥄 Encuentra una cuchara",
  "📖 Encuentra un libro",
  "🧸 Encuentra un juguete o peluche"
];
const MG_PRIZES = [3, 2, 1];

// ---------------------------------------------------------------------------
// 3. ESTADO GLOBAL
// ---------------------------------------------------------------------------
const $ = (id) => document.getElementById(id);

const S = {
  app: null, auth: null, db: null,
  uid: null,
  role: null,            // 'host' | 'player'
  pin: null,
  serverOffset: 0,
  soundOn: localStorage.getItem("spt_sound") !== "off",
  theme: localStorage.getItem("spt_theme") || "day",
  room: null,            // snapshot completo de state (host y jugador)
  state: null,
  players: {},
  listeners: [],         // funciones para desuscribirse
  selectedAvatar: AVATARS[0],
  boardCols: 0
};

const H = {               // memoria exclusiva del anfitrión
  round: 0,
  phase: "lobby",
  nextAction: null,       // 'minigame' | 'award' | 'question'
  usedQ: {},              // nivel -> Set(índices usados)
  assign: {},             // uid -> { level, idx }
  answers: {},
  stealChoices: {},
  mgSubs: {},
  mgRanking: [],
  mgDQ: new Set(),
  displayPos: {},
  busy: false,
  itemQueue: [],
  timerId: null,
  stealTimeout: null,
  questionClosed: false,
  mgClosed: false,
  lastMg: null,
  winner: null,
  log: [],
  wipeArmed: false
};

const P = {               // memoria exclusiva del jugador
  renderedKey: null,
  answeredRound: 0,
  stealDoneRound: 0,
  mgDoneId: null,
  mgId: null,
  assign: null,
  timerId: null,
  mgTimers: [],
  freezePicking: false,
  pendingItem: null,      // { item, count } mientras el tablero procesa el ítem
  shownAt: 0
};

const bank = () => window.QUESTIONS || [];
const serverNow = () => Date.now() + S.serverOffset;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const roomPath = (sub = "") => `${ROOT}/${S.pin}${sub ? "/" + sub : ""}`;
const rref = (sub = "") => ref(S.db, roomPath(sub));

function escapeHtml(str) {
  return String(str == null ? "" : str).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

function tileType(n) {
  if (n === 1) return "start";
  if (n === GOAL) return "goal";
  for (const type of Object.keys(TILES)) if (TILES[type].includes(n)) return type;
  return "normal";
}

function randInt(min, max) { return Math.floor(Math.random() * (max - min + 1)) + min; }
function pickRandom(arr) { return arr[Math.floor(Math.random() * arr.length)]; }
function shuffle(arr) {
  const copy = arr.slice();
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}
function fmtClock(ms) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}
function playerList() {
  return Object.entries(S.players || {}).map(([uid, p]) => ({ uid, ...p }))
    .sort((a, b) => (a.joinedAt || 0) - (b.joinedAt || 0));
}
function activePlayers() { return playerList().filter((p) => p.online !== false); }
function normalizeWord(w) {
  return String(w || "").trim().toLowerCase().normalize("NFD").replace(/[̀-́̈]/g, "").normalize("NFC");
}

// ---------------------------------------------------------------------------
// 4. SONIDOS ARCADE (Web Audio API, sin archivos externos)
// ---------------------------------------------------------------------------
const SFX = {
  ctx: null,
  ensure() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      this.ctx = new AC();
    }
    if (this.ctx.state === "suspended") this.ctx.resume();
    return this.ctx;
  },
  tone(freq, dur = 0.12, type = "square", when = 0, vol = 0.12, slideTo = null) {
    if (!S.soundOn) return;
    const ctx = this.ensure();
    if (!ctx) return;
    const t0 = ctx.currentTime + when;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    gain.gain.setValueAtTime(vol, t0);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain).connect(ctx.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  },
  hop() { this.tone(520, 0.09, "square", 0, 0.08, 880); },
  coin() { this.tone(988, 0.08, "square", 0, 0.1); this.tone(1319, 0.22, "square", 0.08, 0.1); },
  spring() { this.tone(180, 0.35, "sawtooth", 0, 0.1, 720); this.tone(720, 0.25, "triangle", 0.3, 0.08, 220); },
  alarm() { for (let i = 0; i < 6; i++) this.tone(i % 2 ? 660 : 880, 0.14, "square", i * 0.16, 0.1); },
  steal() { this.tone(900, 0.12, "sawtooth", 0, 0.1, 300); this.tone(600, 0.18, "sawtooth", 0.14, 0.1, 150); },
  fanfare() {
    const notes = [523, 659, 784, 1047, 784, 1047];
    notes.forEach((f, i) => this.tone(f, i === notes.length - 1 ? 0.6 : 0.16, "square", i * 0.16, 0.12));
  },
  wrong() { this.tone(200, 0.25, "sawtooth", 0, 0.1, 120); },
  tick() { this.tone(1200, 0.03, "square", 0, 0.05); },
  warp() { this.tone(200, 0.5, "triangle", 0, 0.12, 1600); },
  item() { [880, 1175, 1568].forEach((f, i) => this.tone(f, 0.1, "triangle", i * 0.07, 0.1)); },
  star() { [784, 988, 1175, 1568].forEach((f, i) => this.tone(f, 0.12, "square", i * 0.08, 0.1)); },
  freeze() { this.tone(1800, 0.4, "sine", 0, 0.08, 400); },
  click() { this.tone(700, 0.04, "square", 0, 0.06); }
};

// ---------------------------------------------------------------------------
// 5. UTILIDADES DE INTERFAZ
// ---------------------------------------------------------------------------
const VIEWS = ["view-landing", "view-mobile-join", "view-board-lobby", "view-mobile-lobby-wait", "view-board-game", "view-mobile-game", "view-podium"];
const MOB_STEPS = ["mob-step-question", "mob-step-wait", "mob-step-steal", "mob-step-minigame"];

function showView(id) {
  VIEWS.forEach((v) => {
    const el = $(v);
    if (!el) return;
    el.classList.toggle("hidden", v !== id);
    el.classList.toggle("active", v === id);
  });
  $("top-hud").classList.toggle("hidden", id === "view-landing");
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function showMobStep(id) {
  MOB_STEPS.forEach((s) => $(s).classList.toggle("hidden", s !== id));
}

let toastTimer = null;
function toast(msg, ms = 2800) {
  const el = $("app-toast");
  el.textContent = msg;
  el.classList.remove("hidden");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.add("hidden"), ms);
}

async function announce(text, ms = 1800) {
  const wrap = $("big-announce");
  $("big-announce-text").textContent = text;
  wrap.classList.remove("hidden");
  await sleep(ms);
  wrap.classList.add("hidden");
}

function showAlert(msg) {
  const el = $("fb-config-alert");
  el.innerHTML = msg;
  el.classList.remove("hidden");
}

function applyTheme() {
  document.body.classList.toggle("theme-night", S.theme === "night");
  document.body.classList.toggle("theme-day", S.theme !== "night");
  $("btn-theme-toggle").textContent = S.theme === "night" ? "☀️" : "🌙";
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute("content", S.theme === "night" ? "#0F172A" : "#0284C7");
}
function toggleTheme() {
  S.theme = S.theme === "night" ? "day" : "night";
  localStorage.setItem("spt_theme", S.theme);
  applyTheme();
  SFX.click();
}
function applySoundIcon() { $("btn-sound-toggle").textContent = S.soundOn ? "🔊" : "🔇"; }
function toggleSound() {
  S.soundOn = !S.soundOn;
  localStorage.setItem("spt_sound", S.soundOn ? "on" : "off");
  applySoundIcon();
  if (S.soundOn) SFX.coin();
}

function setPinLabels(pin) {
  $("hud-room-pin").textContent = `SALA: ${pin || "----"}`;
  $("board-pin-label").textContent = `SALA: ${pin || "----"}`;
}

function celebrate() {
  if (typeof window.confetti !== "function") return;
  const end = Date.now() + 2500;
  (function frame() {
    window.confetti({ particleCount: 6, angle: 60, spread: 70, origin: { x: 0 } });
    window.confetti({ particleCount: 6, angle: 120, spread: 70, origin: { x: 1 } });
    if (Date.now() < end) requestAnimationFrame(frame);
  })();
  window.confetti({ particleCount: 180, spread: 100, origin: { y: 0.6 } });
}

function clearListeners() {
  S.listeners.forEach((fn) => { try { fn(); } catch (e) { /* noop */ } });
  S.listeners = [];
}
function listen(dbRef, cb, kind = "value") {
  const unsub = kind === "child_added" ? onChildAdded(dbRef, cb) : onValue(dbRef, cb);
  S.listeners.push(unsub);
  return unsub;
}

// ---------------------------------------------------------------------------
// 6. TABLERO SERPENTINO DE 40 CASILLAS
// ---------------------------------------------------------------------------
function currentBoardCols() {
  return window.matchMedia("(min-width: 700px)").matches ? 8 : 5;
}

function buildBoard() {
  const grid = $("game-board-grid");
  const cols = currentBoardCols();
  S.boardCols = cols;
  grid.innerHTML = "";
  for (let n = 1; n <= GOAL; n++) {
    const i = n - 1;
    const row = Math.floor(i / cols);
    const colInRow = i % cols;
    const col = row % 2 === 0 ? colInRow : cols - 1 - colInRow;
    const type = tileType(n);
    const meta = TILE_META[type];
    const tile = document.createElement("div");
    tile.className = `board-tile ${meta.cls}`;
    tile.id = `tile-${n}`;
    tile.style.gridRow = String(row + 1);
    tile.style.gridColumn = String(col + 1);
    tile.title = meta.name || `Casilla ${n}`;
    const label = n === 1 ? "SALIDA" : n === GOAL ? "META" : String(n);
    tile.innerHTML = `
      <div class="tile-head"><span class="tile-num">${label}</span><span class="tile-icon">${meta.icon}</span></div>
      <div class="tile-tokens" id="tokens-${n}"></div>`;
    grid.appendChild(tile);
  }
  renderTokens();
}

function displayPosOf(uid, p) {
  if (S.role === "host" && H.displayPos[uid] != null) return H.displayPos[uid];
  return Math.min(GOAL, Math.max(1, p.pos || 1));
}

function renderTokens() {
  if (!$("tokens-1")) return;
  const byTile = {};
  playerList().forEach((p) => {
    const pos = displayPosOf(p.uid, p);
    (byTile[pos] = byTile[pos] || []).push(p);
  });
  for (let n = 1; n <= GOAL; n++) {
    const box = $(`tokens-${n}`);
    if (!box) continue;
    const list = byTile[n] || [];
    box.className = "tile-tokens" + (list.length > 8 ? " crowd-3" : list.length > 4 ? " crowd-2" : "");
    const maxShown = 12;
    const shown = list.slice(0, list.length > maxShown ? maxShown - 1 : maxShown);
    let html = shown.map((p) => `<span class="pawn-token" id="pawn-${p.uid}" title="${escapeHtml(p.name)}">${p.avatar || "🙂"}</span>`).join("");
    if (list.length > shown.length) html += `<span class="pawn-more">+${list.length - shown.length}</span>`;
    box.innerHTML = html;
  }
}

function bounceToken(uid) {
  const el = $(`pawn-${uid}`);
  if (!el) return;
  el.classList.remove("hopping");
  void el.offsetWidth;
  el.classList.add("hopping");
}

function flashTile(n) {
  const t = $(`tile-${n}`);
  if (!t) return;
  t.classList.remove("tile-flash");
  void t.offsetWidth;
  t.classList.add("tile-flash");
}

function renderLeaderboard() {
  const box = $("board-leaderboard");
  if (!box) return;
  const list = playerList().sort((a, b) => (displayPosOf(b.uid, b) - displayPosOf(a.uid, a)) || ((b.stars || 0) - (a.stars || 0)));
  box.innerHTML = list.map((p, i) => {
    const items = p.items || {};
    const inv = Object.keys(ITEMS).map((k) => (items[k] > 0 ? `${ITEMS[k].icon}${items[k] > 1 ? "×" + items[k] : ""}` : "")).join(" ");
    const dbl = p.doubleActive ? " 🎲x2" : "";
    return `<div class="lb-row ${i === 0 ? "first" : ""}${p.online === false ? " offline" : ""}">
      <span>${i + 1}. ${p.avatar} ${escapeHtml(p.name)} <small class="text-muted">${LEVELS[p.level] ? LEVELS[p.level].icon : ""}</small></span>
      <span>📍${displayPosOf(p.uid, p)} · ⭐${p.stars || 0} ${inv}${dbl}</span>
    </div>`;
  }).join("") || `<p class="text-muted">Aún no hay jugadores.</p>`;
}

// ---------------------------------------------------------------------------
// 7. PORTADA Y REGISTRO EN CELULAR
// ---------------------------------------------------------------------------
function buildAvatarPicker() {
  const grid = $("avatar-picker-grid");
  grid.innerHTML = "";
  AVATARS.forEach((a) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "avatar-btn" + (a === S.selectedAvatar ? " selected" : "");
    b.textContent = a;
    b.addEventListener("click", () => {
      S.selectedAvatar = a;
      grid.querySelectorAll(".avatar-btn").forEach((x) => x.classList.toggle("selected", x.textContent === a));
      SFX.click();
    });
    grid.appendChild(b);
  });
}

function openJoinView(prefillPin) {
  const saved = JSON.parse(localStorage.getItem("spt_profile") || "{}");
  if (prefillPin) $("input-pin").value = prefillPin;
  else if (saved.pin) $("input-pin").value = saved.pin;
  if (saved.name) $("input-name").value = saved.name;
  if (saved.avatar && AVATARS.includes(saved.avatar)) S.selectedAvatar = saved.avatar;
  buildAvatarPicker();
  showView("view-mobile-join");
}

async function submitJoin() {
  if (!S.uid) { toast("Conectando con el servidor… intenta en un segundo."); return; }
  const pin = $("input-pin").value.replace(/\D/g, "").slice(0, 4);
  const name = $("input-name").value.trim().slice(0, 16);
  if (pin.length !== 4) { toast("El código de sala tiene 4 dígitos."); return; }
  if (!name) { toast("Escribe tu nombre o apodo."); return; }
  const btn = $("btn-submit-join");
  btn.disabled = true;
  try {
    const snap = await get(ref(S.db, `${ROOT}/${pin}/meta`));
    if (!snap.exists()) { toast("Esa sala no existe. Revisa el código en la TV."); return; }
    S.pin = pin;
    const existing = await get(rref(`players/${S.uid}`));
    const base = existing.exists() ? existing.val() : { pos: 1, stars: 0, items: { shield: 0, double: 0, freeze: 0 }, doubleActive: false, joinedAt: Date.now() };
    await set(rref(`players/${S.uid}`), { ...base, name, avatar: S.selectedAvatar, online: true });
    localStorage.setItem("spt_profile", JSON.stringify({ pin, name, avatar: S.selectedAvatar }));
    SFX.coin();
    enterAsPlayer();
  } catch (err) {
    console.error(err);
    toast("No se pudo entrar: " + (err.code || err.message));
  } finally {
    btn.disabled = false;
  }
}

// ---------------------------------------------------------------------------
// 8. ANFITRIÓN: CREAR SALA Y LOBBY
// ---------------------------------------------------------------------------
async function generateFreePin() {
  for (let attempt = 0; attempt < 25; attempt++) {
    const pin = String(randInt(1000, 9999));
    const snap = await get(ref(S.db, `${ROOT}/${pin}/meta`));
    if (!snap.exists()) return pin;
    const meta = snap.val();
    if (meta.createdAt && Date.now() - meta.createdAt > 1000 * 60 * 60 * 12) {
      await remove(ref(S.db, `${ROOT}/${pin}`));
      return pin;
    }
  }
  throw new Error("No se encontró un PIN libre");
}

async function openBoard() {
  if (!S.uid) { toast("Conectando con el servidor… intenta en un segundo."); return; }
  $("btn-open-board").disabled = true;
  try {
    S.role = "host";
    const savedPin = localStorage.getItem("spt_host_pin");
    let resumed = false;
    if (savedPin) {
      const snap = await get(ref(S.db, `${ROOT}/${savedPin}/meta`));
      if (snap.exists() && snap.val().hostUid === S.uid && snap.val().status !== "finished") {
        S.pin = savedPin;
        resumed = true;
      }
    }
    if (!resumed) {
      S.pin = await generateFreePin();
      await set(ref(S.db, `${ROOT}/${S.pin}`), {
        meta: { hostUid: S.uid, createdAt: Date.now(), status: "lobby", app: "super-party-trivia" },
        state: { phase: "lobby", round: 0 }
      });
      localStorage.setItem("spt_host_pin", S.pin);
    }
    setPinLabels(S.pin);
    renderQr();
    hostSubscribe();
    if (resumed) await hostResume();
    else { H.phase = "lobby"; showView("view-board-lobby"); }
  } catch (err) {
    console.error(err);
    S.role = null;
    toast("No se pudo crear la sala: " + (err.code || err.message));
  } finally {
    $("btn-open-board").disabled = false;
  }
}

function renderQr() {
  const url = `${location.origin}${location.pathname}?sala=${S.pin}`;
  $("board-share-url").textContent = url;
  const box = $("qr-container");
  box.innerHTML = "";
  if (typeof window.QRCode === "function") {
    new window.QRCode(box, { text: url, width: 230, height: 230, colorDark: "#1E1B18", colorLight: "#FFFFFF", correctLevel: window.QRCode.CorrectLevel.M });
  } else {
    box.innerHTML = `<p class="text-muted">No cargó el generador de QR. Entra a:<br><strong>${escapeHtml(url)}</strong></p>`;
  }
}

function renderLobby() {
  const list = playerList();
  $("lobby-count").textContent = String(list.length);
  $("lobby-roster").innerHTML = list.map((p) => `
    <div class="roster-chip${p.online === false ? " offline" : ""}">
      <span class="chip-avatar">${p.avatar}</span>${escapeHtml(p.name)}
      <span class="chip-level">${LEVELS[p.level] ? LEVELS[p.level].icon + " " + LEVELS[p.level].label : ""}</span>
    </div>`).join("") || `<p class="text-muted">Esperando jugadores… escaneen el QR 📱</p>`;
  $("btn-start-game").disabled = list.length === 0;
}

function hostSubscribe() {
  clearListeners();
  let knownCount = 0;
  listen(rref("players"), (snap) => {
    S.players = snap.val() || {};
    const count = Object.keys(S.players).length;
    if (count > knownCount && H.phase === "lobby") SFX.coin();
    knownCount = count;
    if (H.phase === "lobby") renderLobby();
    renderTokens();
    renderLeaderboard();
    if (H.phase === "question") { renderQuestionFeed(); checkAllAnswered(); }
    if (H.phase === "minigame") { renderMinigameFeed(); checkAllMgSubmitted(); }
  });
  listen(rref("answers"), (snap) => {
    const all = snap.val() || {};
    H.answers = all[H.round] || {};
    if (H.phase === "question") { renderQuestionFeed(); checkAllAnswered(); }
  });
  listen(rref("steal"), (snap) => {
    H.stealChoices = snap.val() || {};
  });
  listen(rref("mg"), (snap) => {
    const all = snap.val() || {};
    H.mgSubs = all[H.round] || {};
    if (H.phase === "minigame") { renderMinigameFeed(); checkAllMgSubmitted(); }
  });
  listen(rref("itemUse"), (snap) => {
    const use = snap.val();
    if (!use) return;
    H.itemQueue.push({ key: snap.key, ...use });
    processItemQueue();
  }, "child_added");
}

// ---------------------------------------------------------------------------
// 9. ANFITRIÓN: CONTROL DE FASES Y TEMPORIZADOR
// ---------------------------------------------------------------------------
async function writeState(patch) {
  S.state = { ...(S.state || {}), ...patch };
  await update(rref("state"), patch);
}

function setBoardHeader(tag, title) {
  $("board-phase-tag").textContent = tag;
  $("board-status-title").textContent = title;
}

function setNextControls(visible, label = "➡️ Continuar") {
  $("board-next-controls").classList.toggle("hidden", !visible);
  $("btn-board-next-step").textContent = label;
  $("btn-board-next-step").disabled = false;
  H.wipeArmed = false;
  $("btn-board-wipe").textContent = "🛑 Terminar y Limpiar";
}

function startHostTimer(endsAt, onEnd, calm = false) {
  stopHostTimer();
  const el = $("board-timer");
  el.classList.toggle("calm", calm);
  let lastSec = null;
  H.timerId = setInterval(() => {
    const left = endsAt - serverNow();
    el.textContent = fmtClock(left);
    const sec = Math.ceil(left / 1000);
    el.classList.toggle("urgent", left > 0 && left <= 5000);
    if (sec !== lastSec && left > 0 && left <= 5000) SFX.tick();
    lastSec = sec;
    if (left <= 0) { stopHostTimer(); onEnd(); }
  }, 200);
}
function stopHostTimer() {
  if (H.timerId) clearInterval(H.timerId);
  H.timerId = null;
  $("board-timer").classList.remove("urgent");
  $("board-timer").textContent = "--:--";
}

function hostLog(text, reset = false) {
  if (reset) H.log = [];
  H.log.push(text);
  const feed = $("board-live-feed");
  let logBox = $("feed-log");
  if (!logBox || reset) {
    feed.innerHTML = `<div class="feed-log" id="feed-log"></div>`;
    logBox = $("feed-log");
    logBox.innerHTML = H.log.slice(0, -1).map((t) => `<div class="feed-line">${t}</div>`).join("");
  }
  const line = document.createElement("div");
  line.className = "feed-line";
  line.innerHTML = text;
  logBox.appendChild(line);
  logBox.scrollTop = logBox.scrollHeight;
}

async function startGame() {
  if (playerList().length === 0) return;
  SFX.fanfare();
  H.round = 0;
  H.winner = null;
  H.displayPos = {};
  await update(rref("meta"), { status: "playing" });
  buildBoard();
  renderLeaderboard();
  showView("view-board-game");
  await announce("🏁 ¡Que comience la fiesta!", 1600);
  await startQuestionRound();
}

// ---------------------------------------------------------------------------
// 10. ANFITRIÓN: RONDA DE TRIVIA (20 s, pregunta por nivel de cada jugador)
// ---------------------------------------------------------------------------
function pickQuestionIndex() {
  const list = bank();
  if (!list.length) return -1;
  if (!H.usedQ.all) H.usedQ.all = new Set();
  if (H.usedQ.all.size >= list.length) H.usedQ.all.clear();
  let idx;
  do { idx = Math.floor(Math.random() * list.length); } while (H.usedQ.all.has(idx));
  H.usedQ.all.add(idx);
  return idx;
}

function turnPlayerFor(round) {
  const list = playerList();
  return list.length ? list[(round - 1) % list.length] : null;
}

async function startQuestionRound() {
  setNextControls(false);
  H.round += 1;
  H.phase = "question";
  H.answers = {};
  H.questionClosed = false;
  const idx = pickQuestionIndex();
  const turn = turnPlayerFor(H.round);
  H.qIdx = idx;
  H.turnUid = turn ? turn.uid : null;
  H.assign = {};
  const assignPayload = {};
  playerList().forEach((p) => {
    H.assign[p.uid] = { idx };
    assignPayload[p.uid] = { round: H.round, idx };
  });
  await update(rref(), { assign: assignPayload, answers: null, steal: null, mg: null });
  const endsAt = serverNow() + QUESTION_TIME_MS + 1500;
  await writeState({ phase: "question", round: H.round, endsAt, startedAt: serverNow() + 1500, mg: null, stealers: null, winner: null, turnUid: H.turnUid, qIdx: idx });
  const turnName = turn ? `${turn.avatar} ${turn.name}` : "—";
  setBoardHeader(`RONDA ${H.round} • TRIVIA`, `🎯 Turno de ${turnName}: ¡todos respondan!`);
  SFX.alarm();
  renderQuestionFeed();
  startHostTimer(endsAt, () => closeQuestion());
}

function renderQuestionFeed() {
  const feed = $("board-live-feed");
  const list = playerList().filter((p) => H.assign[p.uid]);
  const pending = list.filter((p) => !H.answers[p.uid]);
  const done = list.filter((p) => H.answers[p.uid]);
  feed.innerHTML = `
    <div class="feed-title">⏳ Faltan por responder (${pending.length}/${list.length})</div>
    <div class="roster-grid">
      ${pending.map((p) => `<div class="roster-chip pending"><span class="chip-avatar">${p.avatar}</span>${escapeHtml(p.name)}</div>`).join("")}
      ${done.map((p) => `<div class="roster-chip done"><span class="chip-avatar">${p.avatar}</span>${escapeHtml(p.name)} ✅</div>`).join("")}
    </div>`;
}

function checkAllAnswered() {
  if (H.phase !== "question" || H.questionClosed) return;
  const expected = activePlayers().filter((p) => H.assign[p.uid]);
  if (expected.length > 0 && expected.every((p) => H.answers[p.uid])) {
    setTimeout(() => closeQuestion(), 700);
  }
}

function stepsForTime(ms) {
  if (ms < 5000) return 5;
  if (ms < 10000) return 4;
  if (ms < 15000) return 3;
  if (ms <= QUESTION_TIME_MS) return 2;
  return 0;
}

async function closeQuestion() {
  if (H.questionClosed) return;
  H.questionClosed = true;
  stopHostTimer();
  H.phase = "resolving";
  await writeState({ phase: "resolving" });
  setBoardHeader(`RONDA ${H.round} • RESULTADOS`, "🎲 ¡Revisando respuestas!");
  hostLog("📋 Resultados de la ronda:", true);

  const q = bank()[H.qIdx];
  let steps = q ? q.d : 1;
  const isOk = (uid) => {
    const ans = H.answers[uid];
    return !!(q && ans && ans.choice === q.ans && ans.ms <= QUESTION_TIME_MS + 500);
  };
  const turn = S.players[H.turnUid];
  const thieves = playerList()
    .filter((p) => p.uid !== H.turnUid && isOk(p.uid))
    .sort((x, y) => H.answers[x.uid].ms - H.answers[y.uid].ms);
  let moverUid = null;
  let role = null;
  if (turn && isOk(turn.uid)) { moverUid = turn.uid; role = "turn"; }
  else if (thieves.length) { moverUid = thieves[0].uid; role = "steal"; }
  const correctText = q ? q.opts[q.ans] : "";

  playerList().forEach((p) => {
    const ans = H.answers[p.uid];
    const who = `${p.avatar} <strong>${escapeHtml(p.name)}</strong>${p.uid === H.turnUid ? " 🎯" : ""}`;
    if (isOk(p.uid)) hostLog(`✅ ${who} acertó en ${(ans.ms / 1000).toFixed(1)} s`);
    else hostLog(`❌ ${who} ${ans ? "falló" : "no respondió"}`);
  });
  hostLog(`📖 Respuesta correcta: <strong>${escapeHtml(correctText)}</strong>`);

  const mover = moverUid ? S.players[moverUid] : null;
  let note = "";
  if (mover && mover.doubleActive) {
    steps *= 2;
    note = " 🎲x2";
    await update(rref(`players/${moverUid}`), { doubleActive: false });
    S.players[moverUid].doubleActive = false;
  }
  const resultPatch = {};
  playerList().forEach((p) => {
    const ans = H.answers[p.uid];
    const isMover = p.uid === moverUid;
    resultPatch[`players/${p.uid}/lastResult`] = {
      round: H.round,
      correct: isOk(p.uid),
      steps: isMover ? steps : 0,
      role: isMover ? role : null,
      answered: !!ans,
      seconds: ans ? Math.round(ans.ms / 100) / 10 : null,
      correctText
    };
  });
  await update(rref(), resultPatch);

  if (mover && role === "steal") {
    hostLog(`⚡ ¡${mover.avatar} <strong>${escapeHtml(mover.name)}</strong> robó el avance de ${turn ? escapeHtml(turn.name) : "el turno"} y avanza ${steps}${note}!`);
    SFX.steal();
  } else if (mover) {
    hostLog(`🎯 ${mover.avatar} <strong>${escapeHtml(mover.name)}</strong> avanza ${steps} casilla${steps > 1 ? "s" : ""}${note}`);
    SFX.coin();
  } else {
    hostLog("🙈 Nadie avanza en esta ronda.");
    SFX.wrong();
  }
  await sleep(900);
  const moves = mover ? [{ uid: moverUid, steps }] : [];
  const finished = await runMovePipeline(moves);
  if (finished) return;
  H.phase = "results";
  H.nextAction = "minigame";
  await writeState({ phase: "results" });
  setBoardHeader(`RONDA ${H.round} • RESULTADOS`, "✨ ¡Fichas movidas! Siguiente: minijuego");
  setNextControls(true, "🎮 Continuar al Minijuego");
}

// ---------------------------------------------------------------------------
// 11. ANFITRIÓN: MOVIMIENTO ANIMADO Y CASILLAS ESPECIALES
// ---------------------------------------------------------------------------
async function setPos(uid, pos) {
  const p = S.players[uid];
  if (!p) return;
  p.pos = pos;
  H.displayPos[uid] = pos;
  await update(rref(`players/${uid}`), { pos });
  renderTokens();
  renderLeaderboard();
}

async function walk(uid, delta) {
  const p = S.players[uid];
  if (!p || delta === 0) return;
  let pos = H.displayPos[uid] != null ? H.displayPos[uid] : (p.pos || 1);
  const target = Math.max(1, Math.min(GOAL, pos + delta));
  const dir = target > pos ? 1 : -1;
  while (pos !== target) {
    pos += dir;
    H.displayPos[uid] = pos;
    renderTokens();
    bounceToken(uid);
    SFX.hop();
    await sleep(STEP_DELAY_MS);
  }
  await setPos(uid, target);
  if (target >= GOAL && !H.winner) H.winner = uid;
}

async function teleport(uid, target) {
  SFX.warp();
  flashTile(H.displayPos[uid] || 1);
  await sleep(350);
  H.displayPos[uid] = target;
  renderTokens();
  bounceToken(uid);
  flashTile(target);
  await setPos(uid, target);
  await sleep(400);
}

function givePlayerPatch(uid, patch) {
  const p = S.players[uid];
  Object.keys(patch).forEach((k) => {
    if (k.startsWith("items/")) {
      const item = k.split("/")[1];
      p.items = p.items || {};
      p.items[item] = patch[k];
    } else p[k] = patch[k];
  });
  return update(rref(`players/${uid}`), patch);
}

// Aplica el efecto de la casilla donde cayó. Devuelve true si la casilla es pirata (robo pendiente).
async function applyTileEffect(uid, stealQueue) {
  const p = S.players[uid];
  if (!p) return;
  const pos = p.pos || 1;
  const type = tileType(pos);
  const who = `${p.avatar} <strong>${escapeHtml(p.name)}</strong>`;
  flashTile(pos);
  if (type === "star") {
    SFX.star();
    await givePlayerPatch(uid, { stars: (p.stars || 0) + 1 });
    hostLog(`⭐ ${who} cayó en Casilla Estrella: +1 estrella y +2 casillas`);
    await sleep(400);
    await walk(uid, 2);
  } else if (type === "pipe") {
    const next = TILES.pipe.find((t) => t > pos);
    if (next) {
      hostLog(`🟢 ${who} entró a la Tubería Warp: ¡salta de la ${pos} a la ${next}!`);
      await teleport(uid, next);
    } else {
      hostLog(`🟢 ${who} está en la última Tubería. ¡Sin salida esta vez!`);
    }
  } else if (type === "trap") {
    SFX.spring();
    hostLog(`🍌 ${who} pisó una cáscara: retrocede 3 casillas`);
    await sleep(300);
    await walk(uid, -3);
  } else if (type === "box") {
    const item = pickRandom(Object.keys(ITEMS));
    const items = p.items || {};
    SFX.item();
    await givePlayerPatch(uid, { [`items/${item}`]: (items[item] || 0) + 1 });
    hostLog(`🎁 ${who} abrió un Bloque Sorpresa: ${ITEMS[item].icon} ${ITEMS[item].name}`);
  } else if (type === "steal") {
    if (playerList().filter((x) => x.uid !== uid).length > 0) {
      hostLog(`🏴‍☠️ ${who} cayó en Casilla Pirata: ¡elegirá a quién robar!`);
      stealQueue.push(uid);
    }
  }
  renderLeaderboard();
}

// Mueve a los jugadores en orden, aplica casillas y robos. Devuelve true si alguien ganó.
async function runMovePipeline(moves) {
  H.busy = true;
  const stealQueue = [];
  for (const m of moves) {
    if (!S.players[m.uid] || m.steps === 0) continue;
    await walk(m.uid, m.steps);
    if (H.winner) break;
    await applyTileEffect(m.uid, stealQueue);
    if (H.winner) break;
    await sleep(250);
  }
  if (!H.winner && stealQueue.length) await runStealPhase(stealQueue);
  H.busy = false;
  if (H.winner) { await finishGame(); return true; }
  await processItemQueue();
  if (H.winner) { await finishGame(); return true; }
  return false;
}

async function runStealPhase(stealers) {
  H.phase = "steal";
  const stealersMap = {};
  stealers.forEach((u) => { stealersMap[u] = true; });
  await update(rref(), { steal: null });
  H.stealChoices = {};
  const endsAt = serverNow() + STEAL_TIME_MS;
  await writeState({ phase: "steal", stealers: stealersMap, endsAt });
  setBoardHeader(`RONDA ${H.round} • ROBO PIRATA`, "🏴‍☠️ ¡Elijan a quién robarle 3 casillas!");
  SFX.steal();
  startHostTimer(endsAt, () => {}, true);
  while (serverNow() < endsAt && !stealers.every((u) => H.stealChoices[u] && H.stealChoices[u].round === H.round)) {
    await sleep(300);
  }
  stopHostTimer();
  for (const uid of stealers) {
    if (H.winner) break;
    const thief = S.players[uid];
    if (!thief) continue;
    const others = playerList().filter((x) => x.uid !== uid);
    if (!others.length) continue;
    const choice = H.stealChoices[uid];
    let targetUid = choice && choice.round === H.round && S.players[choice.target] && choice.target !== uid ? choice.target : null;
    if (!targetUid) {
      const leader = others.sort((a, b) => (b.pos || 1) - (a.pos || 1))[0];
      targetUid = leader.uid;
      hostLog(`⏰ ${thief.avatar} ${escapeHtml(thief.name)} no eligió: el robo va al líder`);
    }
    const target = S.players[targetUid];
    const titem = target.items || {};
    await announce(`🏴‍☠️ ${thief.avatar} roba a ${target.avatar}`, 1300);
    if ((titem.shield || 0) > 0) {
      await givePlayerPatch(targetUid, { "items/shield": titem.shield - 1 });
      SFX.item();
      hostLog(`🛡️ ${target.avatar} <strong>${escapeHtml(target.name)}</strong> bloqueó el robo de ${thief.avatar} ${escapeHtml(thief.name)} con su Escudo`);
      continue;
    }
    SFX.steal();
    hostLog(`🏴‍☠️ ${thief.avatar} <strong>${escapeHtml(thief.name)}</strong> le robó 3 casillas a ${target.avatar} <strong>${escapeHtml(target.name)}</strong>`);
    await walk(targetUid, -3);
    await walk(uid, 3);
  }
  await writeState({ stealers: null });
}

// ---------------------------------------------------------------------------
// 12. ANFITRIÓN: ÍTEMS USADOS DESDE EL CELULAR
// ---------------------------------------------------------------------------
async function processItemQueue() {
  if (S.role !== "host" || H.busy || H.phase === "finished" || H.phase === "lobby") return;
  H.busy = true;
  while (H.itemQueue.length && !H.winner) {
    const use = H.itemQueue.shift();
    await remove(rref(`itemUse/${use.key}`));
    const user = S.players[use.uid];
    if (!user) continue;
    const items = user.items || {};
    if (!items[use.item] || items[use.item] <= 0) continue;
    if (use.item === "double") {
      if (user.doubleActive) continue;
      await givePlayerPatch(use.uid, { "items/double": items.double - 1, doubleActive: true });
      SFX.item();
      hostLog(`🎲 ${user.avatar} <strong>${escapeHtml(user.name)}</strong> activó el Dado Doble x2`);
      toast(`🎲 ${user.name} activó el Dado Doble x2`);
    } else if (use.item === "freeze") {
      const target = S.players[use.target];
      if (!target || use.target === use.uid) continue;
      await givePlayerPatch(use.uid, { "items/freeze": items.freeze - 1 });
      const titems = target.items || {};
      if ((titems.shield || 0) > 0) {
        await givePlayerPatch(use.target, { "items/shield": titems.shield - 1 });
        hostLog(`🛡️ ${target.avatar} <strong>${escapeHtml(target.name)}</strong> bloqueó el Congelamiento de ${user.avatar} ${escapeHtml(user.name)}`);
        toast(`🛡️ ${target.name} bloqueó el congelamiento`);
        SFX.item();
      } else {
        SFX.freeze();
        hostLog(`❄️ ${user.avatar} <strong>${escapeHtml(user.name)}</strong> congeló a ${target.avatar} <strong>${escapeHtml(target.name)}</strong>: -2 casillas`);
        toast(`❄️ ${user.name} congeló a ${target.name}`);
        await walk(use.target, -2);
      }
    }
    renderLeaderboard();
  }
  H.busy = false;
}

// ---------------------------------------------------------------------------
// 13. ANFITRIÓN: MINIJUEGO SIMULTÁNEO PARA TODOS
// ---------------------------------------------------------------------------
async function startMinigame() {
  setNextControls(false);
  const types = Object.keys(MINIGAMES).filter((t) => t !== H.lastMg);
  const type = pickRandom(types);
  H.lastMg = type;
  const def = MINIGAMES[type];
  H.phase = "minigame-intro";
  H.mgSubs = {};
  H.mgDQ = new Set();
  H.mgClosed = false;
  H.mgRanking = [];
  await update(rref(), { mg: null });
  SFX.alarm();
  await announce("🎮 ¡MINIJUEGO PARA TODOS!", 2000);
  const startAt = serverNow() + 4000;
  const endsAt = startAt + def.duration * 1000;
  const mg = { id: `${H.round}-${type}-${Date.now()}`, type, startAt, endsAt };
  if (type === "words") mg.letter = pickRandom(WORD_LETTERS);
  if (type === "color") mg.challenge = pickRandom(PHYSICAL_CHALLENGES);
  H.mg = mg;
  H.phase = "minigame";
  await writeState({ phase: "minigame", mg, endsAt });
  setBoardHeader(`RONDA ${H.round} • MINIJUEGO`, `${def.emoji} ${def.title}`);
  renderMinigameFeed();
  startHostTimer(endsAt, () => {
    setTimeout(() => closeMinigame(), 1800);
  }, true);
  const countdownTimer = setInterval(() => {
    const left = startAt - serverNow();
    if (left <= 0) { clearInterval(countdownTimer); SFX.coin(); renderMinigameFeed(); return; }
    SFX.tick();
  }, 1000);
}

function mgTargetText(mg) {
  if (!mg) return "";
  if (mg.type === "words") return `<div class="big-letter">${mg.letter}</div><p class="text-muted">Palabras de 3 letras o más que empiecen con <strong>${mg.letter}</strong></p>`;
  if (mg.type === "color") return `<div class="cartoon-title" style="font-size:1.8rem">${escapeHtml(mg.challenge)}</div>`;
  if (mg.type === "jump") return `<div class="cartoon-title" style="font-size:1.8rem">🦘 ¡15 saltos y LISTO!</div>`;
  if (mg.type === "clock") return `<div class="cartoon-title" style="font-size:1.8rem">🎯 Meta: 7.00 s</div>`;
  return "";
}

function renderMinigameFeed() {
  if (H.phase !== "minigame" || !H.mg) return;
  const def = MINIGAMES[H.mg.type];
  const list = playerList();
  const started = serverNow() >= H.mg.startAt;
  $("board-live-feed").innerHTML = `
    <div class="mg-board-banner">
      <div class="mg-emoji">${def.emoji}</div>
      <p class="text-muted">${def.desc}</p>
      ${mgTargetText(H.mg)}
      <p class="mt-05"><strong>${started ? "¡YA! 🚀" : "Prepárense… ⏳"}</strong></p>
    </div>
    <div class="feed-title">📨 Resultados recibidos (${Object.keys(H.mgSubs).length}/${list.length})</div>
    <div class="roster-grid">
      ${list.map((p) => `<div class="roster-chip ${H.mgSubs[p.uid] ? "done" : "pending"}"><span class="chip-avatar">${p.avatar}</span>${escapeHtml(p.name)}${H.mgSubs[p.uid] ? " ✅" : ""}</div>`).join("")}
    </div>`;
}

function checkAllMgSubmitted() {
  if (H.phase !== "minigame" || H.mgClosed) return;
  const expected = activePlayers();
  if (expected.length > 0 && expected.every((p) => H.mgSubs[p.uid])) {
    setTimeout(() => closeMinigame(), 900);
  }
}

function computeMgRanking() {
  const def = MINIGAMES[H.mg.type];
  return Object.entries(H.mgSubs)
    .filter(([uid, sub]) => S.players[uid] && sub && typeof sub.score === "number" && !sub.fail && !H.mgDQ.has(uid))
    .map(([uid, sub]) => ({ uid, score: sub.score, at: sub.at || 0, extra: sub.extra || null }))
    .sort((a, b) => (def.better === "high" ? b.score - a.score : a.score - b.score) || a.at - b.at);
}

function formatMgScore(type, score, extra) {
  if (type === "mash") return `${score} toques`;
  if (type === "words") return `${score} palabras${extra && extra.words ? " (" + escapeHtml(extra.words.slice(0, 6).join(", ")) + (extra.words.length > 6 ? "…" : "") + ")" : ""}`;
  if (type === "reflex") return `${score} ms`;
  if (type === "clock") return `${extra && extra.time ? (extra.time / 1000).toFixed(2) + " s" : ""} (±${(score / 1000).toFixed(2)} s)`;
  return `${(score / 1000).toFixed(1)} s`;
}

async function closeMinigame() {
  if (H.mgClosed || H.phase !== "minigame") return;
  H.mgClosed = true;
  stopHostTimer();
  H.phase = "mg-results";
  await writeState({ phase: "mg-results" });
  renderMgResults();
  setBoardHeader(`RONDA ${H.round} • MINIJUEGO`, `🏅 Resultados: ${MINIGAMES[H.mg.type].title}`);
  H.nextAction = "award";
  setNextControls(true, "🏅 Entregar Premios y Continuar");
}

function renderMgResults() {
  const def = MINIGAMES[H.mg.type];
  H.mgRanking = computeMgRanking();
  const medals = ["🥇", "🥈", "🥉"];
  const fails = Object.entries(H.mgSubs).filter(([uid, sub]) => S.players[uid] && sub && sub.fail);
  const missing = playerList().filter((p) => !H.mgSubs[p.uid]);
  const rankingHtml = H.mgRanking.map((r, i) => {
    const p = S.players[r.uid];
    const prize = i < 3 ? ` · +${MG_PRIZES[i]} casillas` : "";
    return `<div class="lb-row ${i === 0 ? "first" : ""}"><span>${medals[i] || (i + 1) + "."} ${p.avatar} ${escapeHtml(p.name)}</span><span>${formatMgScore(H.mg.type, r.score, r.extra)}${prize}</span></div>`;
  }).join("") || `<p class="text-muted">Nadie logró un resultado válido.</p>`;
  const moderation = def.physical ? `
    <div class="feed-title mt-1">👀 Moderación del anfitrión: toca a quien NO cumplió el reto para descalificarlo</div>
    <div class="roster-grid">
      ${Object.keys(H.mgSubs).filter((uid) => S.players[uid] && !H.mgSubs[uid].fail).map((uid) => {
        const p = S.players[uid];
        return `<button type="button" class="roster-chip ${H.mgDQ.has(uid) ? "dq" : "done"}" data-dq="${uid}"><span class="chip-avatar">${p.avatar}</span>${escapeHtml(p.name)}</button>`;
      }).join("")}
    </div>` : "";
  const extras = [
    fails.length ? `<p class="text-sm mt-05">💥 Se adelantaron / fallaron: ${fails.map(([uid]) => S.players[uid].avatar + " " + escapeHtml(S.players[uid].name)).join(", ")}</p>` : "",
    missing.length ? `<p class="text-sm mt-05">💤 Sin resultado: ${missing.map((p) => p.avatar + " " + escapeHtml(p.name)).join(", ")}</p>` : ""
  ].join("");
  $("board-live-feed").innerHTML = `<div class="feed-title">${def.emoji} ${def.title}</div><div class="leaderboard-list">${rankingHtml}</div>${extras}${moderation}`;
  $("board-live-feed").querySelectorAll("[data-dq]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const uid = btn.getAttribute("data-dq");
      if (H.mgDQ.has(uid)) H.mgDQ.delete(uid); else H.mgDQ.add(uid);
      SFX.click();
      renderMgResults();
    });
  });
}

async function awardMinigame() {
  setNextControls(false);
  H.phase = "awarding";
  await writeState({ phase: "awarding" });
  H.mgRanking = computeMgRanking();
  hostLog(`🏅 Premios de ${MINIGAMES[H.mg.type].title}:`, true);
  const moves = [];
  const patch = {};
  H.mgRanking.forEach((r, i) => {
    const p = S.players[r.uid];
    const prize = i < 3 ? MG_PRIZES[i] : 0;
    patch[`players/${r.uid}/lastMg`] = { round: H.round, place: i + 1, prize, scoreText: formatMgScore(H.mg.type, r.score, r.extra).replace(/<[^>]+>/g, "") };
    if (prize > 0) {
      moves.push({ uid: r.uid, steps: prize });
      hostLog(`${["🥇", "🥈", "🥉"][i]} ${p.avatar} <strong>${escapeHtml(p.name)}</strong> +${prize} casillas`);
    }
  });
  playerList().forEach((p) => {
    if (!H.mgRanking.find((r) => r.uid === p.uid)) patch[`players/${p.uid}/lastMg`] = { round: H.round, place: 0, prize: 0, scoreText: "" };
  });
  await update(rref(), patch);
  if (moves.length) SFX.coin();
  await sleep(700);
  const finished = await runMovePipeline(moves);
  if (finished) return;
  H.phase = "round-end";
  H.nextAction = "question";
  await writeState({ phase: "round-end" });
  setBoardHeader(`RONDA ${H.round} • FIN`, "🎉 ¡Ronda terminada! ¿Listos para la siguiente pregunta?");
  setNextControls(true, `➡️ Continuar a la Ronda ${H.round + 1}`);
}

// ---------------------------------------------------------------------------
// 14. ANFITRIÓN: META, PODIO, BORRADO Y REVANCHA
// ---------------------------------------------------------------------------
function finalRanking() {
  return playerList().sort((a, b) => {
    if (a.uid === H.winner) return -1;
    if (b.uid === H.winner) return 1;
    return ((b.pos || 1) + (b.stars || 0)) - ((a.pos || 1) + (a.stars || 0)) || (b.stars || 0) - (a.stars || 0);
  });
}

async function finishGame() {
  stopHostTimer();
  setNextControls(false);
  H.phase = "finished";
  H.busy = false;
  const ranking = finalRanking();
  const podium = ranking.slice(0, 3).map((p) => p.uid);
  await writeState({ phase: "finished", winner: H.winner, podium });
  await update(rref("meta"), { status: "finished" });
  const w = S.players[H.winner];
  SFX.fanfare();
  celebrate();
  await announce(`🏆 ¡${w ? w.avatar + " " + w.name : "Alguien"} llegó al Castillo!`, 2200);
  renderPodium(ranking);
  showView("view-podium");
  celebrate();
}

function renderPodium(ranking) {
  const w = ranking[0];
  $("podium-title").textContent = w ? `¡${w.name} es el Campeón de la Fiesta!` : "¡Fin de la partida!";
  const order = [1, 0, 2];
  $("podium-stage").innerHTML = order.map((i) => {
    const p = ranking[i];
    if (!p) return "";
    return `<div class="podium-col podium-${i + 1}">
      <div class="podium-avatar">${p.avatar}</div>
      <div class="podium-name">${escapeHtml(p.name)}</div>
      <div class="podium-block">${i + 1}</div>
    </div>`;
  }).join("");
  $("podium-list").innerHTML = ranking.map((p, i) => `
    <div class="lb-row ${i === 0 ? "first" : ""}">
      <span>${i + 1}. ${p.avatar} ${escapeHtml(p.name)} <small class="text-muted">${LEVELS[p.level] ? LEVELS[p.level].label : ""}</small></span>
      <span>📍 ${p.pos || 1} + ⭐ ${p.stars || 0} bonus = ${(p.pos || 1) + (p.stars || 0)}</span>
    </div>`).join("");
}

async function wipeRoom() {
  try {
    stopHostTimer();
    clearListeners();
    if (S.pin) await remove(ref(S.db, `${ROOT}/${S.pin}`));
  } catch (err) {
    console.error(err);
    toast("No se pudo borrar la sala: " + (err.code || err.message));
    return;
  }
  localStorage.removeItem("spt_host_pin");
  resetHostMemory();
  S.role = null;
  S.pin = null;
  S.players = {};
  setPinLabels(null);
  showView("view-landing");
  toast("🧹 Sala terminada y borrada de Firebase.");
}

function armWipe(btn, defaultText) {
  if (!H.wipeArmed) {
    H.wipeArmed = true;
    btn.textContent = "⚠️ ¿Seguro? Toca otra vez";
    setTimeout(() => { H.wipeArmed = false; btn.textContent = defaultText; }, 4000);
    return false;
  }
  H.wipeArmed = false;
  return true;
}

function resetHostMemory() {
  stopHostTimer();
  H.round = 0; H.phase = "lobby"; H.nextAction = null; H.usedQ = {}; H.assign = {}; H.answers = {};
  H.stealChoices = {}; H.mgSubs = {}; H.mgRanking = []; H.mgDQ = new Set(); H.displayPos = {};
  H.busy = false; H.itemQueue = []; H.questionClosed = false; H.mgClosed = false; H.winner = null; H.log = []; H.mg = null;
}

async function replayGame() {
  const patch = {};
  playerList().forEach((p) => {
    patch[`players/${p.uid}/pos`] = 1;
    patch[`players/${p.uid}/stars`] = 0;
    patch[`players/${p.uid}/items`] = { shield: 0, double: 0, freeze: 0 };
    patch[`players/${p.uid}/doubleActive`] = false;
    patch[`players/${p.uid}/lastResult`] = null;
    patch[`players/${p.uid}/lastMg`] = null;
  });
  patch.assign = null; patch.answers = null; patch.steal = null; patch.mg = null; patch.itemUse = null;
  patch.state = { phase: "lobby", round: 0 };
  patch["meta/status"] = "lobby";
  await update(rref(), patch);
  S.state = { phase: "lobby", round: 0 };
  resetHostMemory();
  renderLobby();
  showView("view-board-lobby");
  toast("🔁 ¡Nueva partida! Los mismos jugadores siguen dentro.");
}

async function hostResume() {
  const snap = await get(rref("state"));
  const st = snap.val() || { phase: "lobby", round: 0 };
  S.state = st;
  H.round = st.round || 0;
  toast(`♻️ Sala ${S.pin} recuperada`);
  if (st.phase === "lobby" || !H.round) {
    H.phase = "lobby";
    showView("view-board-lobby");
    return;
  }
  if (st.phase === "finished") {
    H.winner = st.winner;
    renderPodium(finalRanking());
    showView("view-podium");
    H.phase = "finished";
    return;
  }
  buildBoard();
  renderLeaderboard();
  showView("view-board-game");
  H.phase = "round-end";
  H.nextAction = "question";
  setBoardHeader(`RONDA ${H.round} • PAUSA`, "♻️ Partida recuperada. Continúa con una nueva pregunta.");
  $("board-live-feed").innerHTML = "";
  await writeState({ phase: "round-end" });
  setNextControls(true, `➡️ Continuar a la Ronda ${H.round + 1}`);
}

async function onNextStep() {
  const btn = $("btn-board-next-step");
  if (btn.disabled) return;
  btn.disabled = true;
  SFX.click();
  try {
    if (H.nextAction === "minigame") await startMinigame();
    else if (H.nextAction === "award") await awardMinigame();
    else if (H.nextAction === "question") await startQuestionRound();
  } catch (err) {
    console.error(err);
    toast("Error: " + (err.code || err.message));
    btn.disabled = false;
  }
}

// ---------------------------------------------------------------------------
// 15. JUGADOR (CELULAR): CONEXIÓN Y SINCRONIZACIÓN
// ---------------------------------------------------------------------------
function me() { return S.players[S.uid] || null; }

async function enterAsPlayer() {
  S.role = "player";
  clearListeners();
  setPinLabels(S.pin);
  const myRef = rref(`players/${S.uid}`);
  try {
    await onDisconnect(ref(S.db, `${roomPath("players")}/${S.uid}/online`)).set(false);
    await update(myRef, { online: true });
  } catch (e) { console.warn(e); }
  listen(rref("meta"), (snap) => {
    if (!snap.exists() && S.role === "player") {
      kickedOut("🛑 El anfitrión terminó la sala. ¡Gracias por jugar!");
    }
  });
  listen(rref("players"), (snap) => {
    S.players = snap.val() || {};
    renderPlayerHud();
    handlePlayerUpdate();
  });
  listen(rref(`assign/${S.uid}`), (snap) => {
    P.assign = snap.val();
    handlePlayerUpdate();
  });
  listen(rref("state"), (snap) => {
    S.state = snap.val() || { phase: "lobby", round: 0 };
    handlePlayerUpdate();
  });
  const p = me();
  if (p) renderPlayerHud();
  showView("view-mobile-lobby-wait");
}

function kickedOut(msg) {
  clearListeners();
  clearPlayerTimers();
  S.role = null;
  S.state = null;
  S.players = {};
  P.renderedKey = null;
  setPinLabels(null);
  showView("view-landing");
  toast(msg, 4500);
}

function renderPlayerHud() {
  const p = me();
  if (!p) return;
  $("my-avatar-preview").textContent = p.avatar;
  $("my-name-preview").textContent = p.name;
  $("my-level-badge").textContent = "🧠 Banco común";
  $("hud-mob-avatar").textContent = p.avatar;
  $("hud-mob-name").textContent = p.name;
  $("hud-mob-pos").textContent = String(Math.min(GOAL, p.pos || 1));
  $("hud-mob-stars").textContent = String(p.stars || 0);
  renderItemsBar();
}

function renderItemsBar() {
  const p = me();
  const bar = $("mob-items-bar");
  if (!p) return;
  const items = p.items || {};
  if (P.pendingItem && (items[P.pendingItem.item] || 0) !== P.pendingItem.count) P.pendingItem = null;
  const pending = P.pendingItem ? P.pendingItem.item : null;
  const has = Object.keys(ITEMS).some((k) => items[k] > 0) || p.doubleActive;
  bar.classList.toggle("hidden", !has);
  if (!has) { bar.innerHTML = ""; return; }
  if (P.freezePicking) {
    const others = playerList().filter((x) => x.uid !== S.uid);
    bar.innerHTML = `<div style="width:100%"><strong>❄️ ¿A quién congelas? (-2 casillas)</strong></div>` +
      others.map((o) => `<button type="button" class="btn btn-blue btn-sm item-btn" data-freeze="${o.uid}">${o.avatar} ${escapeHtml(o.name)} (${o.pos || 1})</button>`).join("") +
      `<button type="button" class="btn btn-ghost btn-sm item-btn" data-freeze-cancel="1">Cancelar</button>`;
  } else {
    const parts = [];
    if (items.shield > 0) parts.push(`<span class="pill-tag" title="${ITEMS.shield.desc}">🛡️ Escudo ×${items.shield} (automático)</span>`);
    if (p.doubleActive) parts.push(`<span class="pill-tag">🎲 x2 ACTIVO</span>`);
    if (pending) parts.push(`<span class="pill-tag">⏳ ${ITEMS[pending].icon} enviando al tablero…</span>`);
    if (items.double > 0 && !p.doubleActive && pending !== "double") parts.push(`<button type="button" class="btn btn-gold btn-sm item-btn" data-use="double">🎲 Usar Dado Doble ×${items.double}</button>`);
    if (items.freeze > 0 && pending !== "freeze") parts.push(`<button type="button" class="btn btn-blue btn-sm item-btn" data-use="freeze">❄️ Congelar Rival ×${items.freeze}</button>`);
    bar.innerHTML = parts.join("");
  }
  bar.querySelectorAll("[data-use]").forEach((b) => b.addEventListener("click", () => {
    const item = b.getAttribute("data-use");
    SFX.click();
    if (item === "double") useItem("double", null);
    if (item === "freeze") { P.freezePicking = true; renderItemsBar(); }
  }));
  bar.querySelectorAll("[data-freeze]").forEach((b) => b.addEventListener("click", () => {
    P.freezePicking = false;
    useItem("freeze", b.getAttribute("data-freeze"));
  }));
  bar.querySelectorAll("[data-freeze-cancel]").forEach((b) => b.addEventListener("click", () => {
    P.freezePicking = false;
    renderItemsBar();
  }));
}

async function useItem(item, target) {
  const p = me();
  if (!p || P.pendingItem) return;
  P.pendingItem = { item, count: (p.items || {})[item] || 0 };
  setTimeout(() => { P.pendingItem = null; renderItemsBar(); }, 20000);
  try {
    await push(rref("itemUse"), { uid: S.uid, item, target: target || null, at: Date.now() });
    SFX.item();
    toast(item === "double" ? "🎲 ¡Dado Doble enviado al tablero!" : "❄️ ¡Congelamiento enviado!");
  } catch (err) {
    P.pendingItem = null;
    toast("No se pudo usar el ítem: " + (err.code || err.message));
  }
  renderItemsBar();
}

function clearPlayerTimers() {
  if (P.timerId) clearInterval(P.timerId);
  P.timerId = null;
  P.mgTimers.forEach((t) => { clearTimeout(t); clearInterval(t); });
  P.mgTimers = [];
}

function answeredKey(round) { return `spt_ans_${S.pin}_${round}_${S.uid}`; }

function handlePlayerUpdate() {
  if (S.role !== "player") return;
  const st = S.state || { phase: "lobby" };
  const p = me();
  if (!p) return;
  const phase = st.phase;
  if (phase === "lobby") {
    clearPlayerTimers();
    P.renderedKey = "lobby";
    showView("view-mobile-lobby-wait");
    return;
  }
  showView("view-mobile-game");
  if (phase === "question") {
    const a = P.assign;
    const answered = localStorage.getItem(answeredKey(st.round)) === "1";
    if (a && a.round === st.round && !answered) {
      const key = `q-${st.round}-${a.idx}`;
      if (P.renderedKey !== key) renderQuestion(a, st, key);
      return;
    }
    if (P.renderedKey !== `qwait-${st.round}`) {
      clearPlayerTimers();
      P.renderedKey = `qwait-${st.round}`;
      showWait("⏳", answered ? "¡Respuesta Enviada!" : "Espera la siguiente pregunta", answered ? "Esperando a los demás jugadores..." : "Te tocará pregunta en la próxima ronda.");
    }
    return;
  }
  if (phase === "steal") {
    const isStealer = st.stealers && st.stealers[S.uid];
    if (isStealer && P.stealDoneRound !== st.round) {
      if (P.renderedKey !== `steal-${st.round}`) renderStealTargets(st);
      return;
    }
    if (P.renderedKey !== `stealwait-${st.round}-${!!isStealer}`) {
      clearPlayerTimers();
      P.renderedKey = `stealwait-${st.round}-${!!isStealer}`;
      showWait("🏴‍☠️", "¡Robo Pirata en curso!", isStealer ? "Elegiste a tu víctima. ¡Mira la TV!" : "Mira la pantalla principal… ¿te robarán a ti?");
    }
    return;
  }
  if (phase === "minigame" && st.mg) {
    if (P.mgDoneId !== st.mg.id) {
      if (P.renderedKey !== `mg-${st.mg.id}`) renderMinigamePhone(st.mg);
      return;
    }
    if (P.renderedKey !== `mgwait-${st.mg.id}`) {
      clearPlayerTimers();
      P.renderedKey = `mgwait-${st.mg.id}`;
      showWait("📨", "¡Resultado enviado!", "Esperando a que terminen los demás…");
    }
    return;
  }
  if (phase === "finished") {
    clearPlayerTimers();
    const podium = st.podium || [];
    const place = podium.indexOf(S.uid);
    const key = `fin-${st.winner}-${place}`;
    if (P.renderedKey !== key) {
      P.renderedKey = key;
      if (st.winner === S.uid) { showWait("🏆", "¡GANASTE LA FIESTA!", "Llegaste al Castillo Meta. ¡Eres el campeón!"); SFX.fanfare(); celebrate(); }
      else if (place >= 0) showWait(["🥇", "🥈", "🥉"][place], `¡Lugar ${place + 1} en el podio!`, "¡Gran partida! Mira el podio en la TV.");
      else showWait("🎉", "¡Fin de la partida!", "Mira el podio final en la pantalla principal.");
    }
    return;
  }
  // resolving | results | minigame-intro | mg-results | awarding | round-end
  clearPlayerTimers();
  const key = `${phase}-${st.round}-${JSON.stringify(p.lastResult || {})}-${JSON.stringify(p.lastMg || {})}`;
  if (P.renderedKey === key) return;
  P.renderedKey = key;
  if (phase === "minigame-intro") { showWait("🎮", "¡MINIJUEGO PARA TODOS!", "Prepárate… ¡mira la TV!"); return; }
  if (["mg-results", "awarding"].includes(phase) || (phase === "round-end" && p.lastMg && p.lastMg.round === st.round)) {
    const lm = p.lastMg;
    if (lm && lm.round === st.round && lm.place > 0) {
      showWait(lm.prize > 0 ? ["🥇", "🥈", "🥉"][lm.place - 1] : "👏", lm.prize > 0 ? `¡Lugar ${lm.place}! +${lm.prize} casillas` : `Lugar ${lm.place}`, lm.scoreText || "");
    } else if (phase === "mg-results") showWait("🏅", "Resultados del minijuego", "Mira quién ganó en la pantalla principal.");
    else showWait("😅", "Esta vez no hubo premio", "¡En el siguiente minijuego te va mejor!");
    return;
  }
  const lr = p.lastResult;
  if (lr && lr.round === st.round) {
    if (lr.steps > 0 && lr.role === "steal") showWait("⚡", `¡Robaste el avance! +${lr.steps}`, `Fuiste el más rápido en acertar (${lr.seconds} s).`);
    else if (lr.steps > 0) showWait("🎯", `¡Avanzas ${lr.steps} casilla${lr.steps > 1 ? "s" : ""}!`, `Acertaste en ${lr.seconds} s.`);
    else if (lr.correct) showWait("✅", "¡Correcto!", "Acertaste, pero el turno era de otro jugador o alguien fue más rápido.");
    else showWait("❌", lr.answered ? "¡Uy, incorrecto!" : "¡Se acabó el tiempo!", `La respuesta correcta era: ${lr.correctText}`);
  } else {
    showWait("👀", "Mira la pantalla principal", "Las fichas se están moviendo…");
  }
}

function showWait(icon, title, desc) {
  $("mob-result-icon").textContent = icon;
  $("mob-result-title").textContent = title;
  $("mob-result-desc").textContent = desc;
  showMobStep("mob-step-wait");
}

// ---------------------------------------------------------------------------
// 16. JUGADOR: PREGUNTA DE OPCIÓN MÚLTIPLE
// ---------------------------------------------------------------------------
function renderQuestion(a, st, key) {
  clearPlayerTimers();
  P.renderedKey = key;
  const q = bank()[a.idx];
  if (!q) { showWait("⚠️", "No se encontró tu pregunta", "Recarga la página."); return; }
  const isTurn = st.turnUid === S.uid;
  $("mob-q-category").textContent = isTurn ? "🎯 ¡ES TU TURNO!" : "⚡ ¡Roba el avance si el turno falla!";
  $("mob-q-level").textContent = "⭐".repeat(q.d) + ` · +${q.d} casilla${q.d > 1 ? "s" : ""}`;
  $("mob-q-text").textContent = q.q;
  const letters = ["A", "B", "C", "D"];
  const box = $("mob-q-options");
  box.innerHTML = "";
  let locked = false;
  q.opts.forEach((opt, i) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = `btn btn-lg btn-block push-btn opt-arcade-btn opt-${i}`;
    b.innerHTML = `<span class="opt-letter">${letters[i]}</span><span>${escapeHtml(opt)}</span>`;
    b.addEventListener("click", async () => {
      if (locked) return;
      locked = true;
      const ms = Math.round(performance.now() - P.shownAt);
      b.classList.add("chosen");
      box.querySelectorAll("button").forEach((x) => { x.disabled = x !== b; });
      SFX.click();
      try {
        await set(rref(`answers/${st.round}/${S.uid}`), { choice: i, ms, at: Date.now() });
        localStorage.setItem(answeredKey(st.round), "1");
        clearPlayerTimers();
        P.renderedKey = `qwait-${st.round}`;
        showWait("⏳", "¡Respuesta Enviada!", "Esperando a los demás jugadores...");
      } catch (err) {
        locked = false;
        box.querySelectorAll("button").forEach((x) => { x.disabled = false; });
        toast("No se envió tu respuesta, intenta de nuevo.");
      }
    });
    box.appendChild(b);
  });
  showMobStep("mob-step-question");
  SFX.alarm();
  P.shownAt = performance.now();
  const total = QUESTION_TIME_MS;
  const fill = $("mob-q-timer-fill");
  P.timerId = setInterval(() => {
    const left = Math.min(total, st.endsAt - serverNow());
    const pct = Math.max(0, Math.min(100, (left / total) * 100));
    fill.style.width = pct + "%";
    fill.style.background = pct > 50 ? "var(--green)" : pct > 25 ? "var(--gold)" : "var(--red)";
    if (left <= 0) {
      clearPlayerTimers();
      locked = true;
      box.querySelectorAll("button").forEach((x) => { x.disabled = true; });
      P.renderedKey = `qwait-${st.round}`;
      showWait("⌛", "¡Se acabó el tiempo!", "Espera los resultados en la pantalla principal.");
    }
  }, 150);
}

// ---------------------------------------------------------------------------
// 17. JUGADOR: CASILLA PIRATA (ELEGIR RIVAL)
// ---------------------------------------------------------------------------
function renderStealTargets(st) {
  clearPlayerTimers();
  P.renderedKey = `steal-${st.round}`;
  const others = playerList().filter((x) => x.uid !== S.uid).sort((a, b) => (b.pos || 1) - (a.pos || 1));
  const box = $("mob-steal-targets");
  box.innerHTML = others.map((o) => {
    const shield = o.items && o.items.shield > 0 ? " 🛡️" : "";
    return `<button type="button" class="roster-chip" data-target="${o.uid}"><span class="chip-avatar">${o.avatar}</span>${escapeHtml(o.name)}<span class="chip-level">Casilla ${o.pos || 1}${shield}</span></button>`;
  }).join("");
  box.querySelectorAll("[data-target]").forEach((b) => b.addEventListener("click", async () => {
    const target = b.getAttribute("data-target");
    box.querySelectorAll("button").forEach((x) => { x.disabled = true; });
    try {
      await set(rref(`steal/${S.uid}`), { round: st.round, target, at: Date.now() });
      P.stealDoneRound = st.round;
      SFX.steal();
      handlePlayerUpdate();
    } catch (err) {
      box.querySelectorAll("button").forEach((x) => { x.disabled = false; });
      toast("No se pudo enviar el robo, intenta otra vez.");
    }
  }));
  showMobStep("mob-step-steal");
  SFX.steal();
  if (navigator.vibrate) navigator.vibrate([120, 60, 120]);
}

// ---------------------------------------------------------------------------
// 18. JUGADOR: MINIJUEGOS EN EL CELULAR
// ---------------------------------------------------------------------------
async function submitMg(mg, score, extra = null, fail = false) {
  if (P.mgDoneId === mg.id) return;
  P.mgDoneId = mg.id;
  clearPlayerTimers();
  try {
    await set(rref(`mg/${S.state.round}/${S.uid}`), { score: typeof score === "number" ? score : null, extra, fail: !!fail, at: Date.now() });
  } catch (err) {
    console.error(err);
    toast("No se pudo enviar tu resultado.");
  }
  handlePlayerUpdate();
}

function mgCountdown(mg, onStart, areaRender) {
  const area = $("mob-mg-area");
  const tick = () => {
    const left = mg.startAt - serverNow();
    if (left > 0) {
      area.innerHTML = `<div class="mg-counter">${Math.ceil(left / 1000)}</div><p class="text-muted">¡Prepárate!</p>${areaRender ? areaRender() : ""}`;
      return false;
    }
    return true;
  };
  if (tick()) { onStart(); return; }
  const iv = setInterval(() => {
    if (tick()) { clearInterval(iv); SFX.coin(); onStart(); } else SFX.tick();
  }, 250);
  P.mgTimers.push(iv);
}

function mgEndTimer(mg, onEnd, labelEl) {
  const iv = setInterval(() => {
    const left = mg.endsAt - serverNow();
    if (labelEl) labelEl.textContent = `⏱️ ${Math.max(0, left / 1000).toFixed(1)} s`;
    if (left <= 0) { clearInterval(iv); onEnd(); }
  }, 100);
  P.mgTimers.push(iv);
}

function renderMinigamePhone(mg) {
  clearPlayerTimers();
  P.renderedKey = `mg-${mg.id}`;
  const def = MINIGAMES[mg.type];
  $("mob-mg-title").textContent = `${def.emoji} ${def.title}`;
  $("mob-mg-desc").textContent = mg.type === "color" ? mg.challenge : def.desc;
  showMobStep("mob-step-minigame");
  if (serverNow() > mg.endsAt) { submitMg(mg, null, null, true); return; }
  const handlers = { mash: mgMash, words: mgWords, reflex: mgReflex, clock: mgClock, jump: mgReady, color: mgReady };
  handlers[mg.type](mg);
}

// 1. ¡Machaca el Botón!
function mgMash(mg) {
  mgCountdown(mg, () => {
    const area = $("mob-mg-area");
    let taps = 0;
    area.innerHTML = `<div class="mg-timer" id="mg-time">⏱️ 10.0 s</div>
      <div class="mg-counter" id="mg-count">0</div>
      <button type="button" class="btn mash-giant-btn push-btn" id="mg-mash">¡TOCA!</button>`;
    const btn = $("mg-mash");
    const counter = $("mg-count");
    const hit = (e) => {
      e.preventDefault();
      if (serverNow() > mg.endsAt) return;
      taps += 1;
      counter.textContent = String(taps);
      if (taps % 5 === 0) SFX.hop();
    };
    btn.addEventListener("touchstart", hit, { passive: false });
    btn.addEventListener("mousedown", hit);
    mgEndTimer(mg, () => { btn.disabled = true; submitMg(mg, taps, null); }, $("mg-time"));
  });
}

// 2. Cazador de Palabras
function mgWords(mg) {
  const letterNorm = normalizeWord(mg.letter);
  mgCountdown(mg, () => {
    const area = $("mob-mg-area");
    const words = [];
    area.innerHTML = `<div class="big-letter">${mg.letter}</div>
      <div class="mg-timer mt-05" id="mg-time">⏱️ 15.0 s</div>
      <form class="word-row mt-1" id="mg-word-form" autocomplete="off">
        <input type="text" id="mg-word-input" placeholder="Palabra con ${mg.letter}…" autocapitalize="off" autocorrect="off" spellcheck="false" />
        <button type="submit" class="btn btn-green push-btn">➕</button>
      </form>
      <p class="mt-05"><strong id="mg-word-count">0</strong> palabras</p>
      <div class="word-chips mt-05" id="mg-word-chips"></div>`;
    const input = $("mg-word-input");
    input.focus();
    $("mg-word-form").addEventListener("submit", (e) => {
      e.preventDefault();
      if (serverNow() > mg.endsAt) return;
      const raw = input.value;
      const w = normalizeWord(raw);
      input.value = "";
      input.focus();
      if (w.length < 3 || !/^[a-zñ]+$/.test(w)) { toast("Solo letras, mínimo 3."); SFX.wrong(); return; }
      if (!w.startsWith(letterNorm)) { toast(`Debe empezar con ${mg.letter}`); SFX.wrong(); return; }
      if (words.includes(w)) { toast("¡Ya la escribiste!"); SFX.wrong(); return; }
      words.push(w);
      SFX.coin();
      $("mg-word-count").textContent = String(words.length);
      $("mg-word-chips").innerHTML = words.map((x) => `<span class="word-chip">${escapeHtml(x)}</span>`).join("");
    });
    mgEndTimer(mg, () => { input.disabled = true; submitMg(mg, words.length, { words }); }, $("mg-time"));
  });
}

// 3. Reflejos de Rayo
function mgReflex(mg) {
  mgCountdown(mg, () => {
    const area = $("mob-mg-area");
    area.innerHTML = `<div class="reflex-pad wait" id="mg-pad">🔴 ESPERA…</div>`;
    const pad = $("mg-pad");
    const greenDelay = randInt(1500, 5500);
    let greenAt = null;
    let done = false;
    const gt = setTimeout(() => {
      if (done) return;
      greenAt = performance.now();
      pad.className = "reflex-pad go";
      pad.textContent = "🟢 ¡YA!";
      SFX.coin();
    }, greenDelay);
    P.mgTimers.push(gt);
    const tap = (e) => {
      e.preventDefault();
      if (done) return;
      done = true;
      if (greenAt === null) {
        pad.className = "reflex-pad done";
        pad.textContent = "💥 ¡Te adelantaste!";
        SFX.wrong();
        submitMg(mg, null, null, true);
        return;
      }
      const ms = Math.round(performance.now() - greenAt);
      pad.className = "reflex-pad done";
      pad.textContent = `⚡ ${ms} ms`;
      SFX.star();
      setTimeout(() => submitMg(mg, ms, null), 900);
    };
    pad.addEventListener("touchstart", tap, { passive: false });
    pad.addEventListener("mousedown", tap);
    mgEndTimer(mg, () => { if (!done) { done = true; submitMg(mg, null, null, true); } });
  });
}

// 4. Reloj Mental (7.00 s)
function mgClock(mg) {
  mgCountdown(mg, () => {
    const area = $("mob-mg-area");
    area.innerHTML = `<div class="mg-counter">🎯 7.00 s</div>
      <p class="text-muted">El cronómetro es invisible. ¡Cuenta en tu mente!</p>
      <button type="button" class="btn btn-green btn-lg btn-block push-btn mt-1" id="mg-clock-btn">▶️ INICIAR</button>
      <div class="mg-timer mt-05" id="mg-time"></div>`;
    const btn = $("mg-clock-btn");
    let t0 = null;
    let done = false;
    btn.addEventListener("click", () => {
      if (done) return;
      if (t0 === null) {
        t0 = performance.now();
        btn.className = "btn btn-red btn-lg btn-block push-btn mt-1";
        btn.textContent = "⏹️ DETENER";
        SFX.click();
        return;
      }
      done = true;
      const elapsed = Math.round(performance.now() - t0);
      const diff = Math.abs(elapsed - 7000);
      btn.disabled = true;
      btn.textContent = `Tu tiempo: ${(elapsed / 1000).toFixed(2)} s`;
      SFX.star();
      setTimeout(() => submitMg(mg, diff, { time: elapsed }), 1200);
    });
    mgEndTimer(mg, () => { if (!done) { done = true; submitMg(mg, null, null, true); } }, $("mg-time"));
  });
}

// 5 y 6. Retos físicos: ¡A Brincar! / Busca el Color / Pose Estatua
function mgReady(mg) {
  mgCountdown(mg, () => {
    const area = $("mob-mg-area");
    const big = mg.type === "jump" ? "🦘 ¡15 SALTOS!" : escapeHtml(mg.challenge);
    area.innerHTML = `<div class="cartoon-title" style="font-size:1.5rem">${big}</div>
      <div class="mg-timer mt-05" id="mg-time"></div>
      <button type="button" class="btn btn-green btn-lg btn-block push-btn mt-1" id="mg-ready-btn" style="min-height:120px;font-size:1.6rem">✅ ¡LISTO!</button>`;
    const btn = $("mg-ready-btn");
    btn.addEventListener("click", () => {
      btn.disabled = true;
      const ms = Math.max(0, Math.round(serverNow() - mg.startAt));
      SFX.coin();
      submitMg(mg, ms, null);
    });
    mgEndTimer(mg, () => { if (!btn.disabled) { btn.disabled = true; submitMg(mg, null, null, true); } }, $("mg-time"));
  }, () => (mg.type === "color" ? `<p class="mt-05"><strong>${escapeHtml(mg.challenge)}</strong></p>` : ""));
}

// ---------------------------------------------------------------------------
// 19. ARRANQUE: AUTH ANÓNIMA, TIEMPO DEL SERVIDOR Y EVENTOS
// ---------------------------------------------------------------------------
function bindUi() {
  $("btn-open-board").addEventListener("click", () => { SFX.ensure(); SFX.click(); openBoard(); });
  $("btn-open-join").addEventListener("click", () => { SFX.ensure(); SFX.click(); openJoinView(); });
  $("btn-join-back").addEventListener("click", () => showView("view-landing"));
  $("btn-landing-theme").addEventListener("click", toggleTheme);
  $("btn-theme-toggle").addEventListener("click", toggleTheme);
  $("btn-sound-toggle").addEventListener("click", toggleSound);
  $("btn-submit-join").addEventListener("click", () => { SFX.ensure(); submitJoin(); });
  $("input-pin").addEventListener("input", (e) => { e.target.value = e.target.value.replace(/\D/g, "").slice(0, 4); });
  $("input-name").addEventListener("keydown", (e) => { if (e.key === "Enter") submitJoin(); });
  $("btn-start-game").addEventListener("click", () => { SFX.ensure(); $("btn-start-game").disabled = true; startGame().catch((err) => { console.error(err); toast("Error: " + (err.code || err.message)); $("btn-start-game").disabled = false; }); });
  $("btn-board-next-step").addEventListener("click", onNextStep);
  $("btn-board-wipe").addEventListener("click", () => { if (armWipe($("btn-board-wipe"), "🛑 Terminar y Limpiar")) wipeRoom(); });
  $("btn-podium-wipe").addEventListener("click", () => { if (armWipe($("btn-podium-wipe"), "🛑 Terminar y Borrar Sala")) wipeRoom(); });
  $("btn-podium-replay").addEventListener("click", () => { SFX.click(); replayGame().catch((err) => toast("Error: " + (err.code || err.message))); });
  window.matchMedia("(min-width: 700px)").addEventListener("change", () => {
    if (S.role === "host" && $("tile-1")) buildBoard();
  });
  document.addEventListener("visibilitychange", () => {
    if (S.role === "player" && S.pin && S.uid && document.visibilityState === "visible") {
      update(rref(`players/${S.uid}`), { online: true }).catch(() => {});
    }
  });
}

async function tryAutoRejoin(pinFromUrl) {
  const profile = JSON.parse(localStorage.getItem("spt_profile") || "{}");
  const pin = pinFromUrl || profile.pin;
  if (!pin || !/^\d{4}$/.test(pin)) return false;
  try {
    const snap = await get(ref(S.db, `${ROOT}/${pin}/players/${S.uid}`));
    if (snap.exists()) {
      S.pin = pin;
      toast(`♻️ Volviste a la sala ${pin}`);
      await enterAsPlayer();
      return true;
    }
  } catch (e) { console.warn(e); }
  return false;
}

async function boot() {
  applyTheme();
  applySoundIcon();
  bindUi();
  buildAvatarPicker();

  if (!window.QUESTIONS || !window.QUESTIONS.length) showAlert("⚠️ No se cargó <code>questions.js</code>. Revisa que el archivo esté junto a index.html.");
  else console.log("Banco de preguntas:", bank().length);

  const problems = validateFirebaseConfig(firebaseConfig);
  if (problems.length) {
    showAlert("⚠️ Configuración de Firebase incompleta en app.js: " + problems.map(escapeHtml).join(" · "));
    $("btn-open-board").disabled = true;
    $("btn-open-join").disabled = true;
    return;
  }

  const params = new URLSearchParams(location.search);
  const salaParam = (params.get("sala") || "").replace(/\D/g, "").slice(0, 4);

  try {
    S.app = initializeApp(firebaseConfig);
    S.auth = getAuth(S.app);
    S.db = getDatabase(S.app);
  } catch (err) {
    console.error(err);
    showAlert("⚠️ No se pudo iniciar Firebase: " + escapeHtml(err.message));
    return;
  }

  onValue(ref(S.db, ".info/serverTimeOffset"), (snap) => { S.serverOffset = snap.val() || 0; });
  onValue(ref(S.db, ".info/connected"), (snap) => {
    if (snap.val() === false && S.role) toast("📡 Reconectando con el servidor…", 2000);
  });

  onAuthStateChanged(S.auth, async (user) => {
    if (!user) return;
    const firstTime = !S.uid;
    S.uid = user.uid;
    if (!firstTime) return;
    const rejoined = await tryAutoRejoin(salaParam);
    if (!rejoined && salaParam) openJoinView(salaParam);
  });

  try {
    await signInAnonymously(S.auth);
  } catch (err) {
    console.error(err);
    if (err.code === "auth/operation-not-allowed" || err.code === "auth/admin-restricted-operation") {
      showAlert("⚠️ Activa el acceso <strong>Anónimo</strong> en Firebase Console → Authentication → Sign-in method.");
    } else {
      showAlert("⚠️ No se pudo iniciar sesión en Firebase: " + escapeHtml(err.code || err.message));
    }
  }
}

boot();
