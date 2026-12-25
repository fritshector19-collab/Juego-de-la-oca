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
const GOALS = [75, 100];
const QUESTION_TIME_MS = 25000;
const STEAL_TIME_MS = 15000;
const SOCIAL_TIME_MS = 30000;
const STEP_DELAY_MS = 380;
const POPUP_MS = 60000;       // las ventanas emergentes de la TV se ocultan solas
const ADULT_AGE = 18;
const MOD_SHOT_REST = 3;      // rondas completas de descanso del moderador después de un shot secreto
const MAX_AUTO_SHOTS = 4;     // a partir de aquí la app ya no manda shots, solo traguitos con agua
const PHYSICAL_REST = 8;      // turnos mínimos entre dos retos físicos
const LETTERS = ["A", "B", "C", "D"];
const MEDALS = ["🥇", "🥈", "🥉"];

const DEFAULT_CFG = { modUid: null, ready: false, youngest: 0, drinks: false, secretShot: false, spicy: false, social: true, physical: true, modPlays: true, goal: 75 };

const AVATARS = ["🦁", "🦊", "🐼", "🐸", "🦄", "🦖", "🐙", "🤖", "👽", "🐶", "🐯", "🐵", "🦉", "🐧", "🦈", "🐉"];

// Casillas especiales; las mayores a 75 solo existen en el tablero de 100.
const TILES = {
  steal: [7, 19, 33, 47, 61, 72, 84, 95],
  star: [4, 14, 26, 38, 50, 64, 77, 90],
  pipe: [5, 12, 23, 34, 45, 56, 68, 78, 87],
  trap: [9, 21, 31, 42, 54, 67, 73, 81, 93, 98],
  box: [3, 16, 28, 40, 52, 63, 76, 89],
  tod: [8, 18, 29, 41, 53, 66, 79, 91],
  shot: [11, 24, 36, 48, 59, 70, 82, 94]
};
const TILE_META = {
  start: { icon: "", cls: "tile-start", name: "Salida" },
  goal: { icon: "🏆", cls: "tile-goal", name: "Castillo Meta" },
  steal: { icon: "🏴‍☠️", cls: "tile-steal", name: "Casilla Pirata" },
  star: { icon: "⭐", cls: "tile-star", name: "Casilla Estrella" },
  pipe: { icon: "🟢", cls: "tile-pipe", name: "Tubería Warp" },
  trap: { icon: "🍌", cls: "tile-trap", name: "Trampa" },
  box: { icon: "🎁", cls: "tile-box", name: "Bloque Sorpresa" },
  tod: { icon: "🎭", cls: "tile-tod", name: "Verdad o Reto" },
  shot: { icon: "🥃", cls: "tile-shot", name: "Casilla Shot" },
  normal: { icon: "", cls: "", name: "" }
};

const ITEMS = {
  shield: { icon: "🛡️", name: "Escudo Anti-Robo", desc: "Te protege automáticamente del próximo robo o congelamiento." },
  double: { icon: "🎲", name: "Dado Doble x2", desc: "Tu próxima respuesta correcta avanza el doble." },
  freeze: { icon: "❄️", name: "Congelar Rival", desc: "Un rival retrocede 2 casillas." }
};

// weight = qué tan seguido sale. Los físicos además descansan PHYSICAL_REST turnos y brincar sale máximo una vez por partida.
const MINIGAMES = {
  anagram: { emoji: "🔤", title: "Arma la Palabra", desc: "Ordena las letras y forma tres palabras. Gana quien logre más en menos tiempo.", duration: 50, better: "high", weight: 5 },
  letters: { emoji: "🧩", title: "Letras Locas", desc: "Forma todas las palabras que puedas con estas letras. Las largas valen más.", duration: 45, better: "high", weight: 5 },
  words: { emoji: "✍️", title: "Cazador de Palabras", desc: "Escribe todas las palabras que puedas con la letra indicada.", duration: 20, better: "high", weight: 3 },
  math: { emoji: "🧮", title: "Cálculo Relámpago", desc: "Resuelve todas las operaciones que puedas. Cada error resta un punto.", duration: 25, better: "high", weight: 4 },
  target: { emoji: "🎯", title: "Llega al Número", desc: "Combina los cuatro números con +, − y × para llegar a la meta.", duration: 50, better: "low", weight: 4 },
  order: { emoji: "🔢", title: "En Orden", desc: "Toca los números del 1 al 16 en orden, lo más rápido posible.", duration: 40, better: "low", weight: 3 },
  memory: { emoji: "🐘", title: "Memoria de Elefante", desc: "Memoriza el número y escríbelo. Cada vez es más largo.", duration: 45, better: "high", weight: 4 },
  stroop: { emoji: "🌈", title: "Colores Traidores", desc: "Toca el COLOR de la tinta, no lo que dice la palabra.", duration: 20, better: "high", weight: 3 },
  mash: { emoji: "👊", title: "¡Machaca el Botón!", desc: "Toca el botón gigante la mayor cantidad de veces en 10 segundos.", duration: 10, better: "high", weight: 3 },
  reflex: { emoji: "⚡", title: "Reflejos de Rayo", desc: "Toca la pantalla en cuanto cambie de ROJO a VERDE. ¡Si te adelantas, quedas fuera!", duration: 12, better: "low", weight: 2 },
  clock: { emoji: "⏱️", title: "Reloj Mental", desc: "Inicia el cronómetro oculto y detenlo lo más cerca posible de 7.00 segundos.", duration: 20, better: "low", weight: 2 },
  color: { emoji: "🔎", title: "Búsqueda Exprés", desc: "Cumple el reto de la pantalla y toca LISTO.", duration: 25, better: "low", physical: true, weight: 2 },
  jump: { emoji: "🦘", title: "¡A Brincar!", desc: "Da 15 saltos y toca LISTO. ¡Los más rápidos ganan!", duration: 20, better: "low", physical: true, weight: 0.5 }
};
const INKS = [{ name: "ROJO", hex: "#DC2626" }, { name: "AZUL", hex: "#2563EB" }, { name: "VERDE", hex: "#16A34A" }, { name: "MORADO", hex: "#9333EA" }];

// Juegos de grupo. drinks = solo con bebidas activadas; vote = todos contestan en su celular.
const SOCIAL = {
  tod: { emoji: "🎭", title: "Verdad o Reto", desc: "Elige, cumple y avanza 2 casillas. Si no cumples, hay castigo.", weight: 4 },
  cari: { emoji: "👏", title: "Caricachupas", desc: "Con palmadas y por turnos, cada quien dice uno. Quien se trabe o repita pierde.", weight: 4 },
  abuelo: { emoji: "👴", title: "El Abuelo", desc: "Uno dice «se murió mi abuelo». El siguiente pregunta «¿de qué murió?» y él contesta «haciendo así» con un movimiento. Todos lo repiten sin parar y cada turno suma otro movimiento. Quien se equivoque, se detenga o se ría pierde.", weight: 3 },
  pum: { emoji: "💥", title: "Siete ¡PUM!", desc: "Cuenten por turnos desde el 1. En los múltiplos de 7 o los números con 7 se dice «¡PUM!». Quien se equivoque pierde.", weight: 3 },
  probable: { emoji: "🗳️", title: "¿Quién es más probable?", desc: "Voten en su celular. A la persona más votada le toca castigo.", vote: true, weight: 4 },
  nunca: { emoji: "🙋", title: "Yo Nunca Nunca", desc: "Contesten con la verdad en su celular. Quien sí lo ha hecho toma un traguito.", vote: true, drinks: true, weight: 4 },
  medusa: { emoji: "🐍", title: "Medusa", desc: "Todos con la cabeza abajo. A la cuenta de tres miren a alguien a los ojos. Si dos se miran entre sí, el último en gritar «¡Medusa!» pierde.", drinks: true, weight: 2 },
  dedo: { emoji: "👍", title: "El Último Pulgar", desc: "¡Pongan el pulgar sobre la mesa ya! El último en ponerlo pierde.", drinks: true, weight: 2 }
};
const WORD_LETTERS = ["A", "B", "C", "D", "E", "F", "G", "L", "M", "N", "P", "R", "S", "T"];
const PHYSICAL_CHALLENGES = [
  "🔴 Encuentra algo ROJO y tócalo",
  "🔵 Encuentra algo AZUL y tócalo",
  "🟡 Encuentra algo AMARILLO y tócalo",
  "🟢 Encuentra algo VERDE y tócalo",
  "🧂 Trae la sal o una salsa",
  "🔑 Enseña unas llaves",
  "🪙 Encuentra una moneda",
  "🧣 Consigue algo prestado de otra persona",
  "👟 Trae un zapato que no sea tuyo",
  "🥄 Encuentra una cuchara",
  "📖 Encuentra un libro",
  "🎄 Toca un adorno de Navidad"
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
  cfg: { ...DEFAULT_CFG },
  listeners: [],         // funciones para desuscribirse
  selectedAvatar: AVATARS[0],
  boardGoal: 0
};

const H = {               // memoria exclusiva del anfitrión (la TV)
  timerId: null,
  popTimer: null,
  crownArmed: null,
  wipeArmed: false
};
function resetHostState() {
  Object.assign(H, {
    round: 0, lap: 0, turnInLap: 0, played: {}, turnUid: null, nextUid: null,
    phase: "lobby", nextAction: null,
    qIdx: -1, answers: {}, questionClosed: false,
    stealChoices: {}, itemQueue: [], busy: false, displayPos: {}, trail: [],
    mg: null, mgSubs: {}, mgDQ: new Set(), mgClosed: false, recentMg: [], lastPhysical: -99, jumpDone: false,
    social: null, socialIn: {}, recentSocial: [], lastWasSocial: false, forcedTod: null,
    pendingModShot: false, lastModShotLap: 0,
    winner: null, log: [], pop: { key: null }
  });
}
H.usedQ = new Set();      // preguntas y tarjetas ya usadas: siguen contando en la revancha
H.decks = {};
resetHostState();

const P = {               // memoria exclusiva del jugador
  renderedKey: null,
  tab: "play",
  stealDoneRound: 0,
  mgDoneId: null,
  timerId: null,
  mgTimers: [],
  freezePicking: false,
  pendingItem: null,      // { item, count } mientras el tablero procesa el ítem
  secret: null,           // { lap, pick } sobre secreto de esta ronda
  modSel: null, modKey: null, modNeed: null, setupOpen: false
};

const goal = () => S.cfg.goal || 75;
const party = () => window.PARTY;
const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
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
  if (n === goal()) return "goal";
  for (const type of Object.keys(TILES)) {
    if (!TILES[type].includes(n)) continue;
    if ((type === "shot" && !S.cfg.drinks) || (type === "tod" && !S.cfg.social)) return "normal";
    return type;
  }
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
// Quienes tienen ficha: sin pausados y sin el moderador si eligió no jugar.
function gamers() { return playerList().filter((p) => !p.out && (S.cfg.modPlays || p.uid !== S.cfg.modUid)); }
function activePlayers() { return gamers().filter((p) => p.online !== false); }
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
  if ($(id).classList.contains("active")) return;
  VIEWS.forEach((v) => {
    const el = $(v);
    if (!el) return;
    el.classList.toggle("hidden", v !== id);
    el.classList.toggle("active", v === id);
  });
  $("top-hud").classList.toggle("hidden", id === "view-landing" || id === "view-board-game");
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
function applySoundIcon() { ["btn-sound-toggle", "btn-board-sound"].forEach((id) => { $(id).textContent = S.soundOn ? "🔊" : "🔇"; }); }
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
// 6. TABLERO SERPENTINO DE 75 O 100 CASILLAS
// ---------------------------------------------------------------------------
// En la TV el tablero llena la pantalla; en el celular y en vertical usa menos columnas.
function currentBoardCols() {
  if (S.role !== "host") return 6;
  if (window.matchMedia("(min-width: 900px) and (orientation: landscape)").matches) return goal() > 75 ? 13 : 11;
  return window.matchMedia("(min-width: 700px)").matches ? 9 : 6;
}

function buildBoard() {
  const grid = $(S.role === "host" ? "game-board-grid" : "mob-board-grid");
  const cols = currentBoardCols();
  S.boardGoal = goal();
  $("game-board-grid").innerHTML = "";
  $("mob-board-grid").innerHTML = "";
  grid.style.gridTemplateColumns = `repeat(${cols}, minmax(0, 1fr))`;
  grid.style.gridTemplateRows = `repeat(${Math.ceil(goal() / cols)}, minmax(0, 1fr))`;
  for (let n = 1; n <= goal(); n++) {
    const row = Math.floor((n - 1) / cols);
    const inRow = (n - 1) % cols;
    const col = row % 2 === 0 ? inRow : cols - 1 - inRow;
    const meta = TILE_META[tileType(n)];
    const arrow = n === goal() ? "" : inRow === cols - 1 ? "▼" : row % 2 === 0 ? "▶" : "◀";
    const tile = document.createElement("div");
    tile.className = `board-tile ${meta.cls}`;
    tile.id = `tile-${n}`;
    tile.style.gridRow = String(row + 1);
    tile.style.gridColumn = String(col + 1);
    tile.title = meta.name || `Casilla ${n}`;
    const label = n === 1 ? "SALIDA" : n === goal() ? "META" : String(n);
    tile.innerHTML = `
      <div class="tile-head"><span class="tile-num">${label}</span><span class="tile-icon">${meta.icon}</span></div>
      <div class="tile-tokens" id="tokens-${n}"></div>
      <span class="tile-arrow ${arrow === "▼" ? "down" : arrow === "◀" ? "left" : "right"}">${arrow}</span>`;
    grid.appendChild(tile);
  }
  $("board-legend").innerHTML = ["star", "steal", "pipe", "box", "trap", "tod", "shot"]
    .filter((t) => !(t === "shot" && !S.cfg.drinks) && !(t === "tod" && !S.cfg.social))
    .map((t) => `<span>${TILE_META[t].icon} ${TILE_LEGEND[t]}</span>`).join("");
  renderTokens();
}
const TILE_LEGEND = { star: "+2", steal: "Robas 3 casillas", pipe: "Atajo", box: "Sorpresa", trap: "−3", tod: "Verdad o reto", shot: "Shot" };

// Rastro de la última jugada, para que se vea por dónde avanzó la ficha.
function markTrail(n) { H.trail.push(n); const t = $(`tile-${n}`); if (t) t.classList.add("trail"); }
function clearTrail() { H.trail.forEach((n) => { const t = $(`tile-${n}`); if (t) t.classList.remove("trail"); }); H.trail = []; }

function displayPosOf(uid, p) {
  if (S.role === "host" && H.displayPos[uid] != null) return H.displayPos[uid];
  return Math.min(goal(), Math.max(1, p.pos || 1));
}

function renderTokens() {
  if (!$("tokens-1")) return;
  const turnUid = S.role === "host" ? H.turnUid : (S.state || {}).turnUid;
  const byTile = {};
  gamers().forEach((p) => {
    const pos = displayPosOf(p.uid, p);
    (byTile[pos] = byTile[pos] || []).push(p);
  });
  for (let n = 1; n <= S.boardGoal; n++) {
    const box = $(`tokens-${n}`);
    if (!box) continue;
    const list = byTile[n] || [];
    box.className = "tile-tokens" + (list.length > 6 ? " crowd-3" : list.length > 1 ? " crowd-2" : "");
    const maxShown = 12;
    const shown = list.slice(0, list.length > maxShown ? maxShown - 1 : maxShown);
    let html = shown.map((p) => `<span class="pawn-token${p.uid === turnUid ? " turn" : ""}" id="pawn-${p.uid}" title="${escapeHtml(p.name)}">${p.avatar || "🙂"}</span>`).join("");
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

function leaderboardHtml() {
  const list = gamers().sort((a, b) => (displayPosOf(b.uid, b) - displayPosOf(a.uid, a)) || ((b.stars || 0) - (a.stars || 0)));
  const mod = S.players[S.cfg.modUid];
  const rows = list.map((p, i) => {
    const items = p.items || {};
    const inv = Object.keys(ITEMS).filter((k) => items[k] > 0).map((k) => `${ITEMS[k].icon}${items[k] > 1 ? "×" + items[k] : ""}`).join(" ");
    const drinks = S.cfg.drinks ? ` 🥃${p.shots || 0} 🍻${p.sips || 0}` : "";
    const crown = S.role === "host" && p.uid !== S.cfg.modUid ? ` <button type="button" class="crown-btn" data-crown="${p.uid}" title="Hacer moderador">👑</button>` : "";
    return `<div class="lb-row ${i === 0 ? "first" : ""}${p.online === false ? " offline" : ""}">
      <span>${i + 1}. ${nameHtml(p)}${p.uid === S.cfg.modUid ? " 👑" : crown}</span>
      <span>📍${displayPosOf(p.uid, p)} ⭐${p.stars || 0}${drinks} ${inv}${p.doubleActive ? " 🎲x2" : ""}</span>
    </div>`;
  }).join("") || `<p class="text-muted">Aún no hay jugadores.</p>`;
  const note = mod && !S.cfg.modPlays ? `<p class="text-sm">👑 Modera ${nameHtml(mod)}${S.cfg.drinks ? ` 🥃${mod.shots || 0}` : ""}</p>` : "";
  return `<div class="leaderboard-list">${rows}</div>${note}`;
}
function renderLeaderboard() { if (H.pop.lb) renderPopup(); }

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
  $("input-sober").checked = !!saved.sober;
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
    const base = existing.exists() ? existing.val() : { pos: 1, stars: 0, items: { shield: 0, double: 0, freeze: 0 }, doubleActive: false, joinedAt: serverNow() };
    const sober = $("input-sober").checked;
    await set(rref(`players/${S.uid}`), { ...base, name, avatar: S.selectedAvatar, sober, online: true });
    localStorage.setItem("spt_profile", JSON.stringify({ pin, name, avatar: S.selectedAvatar, sober }));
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
    if (resumed) await update(rref(), { modCmd: null, itemUse: null, secretShot: null });
    const cfgSnap = await get(rref("config"));
    S.cfg = { ...DEFAULT_CFG, ...(cfgSnap.val() || {}) };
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
  const mod = S.players[S.cfg.modUid];
  $("lobby-count").textContent = String(list.length);
  $("lobby-roster").innerHTML = list.map((p) => `
    <div class="roster-chip${p.online === false ? " offline" : ""}">
      <span class="chip-avatar">${p.avatar}</span>${escapeHtml(p.name)}${p.sober ? " 🥤" : ""}
      <span class="chip-level">${p.uid === S.cfg.modUid ? "👑 Moderador" : `<button type="button" class="crown-btn" data-crown="${p.uid}">👑 Hacer moderador</button>`}</span>
    </div>`).join("") || `<p class="text-muted">Esperando jugadores… escaneen el QR 📱</p>`;
  $("lobby-roster").querySelectorAll("[data-crown]").forEach((b) => b.addEventListener("click", () => crownFromTv(b.getAttribute("data-crown"))));
  const c = S.cfg;
  $("lobby-rules").textContent = !mod ? "👑 El primero en conectarse será el moderador."
    : !c.ready ? `👑 ${mod.name} es el moderador: está eligiendo las reglas en su celular.`
    : `Reglas: ${c.goal} casillas · bebidas ${c.drinks ? "sí" : "no"} · juegos de grupo ${c.social ? "sí" : "no"} · picante ${c.spicy ? "sí" : "no"} · retos físicos ${c.physical ? "sí" : "no"}`;
  $("btn-start-game").disabled = !c.ready || gamers().length === 0;
}

function hostSubscribe() {
  clearListeners();
  let knownCount = 0;
  listen(rref("config"), (snap) => {
    const before = `${S.cfg.drinks}${S.cfg.social}${S.cfg.goal}`;
    S.cfg = { ...DEFAULT_CFG, ...(snap.val() || {}) };
    if (H.phase === "lobby") renderLobby();
    else if (before !== `${S.cfg.drinks}${S.cfg.social}${S.cfg.goal}`) buildBoard();
  });
  listen(rref("players"), (snap) => {
    S.players = snap.val() || {};
    const list = playerList();
    if (list.length > knownCount && H.phase === "lobby") SFX.coin();
    knownCount = list.length;
    if (list.length && !S.players[S.cfg.modUid]) setMod(list[0].uid).catch(hostError);
    if (H.phase === "lobby") { renderLobby(); return; }
    renderTokens();
    renderLeaderboard();
    if (H.phase === "minigame") { renderMinigameFeed(); checkAllMgSubmitted(); }
  });
  listen(rref("answers"), (snap) => {
    H.answers = (snap.val() || {})[H.round] || {};
    checkTurnAnswered();
  });
  listen(rref("steal"), (snap) => { H.stealChoices = snap.val() || {}; });
  listen(rref("mg"), (snap) => {
    H.mgSubs = (snap.val() || {})[H.round] || {};
    if (H.phase === "minigame") { renderMinigameFeed(); checkAllMgSubmitted(); }
  });
  listen(rref("socialIn"), (snap) => { H.socialIn = snap.val() || {}; onSocialInput(); });
  listen(rref("itemUse"), (snap) => {
    const use = snap.val();
    if (!use) return;
    remove(rref(`itemUse/${snap.key}`));
    H.itemQueue.push(use);
    processItemQueue().catch(hostError);
  }, "child_added");
  listen(rref("modCmd"), (snap) => {
    const cmd = snap.val();
    remove(rref(`modCmd/${snap.key}`));
    handleModCmd(cmd);
  }, "child_added");
  listen(rref("secretShot"), (snap) => {
    const shot = snap.val();
    remove(rref(`secretShot/${snap.key}`));
    if (shot) onSecretShot(shot.lap);
  }, "child_added");
}

// ---------------------------------------------------------------------------
// 9. ANFITRIÓN: ENCABEZADO, VENTANA EMERGENTE Y TEMPORIZADOR
// ---------------------------------------------------------------------------
async function writeState(patch) {
  S.state = { ...(S.state || {}), ...patch };
  await update(rref("state"), patch);
}

function nameOf(p) { return `${p.avatar} ${p.name}`; }
function nameHtml(p) { return `${p.avatar} <strong>${escapeHtml(p.name)}</strong>`; }

// Línea "qué está pasando": se ve en la TV y en todos los celulares.
function setEvent(text) {
  $("board-event").textContent = text;
  return writeState({ event: text });
}

function renderTurnBar() {
  const st = S.state || {};
  const t = S.players[H.turnUid];
  const n = S.players[H.nextUid];
  $("board-phase-tag").textContent = `RONDA ${H.lap || 1} · TURNO ${H.turnInLap || 1} DE ${Math.max(H.turnInLap || 1, gamers().length)}`;
  $("board-turn-name").innerHTML = t ? `🎯 Turno de ${nameHtml(t)}` : "🎯 ¡A jugar!";
  $("board-turn-next").innerHTML = n ? `Sigue: ${nameHtml(n)}` : "";
  $("board-game-pin").textContent = `SALA ${S.pin || ""}`;
  if (st.event) $("board-event").textContent = st.event;
}

// Botón de continuar: aparece en la TV y en la pestaña del moderador.
function setNext(label, action) {
  H.nextAction = label ? action : null;
  const btn = $("btn-board-next-step");
  btn.classList.toggle("hidden", !label);
  btn.textContent = label || "";
  btn.disabled = false;
  return writeState({ next: label || null });
}

// Ventana emergente lateral. Una clave nueva la abre; la misma clave solo actualiza el contenido.
function popup(key, title, html, opts = {}) {
  const isNew = H.pop.key !== key;
  H.pop = { key, title, html, log: !!opts.log, lb: !!opts.lb };
  renderPopup();
  if (isNew) openPopup();
}
function renderPopup() {
  const pop = H.pop;
  if (!pop.key) return;
  $("board-popup-title").textContent = pop.title;
  const log = pop.log && H.log.length
    ? `<div class="feed-log">${H.log.map((t) => `<div class="feed-line">${t}</div>`).join("")}</div>` : "";
  const lb = pop.lb ? `<div class="feed-title mt-1">📊 Posiciones</div>${leaderboardHtml()}` : "";
  const box = $("board-popup-body");
  box.innerHTML = (pop.html || "") + log + judgeHtml(S.state && S.state.judge) + dqHtml(S.state && S.state.mgRank) + lb;
  bindModeration(box);
  box.querySelectorAll("[data-crown]").forEach((b) => b.addEventListener("click", () => crownFromTv(b.getAttribute("data-crown"))));
}
function openPopup() {
  $("view-board-game").classList.add("popup-open");
  const until = Date.now() + POPUP_MS;
  clearInterval(H.popTimer);
  const tick = () => {
    const left = Math.ceil((until - Date.now()) / 1000);
    $("board-popup-count").textContent = `se oculta en ${Math.max(0, left)} s`;
    if (left <= 0) closePopup();
  };
  tick();
  H.popTimer = setInterval(tick, 500);
}
function closePopup() {
  clearInterval(H.popTimer);
  $("view-board-game").classList.remove("popup-open");
}
function togglePopup() {
  if ($("view-board-game").classList.contains("popup-open")) { closePopup(); return; }
  if (!["question", "minigame", "social", "mg-results"].includes(H.phase)) popup("lb", "📊 Posiciones", "", { lb: true });
  openPopup();
}

function startHostTimer(endsAt, onEnd, calm = false) {
  stopHostTimer();
  const el = $("board-timer");
  el.classList.remove("hidden");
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
  $("board-timer").classList.add("hidden");
}

function hostLog(text, reset = false) {
  if (reset) H.log = [];
  H.log.push(text);
  renderPopup();
}

async function startGame() {
  if (H.phase !== "lobby" || !S.cfg.ready || !gamers().length) return;
  H.phase = "starting";
  SFX.fanfare();
  H.round = 0;
  H.winner = null;
  H.displayPos = {};
  await update(rref("meta"), { status: "playing" });
  buildBoard();
  showView("view-board-game");
  await announce("🏁 ¡Que comience la fiesta!", 1600);
  await startTurn();
}

// ---------------------------------------------------------------------------
// 10. ANFITRIÓN: TURNOS Y TRIVIA (solo contesta quien tiene el turno)
// ---------------------------------------------------------------------------
function pickQuestionIndex() {
  const list = bank();
  if (!list.length) return -1;
  if (H.usedQ.size >= list.length) H.usedQ.clear();
  let idx;
  do { idx = Math.floor(Math.random() * list.length); } while (H.usedQ.has(idx));
  H.usedQ.add(idx);
  return idx;
}

// Una "ronda" termina cuando todos tuvieron su turno.
function advanceTurn() {
  let waiting = gamers().filter((p) => !H.played[p.uid]);
  let newLap = false;
  if (!waiting.length || !H.lap) {
    H.lap += 1;
    H.played = {};
    H.turnInLap = 0;
    newLap = true;
    waiting = gamers();
  }
  const turn = waiting[0] || null;
  if (turn) H.played[turn.uid] = true;
  H.turnUid = turn ? turn.uid : null;
  H.turnInLap += 1;
  const next = waiting[1] || gamers()[0] || null;
  H.nextUid = next && next.uid !== H.turnUid ? next.uid : null;
  return newLap;
}

async function startTurn() {
  if (!gamers().length) { toast("No hay jugadores activos. Reactiva a alguien desde la pestaña del moderador."); return; }
  await setNext(null);
  H.phase = "turn";
  await deliverSecretShot();
  const newLap = advanceTurn();
  H.round += 1;
  H.answers = {};
  H.questionClosed = false;
  H.log = [];
  clearTrail();
  if (newLap) await dealSecretEnvelopes();
  await update(rref(), { answers: null, steal: null, mg: null, socialIn: null });
  const turn = S.players[H.turnUid];
  const event = `🎯 Es turno de ${nameOf(turn)}`;
  await writeState({
    phase: "turn", round: H.round, lap: H.lap, turnInLap: H.turnInLap, played: H.played, turnUid: H.turnUid, nextUid: H.nextUid,
    lastModShotLap: H.lastModShotLap, mg: null, mgRank: null, social: null, judge: null, stealers: null, winner: null, result: null, event
  });
  renderTurnBar();
  renderTokens();
  closePopup();
  if (newLap && H.lap > 1 && S.cfg.drinks && H.lap % 2 === 1) await announce("💧 Pausa de agua: todos un vasito", 2200);
  SFX.alarm();
  await announce(`🎯 Turno de ${nameOf(turn)}`, 2200);
  await startQuestion();
}

async function startQuestion() {
  H.phase = "question";
  H.qIdx = pickQuestionIndex();
  const endsAt = serverNow() + QUESTION_TIME_MS + 1000;
  await writeState({ phase: "question", endsAt, qIdx: H.qIdx, event: `❓ Contesta ${nameOf(S.players[H.turnUid])}` });
  renderTurnBar();
  popup(`q-${H.round}`, "❓ Pregunta", questionHtml(null));
  startHostTimer(endsAt, () => closeQuestion());
  checkTurnAnswered();
}

function questionHtml(result) {
  const q = bank()[H.qIdx];
  const p = S.players[H.turnUid];
  if (!q || !p) return "";
  return `<p class="tv-who">Contesta ${nameHtml(p)} <span class="pill-tag">${"⭐".repeat(q.d)} vale ${plural(q.d, "casilla")}</span></p>
    <p class="tv-question">${escapeHtml(q.q)}</p>
    <div class="tv-options">${q.opts.map((o, i) => {
      const cls = !result ? "" : i === q.ans ? " right" : i === result.choice ? " wrong" : " dim";
      const mark = !result ? "" : i === q.ans ? " ✅" : i === result.choice ? " ❌" : "";
      return `<div class="tv-option opt-${i}${cls}"><span class="opt-letter">${LETTERS[i]}</span><span>${escapeHtml(o)}${mark}</span></div>`;
    }).join("")}</div>`;
}

function checkTurnAnswered() {
  if (H.phase === "question" && !H.questionClosed && H.answers[H.turnUid]) setTimeout(() => closeQuestion(), 500);
}

async function closeQuestion(skipped = false) {
  if (H.questionClosed || H.phase !== "question") return;
  H.questionClosed = true;
  stopHostTimer();
  H.phase = "resolving";
  const q = bank()[H.qIdx];
  const p = S.players[H.turnUid];
  const ans = H.answers[H.turnUid];
  const ok = !!(q && ans && ans.choice === q.ans);
  let steps = ok ? q.d : 0;
  const doubled = ok && p.doubleActive;
  if (doubled) {
    steps *= 2;
    await givePlayerPatch(H.turnUid, { doubleActive: false });
  }
  const result = { uid: H.turnUid, ok, answered: !!ans, choice: ans ? ans.choice : -1, steps, correctText: q ? q.opts[q.ans] : "" };
  await writeState({ phase: "resolving", result });
  const verdict = ok
    ? `✅ ${nameOf(p)} acertó y avanza ${plural(steps, "casilla")}${doubled ? " (Dado Doble)" : ""}`
    : `❌ ${nameOf(p)} ${ans ? "falló" : "no contestó"}: no avanza`;
  await setEvent(verdict);
  popup(`r-${H.round}`, ok ? "✅ ¡Correcto!" : "❌ Incorrecto", questionHtml(result), { log: true });
  hostLog(escapeHtml(verdict), true);
  if (ok) SFX.coin(); else SFX.wrong();
  await sleep(2200);
  if (!ok && !skipped && S.cfg.drinks) await punish(H.turnUid, pickRandom([1, 1, 1, 2, "give"]), "por fallar la pregunta");
  if (await runMovePipeline(ok ? [{ uid: H.turnUid, steps }] : [])) return;
  H.phase = "results";
  await writeState({ phase: "results" });
  popup(`r2-${H.round}`, "📋 Así quedó el turno", "", { log: true, lb: true });
  await setNext("🎮 Continuar al mini reto", "minigame");
}

// ---------------------------------------------------------------------------
// 10B. CASTIGOS, SHOTS Y MODERADOR
// ---------------------------------------------------------------------------
const DRINK_TEXT = { 1: "un traguito", 2: "dos traguitos", 3: "un shot", give: "regala un traguito a quien quieras" };

// Con bebidas: manda el trago. Sin bebidas: retrocede casillas. auto = lo decidió la app, no el moderador.
async function punish(uid, level, why, auto = true, quiet = false) {
  const p = S.players[uid];
  if (!p) return;
  if (!S.cfg.drinks) {
    const back = level === "give" ? 1 : level;
    hostLog(`⬅️ ${nameHtml(p)} retrocede ${plural(back, "casilla")} ${escapeHtml(why)}`);
    await walk(uid, -back);
    return;
  }
  let lvl = level;
  let text = DRINK_TEXT[lvl];
  if (auto && lvl === 3 && (p.shots || 0) >= MAX_AUTO_SHOTS) { lvl = 1; text = "un traguito y un vaso de agua"; }
  if (p.sober) text = lvl === "give" ? text : lvl === 3 ? "un shot sin alcohol" : `${text} de refresco`;
  const patch = { drink: { id: `${Date.now()}-${randInt(100, 999)}`, text, why } };
  if (lvl === 3) patch.shots = (p.shots || 0) + 1;
  else if (lvl !== "give") patch.sips = (p.sips || 0) + lvl;
  await givePlayerPatch(uid, patch);
  const icon = p.sober ? "🥤" : lvl === 3 ? "🥃" : "🍻";
  hostLog(`${icon} ${nameHtml(p)}: ${text} ${escapeHtml(why)}`);
  await setEvent(`${icon} ${nameOf(p)}: ${text} ${why}`);
  SFX.item();
  if (!quiet) await announce(`${icon} ${nameOf(p)}: ${text}`, 1900);
}

// Reparte un sobre a cada jugador; solo uno trae el poder. Descansa 3 rondas completas después de cada shot.
async function dealSecretEnvelopes() {
  const mod = S.cfg.modUid;
  const resting = H.lastModShotLap > 0 && H.lap - H.lastModShotLap <= MOD_SHOT_REST;
  const pool = gamers().filter((p) => p.uid !== mod);
  const payload = {};
  if (S.cfg.drinks && S.cfg.secretShot && S.players[mod] && !resting && !H.pendingModShot && pool.length) {
    const online = pool.filter((p) => p.online !== false);
    const chosen = pickRandom(online.length ? online : pool).uid;
    pool.forEach((p) => { payload[p.uid] = { lap: H.lap, pick: p.uid === chosen }; });
  }
  await set(rref("secret"), payload);
}

function onSecretShot(lap) {
  const resting = H.lastModShotLap > 0 && H.lap - H.lastModShotLap <= MOD_SHOT_REST;
  if (!S.cfg.drinks || !S.cfg.secretShot || resting || H.pendingModShot || H.lap - lap > 1) return;
  H.pendingModShot = true; // se entrega al empezar el siguiente turno, para no delatar a nadie
}

async function deliverSecretShot() {
  if (!H.pendingModShot) return;
  H.pendingModShot = false;
  const mod = S.cfg.modUid;
  if (!S.players[mod] || !S.cfg.drinks) return;
  H.lastModShotLap = H.lap;
  await set(rref("secret"), null);
  await announce("🤫 Alguien le mandó un shot al moderador…", 2000);
  await punish(mod, 3, "enviado en secreto. ¡Nunca sabrás por quién!");
}

function setMod(uid) {
  if (!S.players[uid]) return Promise.resolve();
  S.cfg.modUid = uid;
  return update(rref("config"), { modUid: uid });
}
function crownFromTv(uid) {
  if (H.crownArmed !== uid) {
    H.crownArmed = uid;
    toast(`👑 Toca otra vez para que ${S.players[uid].name} sea el moderador`);
    setTimeout(() => { H.crownArmed = null; }, 4000);
    return;
  }
  H.crownArmed = null;
  setMod(uid).then(() => toast(`👑 ${S.players[uid].name} es el moderador`));
}

function handleModCmd(cmd) {
  if (!cmd || cmd.uid !== S.cfg.modUid) return;
  if (cmd.type === "start") startGame().catch(hostError);
  else if (cmd.type === "next") onNextStep();
  else if (cmd.type === "judge") resolveJudge(cmd).catch(hostError);
  else if (cmd.type === "dq") toggleDq(cmd.target);
  else if (cmd.type === "skip") skipPhase().catch(hostError);
  else if (cmd.type === "crown") setMod(cmd.target);
  else if (cmd.type === "reroll") rerollTod().catch(hostError);
  else if (cmd.type === "pause") { if (S.players[cmd.target]) givePlayerPatch(cmd.target, { out: !S.players[cmd.target].out }); }
  else if (["shot", "sip", "back", "fwd"].includes(cmd.type)) { H.itemQueue.push({ mod: true, ...cmd }); processItemQueue().catch(hostError); }
}
function hostError(err) { console.error(err); toast("Error: " + (err.code || err.message)); }

async function skipPhase() {
  if (H.phase === "question") await closeQuestion(true);
  else if (H.phase === "minigame") await closeMinigame();
  else if (H.phase === "social") await closeSocial([], "⏭️ El moderador saltó este reto");
}

// Bloques de moderación compartidos entre la TV y el celular del moderador.
function judgeHtml(j) {
  if (!j) return "";
  if (j.kind === "comply") {
    const p = S.players[j.uid] || { avatar: "", name: "" };
    return `<div class="judge-box"><div class="feed-title">👑 Moderador: ¿${nameHtml(p)} cumplió?</div>
      <div class="grid-2"><button type="button" class="btn btn-green push-btn" data-judge="ok">✅ Sí cumplió</button>
      <button type="button" class="btn btn-red push-btn" data-judge="no">❌ No cumplió</button></div>
      <button type="button" class="btn btn-ghost btn-sm btn-block mt-05" data-reroll="1">🔄 Cambiar tarjeta</button></div>`;
  }
  return `<div class="judge-box"><div class="feed-title">👑 Moderador: toca a quien perdió</div>
    <div class="roster-grid">${gamers().map((p) => `<button type="button" class="roster-chip" data-judge="${p.uid}">${nameHtml(p)}</button>`).join("")}</div>
    <button type="button" class="btn btn-ghost btn-sm btn-block mt-05" data-judge="none">Nadie perdió</button></div>`;
}
function dqHtml(rank) {
  if (!rank || !rank.length) return "";
  return `<div class="judge-box"><div class="feed-title">👑 Moderador: ¿alguien hizo trampa? Tócalo para quitarle el premio</div>
    <div class="roster-grid">${rank.map((r) => {
      const p = S.players[r.uid];
      return p ? `<button type="button" class="roster-chip ${r.dq ? "dq" : "done"}" data-dq="${r.uid}">${nameHtml(p)}<span class="chip-level">${escapeHtml(r.text)}</span></button>` : "";
    }).join("")}</div></div>`;
}
function bindModeration(box) {
  const j = S.state && S.state.judge;
  box.querySelectorAll("[data-judge]").forEach((b) => b.addEventListener("click", () => {
    const v = b.getAttribute("data-judge");
    box.querySelectorAll("[data-judge]").forEach((x) => { x.disabled = true; });
    sendMod(j.kind === "comply" ? { type: "judge", id: j.id, ok: v === "ok" } : { type: "judge", id: j.id, target: v });
  }));
  box.querySelectorAll("[data-dq]").forEach((b) => b.addEventListener("click", () => sendMod({ type: "dq", target: b.getAttribute("data-dq") })));
  box.querySelectorAll("[data-reroll]").forEach((b) => b.addEventListener("click", () => sendMod({ type: "reroll" })));
}
async function sendMod(cmd) {
  SFX.click();
  if (S.role === "host") { handleModCmd({ ...cmd, uid: S.cfg.modUid }); return; }
  try { await push(rref("modCmd"), { ...cmd, uid: S.uid, at: Date.now() }); }
  catch (err) { toast("No se envió, intenta otra vez."); }
}

async function resolveJudge(cmd) {
  const st = S.state;
  const j = st && st.judge;
  if (H.phase !== "social" || !j || j.id !== cmd.id) return;
  if (j.kind === "comply") {
    const p = S.players[j.uid];
    if (cmd.ok) await closeSocial([], `✅ ${nameOf(p)} cumplió y avanza 2 casillas`, [{ uid: j.uid, steps: 2 }]);
    else await closeSocial([j.uid], `❌ ${nameOf(p)} no cumplió`);
  } else {
    const p = S.players[cmd.target];
    await closeSocial(p ? [cmd.target] : [], p ? `😅 Perdió ${nameOf(p)}` : "🙌 Nadie perdió");
  }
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
  const target = Math.max(1, Math.min(goal(), pos + delta));
  const dir = target > pos ? 1 : -1;
  if (target === pos) return;
  await setEvent(`${nameOf(p)} ${dir > 0 ? "avanza" : "retrocede"} ${plural(Math.abs(target - pos), "casilla")}: ${pos} ➜ ${target}`);
  markTrail(pos);
  while (pos !== target) {
    pos += dir;
    H.displayPos[uid] = pos;
    renderTokens();
    markTrail(pos);
    bounceToken(uid);
    SFX.hop();
    await sleep(STEP_DELAY_MS);
  }
  await setPos(uid, target);
  if (target >= goal() && !H.winner) H.winner = uid;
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
  if (type === "tod") {
    hostLog(`🎭 ${who} cayó en Verdad o Reto: le toca en el siguiente mini reto`);
    H.forcedTod = uid;
    SFX.item();
  } else if (type === "shot") {
    await punish(uid, 3, "por caer en la Casilla Shot");
  } else if (type === "star") {
    SFX.star();
    await givePlayerPatch(uid, { stars: (p.stars || 0) + 1 });
    hostLog(`⭐ ${who} cayó en Casilla Estrella: +1 estrella y +2 casillas`);
    await sleep(400);
    await walk(uid, 2);
  } else if (type === "pipe") {
    const next = TILES.pipe.find((t) => t > pos && t < goal());
    if (next) {
      hostLog(`🟢 ${who} entró a la Tubería Warp: ¡salta de la ${pos} a la ${next}!`);
      await setEvent(`🟢 ${nameOf(p)} tomó un atajo: ${pos} ➜ ${next}`);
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
    if (gamers().filter((x) => x.uid !== uid).length > 0) {
      hostLog(`🏴‍☠️ ${who} cayó en Casilla Pirata: ¡elegirá a quién robar!`);
      stealQueue.push(uid);
    }
  }
  renderLeaderboard();
}

// Mueve a los jugadores en orden, aplica casillas y robos. Devuelve true si alguien ganó.
async function runMovePipeline(moves) {
  while (H.busy) await sleep(100);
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
  if (!H.winner) await processItemQueue();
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
  await setEvent(`🏴‍☠️ ${stealers.map((u) => nameOf(S.players[u])).join(" y ")} elige a quién robarle 3 casillas`);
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
    const others = gamers().filter((x) => x.uid !== uid);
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
  await writeState({ phase: "resolving", stealers: null });
}

// ---------------------------------------------------------------------------
// 12. ANFITRIÓN: ÍTEMS USADOS DESDE EL CELULAR
// ---------------------------------------------------------------------------
async function processItemQueue() {
  if (S.role !== "host" || H.busy || ["finished", "lobby", "starting"].includes(H.phase)) return;
  H.busy = true;
  while (H.itemQueue.length && !H.winner) {
    const use = H.itemQueue.shift();
    if (use.mod) { await applyModAction(use); continue; }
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
  if (H.winner && !["resolving", "awarding", "steal"].includes(H.phase)) await finishGame();
}

// Acciones libres del moderador: mandar tragos y dar o quitar casillas.
async function applyModAction(cmd) {
  const p = S.players[cmd.target];
  if (!p) return;
  if (cmd.type === "shot" || cmd.type === "sip") {
    if (S.cfg.drinks) await punish(cmd.target, cmd.type === "shot" ? 3 : 1, "por orden del moderador", false);
    return;
  }
  hostLog(`👑 El moderador ${cmd.type === "back" ? "le quitó" : "le dio"} 2 casillas a ${nameHtml(p)}`);
  await walk(cmd.target, cmd.type === "back" ? -2 : 2);
}

// ---------------------------------------------------------------------------
// 13. ANFITRIÓN: MINI RETOS (DE CELULAR Y DE GRUPO)
// ---------------------------------------------------------------------------
function weightedPick(defs, keys, recent) {
  const fresh = keys.filter((k) => !recent.includes(k));
  const pool = fresh.length ? fresh : keys;
  let r = Math.random() * pool.reduce((s, k) => s + defs[k].weight, 0);
  for (const k of pool) { r -= defs[k].weight; if (r <= 0) return k; }
  return pool[pool.length - 1];
}

function pickMiniReto() {
  if (H.forcedTod && S.players[H.forcedTod] && !S.players[H.forcedTod].out && S.cfg.social) return { social: "tod" };
  const canSocial = S.cfg.social && gamers().length >= 2;
  const goSocial = canSocial && !H.lastWasSocial && Math.random() < 0.8;
  H.lastWasSocial = goSocial;
  if (goSocial) {
    const keys = Object.keys(SOCIAL).filter((k) => S.cfg.drinks || !SOCIAL[k].drinks);
    const type = weightedPick(SOCIAL, keys, H.recentSocial);
    H.recentSocial = [type, ...H.recentSocial].slice(0, Math.min(5, keys.length - 1));
    return { social: type };
  }
  const canPhysical = S.cfg.physical && H.round - H.lastPhysical >= PHYSICAL_REST;
  const keys = Object.keys(MINIGAMES).filter((k) => !MINIGAMES[k].physical || (canPhysical && !(k === "jump" && H.jumpDone)));
  const type = weightedPick(MINIGAMES, keys, H.recentMg);
  H.recentMg = [type, ...H.recentMg].slice(0, 6);
  if (MINIGAMES[type].physical) H.lastPhysical = H.round;
  if (type === "jump") H.jumpDone = true;
  return { mg: type };
}

// Reparte tarjetas sin repetir hasta agotar la lista.
function drawCard(deck, list) {
  if (!H.decks[deck] || !H.decks[deck].length) H.decks[deck] = shuffle(list);
  return H.decks[deck].pop();
}

async function startMinigame() {
  await setNext(null);
  const pick = pickMiniReto();
  if (pick.social) { await startSocial(pick.social); return; }
  const type = pick.mg;
  const def = MINIGAMES[type];
  H.phase = "minigame-intro";
  H.mgSubs = {};
  H.mgDQ = new Set();
  H.mgClosed = false;
  await update(rref(), { mg: null });
  await writeState({ phase: "minigame-intro", event: `🎮 Mini reto para todos: ${def.title}` });
  renderTurnBar();
  SFX.alarm();
  await announce(`${def.emoji} ${def.title}`, 2000);
  const startAt = serverNow() + 4000;
  const endsAt = startAt + def.duration * 1000;
  const mg = { id: `${H.round}-${type}-${Date.now()}`, type, startAt, endsAt, ...mgData(type) };
  H.mg = mg;
  H.phase = "minigame";
  await writeState({ phase: "minigame", mg, endsAt });
  renderMinigameFeed();
  startHostTimer(endsAt, () => { setTimeout(() => closeMinigame(), 1500); }, true);
  setTimeout(() => { if (H.mg === mg) { SFX.coin(); renderMinigameFeed(); } }, 4100);
}

function mgData(type) {
  if (type === "words") return { letter: pickRandom(WORD_LETTERS) };
  if (type === "color") return { challenge: drawCard("color", PHYSICAL_CHALLENGES) };
  if (type === "letters") return { base: drawCard("letters", Object.keys(party().letras)) };
  if (type === "anagram") {
    return { words: [0, 1, 2].map(() => {
      const card = drawCard("anagram", party().anagramas);
      let mix;
      do { mix = shuffle(card[0].split("")).join(""); } while (mix === card[0]);
      return { mix, hint: card[1], ok: [card[0]].concat(card[2] ? card[2].split(" ") : []) };
    }) };
  }
  if (type === "math") return { ops: Array.from({ length: 20 }, (_, i) => makeOperation(i)) };
  if (type === "target") return makeTarget();
  if (type === "memory") return { digits: [4, 5, 6, 7, 8].map((n) => Array.from({ length: n }, () => randInt(0, 9)).join("")) };
  return {};
}

function makeOperation(i) {
  const hard = i >= 5;
  const kind = pickRandom(["+", "-", "×"]);
  let a = randInt(hard ? 15 : 5, hard ? 80 : 30);
  let b = randInt(hard ? 11 : 3, hard ? 60 : 20);
  if (kind === "×") { a = randInt(3, hard ? 15 : 9); b = randInt(3, 9); }
  if (kind === "-" && b > a) [a, b] = [b, a];
  const ans = kind === "+" ? a + b : kind === "-" ? a - b : a * b;
  const opts = new Set([ans]);
  while (opts.size < 4) { const o = ans + pickRandom([-10, -3, -2, -1, 1, 2, 3, 10]); if (o >= 0) opts.add(o); }
  return { t: `${a} ${kind} ${b}`, ans, opts: shuffle([...opts]) };
}

function applyOp(a, op, b) { return op === "+" ? a + b : op === "-" ? a - b : a * b; }

// Cuatro números y una meta que siempre se puede lograr usándolos todos.
function makeTarget() {
  for (;;) {
    const nums = Array.from({ length: 4 }, () => randInt(1, 10));
    let acc = nums[0];
    let ok = true;
    const steps = [];
    for (let i = 1; i < 4; i++) {
      const op = pickRandom(["+", "-", "×"]);
      const r = applyOp(acc, op, nums[i]);
      if (r <= 0) { ok = false; break; }
      steps.push(`${acc} ${op} ${nums[i]} = ${r}`);
      acc = r;
    }
    if (ok && acc >= 12 && acc <= 60) return { nums: shuffle(nums), target: acc, solution: steps.join(", ") };
  }
}

function mgTargetText(mg) {
  if (mg.type === "words") return `<div class="big-letter">${mg.letter}</div><p>Palabras de 3 letras o más que empiecen con <strong>${mg.letter}</strong></p>`;
  if (mg.type === "letters") return `<div class="letter-row">${mg.base.split("").map((c) => `<span class="letter-tile">${c.toUpperCase()}</span>`).join("")}</div>`;
  if (mg.type === "target") return `<div class="big-letter">🎯 ${mg.target}</div><div class="letter-row">${mg.nums.map((n) => `<span class="letter-tile">${n}</span>`).join("")}</div>`;
  if (mg.type === "color") return `<p class="tv-question">${escapeHtml(mg.challenge)}</p>`;
  if (mg.type === "clock") return `<p class="tv-question">🎯 Meta: 7.00 s</p>`;
  return "";
}

function waitingChips(list, doneMap) {
  return `<div class="roster-grid compact">${list.map((p) => `<div class="roster-chip ${doneMap[p.uid] ? "done" : "pending"}">${nameHtml(p)}${doneMap[p.uid] ? " ✅" : ""}</div>`).join("")}</div>`;
}

function renderMinigameFeed() {
  if (H.phase !== "minigame" || !H.mg) return;
  const def = MINIGAMES[H.mg.type];
  const started = serverNow() >= H.mg.startAt;
  popup(`mg-${H.mg.id}`, `${def.emoji} ${def.title}`, `
    <div class="mg-board-banner"><p class="tv-rules">${def.desc}</p>${mgTargetText(H.mg)}
      <p class="mt-05"><strong>${started ? "¡YA! 🚀 Jueguen en su celular" : "Prepárense… ⏳"}</strong></p></div>
    <div class="feed-title">📨 Terminaron ${Object.keys(H.mgSubs).length} de ${gamers().length}</div>${waitingChips(gamers(), H.mgSubs)}`);
}

function checkAllMgSubmitted() {
  if (H.phase !== "minigame" || H.mgClosed) return;
  const expected = activePlayers();
  if (expected.length > 0 && expected.every((p) => H.mgSubs[p.uid])) setTimeout(() => closeMinigame(), 900);
}

function mgEntries() {
  const def = MINIGAMES[H.mg.type];
  return Object.entries(H.mgSubs)
    .filter(([uid, sub]) => S.players[uid] && sub && typeof sub.score === "number" && !sub.fail)
    .map(([uid, sub]) => ({ uid, score: sub.score, at: sub.at || 0, extra: sub.extra || {} }))
    .sort((a, b) => (def.better === "high" ? b.score - a.score : a.score - b.score) || a.at - b.at);
}
function computeMgRanking() { return mgEntries().filter((r) => !H.mgDQ.has(r.uid)); }

function formatMgScore(type, score, extra) {
  const list = extra.words && extra.words.length ? ` (${extra.words.slice(0, 8).join(", ")}${extra.words.length > 8 ? "…" : ""})` : "";
  if (type === "mash") return `${score} toques`;
  if (type === "words") return plural(score, "palabra") + list;
  if (type === "letters") return plural(score, "punto") + list;
  if (type === "anagram") return `${plural(extra.n || 0, "palabra")} en ${(extra.ms / 1000).toFixed(1)} s`;
  if (type === "math" || type === "stroop") return plural(score, "acierto");
  if (type === "memory") return `${score} dígitos`;
  if (type === "reflex") return `${score} ms`;
  if (type === "clock") return `${(extra.time / 1000).toFixed(2)} s (±${(score / 1000).toFixed(2)})`;
  return `${(score / 1000).toFixed(1)} s`;
}

async function closeMinigame() {
  if (H.mgClosed || H.phase !== "minigame") return;
  H.mgClosed = true;
  stopHostTimer();
  H.phase = "mg-results";
  await writeState({ phase: "mg-results", event: `🏅 Resultados de ${MINIGAMES[H.mg.type].title}` });
  renderTurnBar();
  await renderMgResults();
  await setNext("🏅 Entregar premios", "award");
}

async function renderMgResults() {
  const def = MINIGAMES[H.mg.type];
  const entries = mgEntries();
  S.state.mgRank = entries.map((r) => ({ uid: r.uid, text: formatMgScore(H.mg.type, r.score, r.extra), dq: H.mgDQ.has(r.uid) }));
  const ranking = computeMgRanking();
  const missing = gamers().filter((p) => !entries.some((r) => r.uid === p.uid));
  const rows = ranking.map((r, i) => `<div class="lb-row ${i === 0 ? "first" : ""}"><span>${MEDALS[i] || (i + 1) + "."} ${nameHtml(S.players[r.uid])}</span>
    <span>${escapeHtml(formatMgScore(H.mg.type, r.score, r.extra))}${i < 3 ? ` · <strong>+${MG_PRIZES[i]}</strong>` : ""}</span></div>`).join("");
  const solution = H.mg.type === "anagram" ? `Eran: ${H.mg.words.map((w) => w.ok[0]).join(", ")}` : H.mg.type === "target" ? `Una solución: ${H.mg.solution}` : "";
  popup(`mgr-${H.mg.id}`, `🏅 ${def.title}`, `<div class="leaderboard-list">${rows || "<p>Nadie logró un resultado válido.</p>"}</div>
    ${solution ? `<p class="text-sm mt-05">💡 ${escapeHtml(solution)}</p>` : ""}
    ${missing.length ? `<p class="text-sm mt-05">💤 Sin resultado: ${missing.map(nameHtml).join(", ")}</p>` : ""}`);
  await writeState({ mgRank: S.state.mgRank });
}

function toggleDq(uid) {
  if (H.phase !== "mg-results") return;
  if (H.mgDQ.has(uid)) H.mgDQ.delete(uid); else H.mgDQ.add(uid);
  renderMgResults().catch(hostError);
}

async function awardMinigame() {
  await setNext(null);
  H.phase = "awarding";
  const title = MINIGAMES[H.mg.type].title;
  await writeState({ phase: "awarding", mgRank: null, event: `🏅 Premios de ${title}` });
  renderTurnBar();
  popup(`aw-${H.round}`, "🏅 Premios", "", { log: true });
  hostLog(`🏅 Premios de ${title}:`, true);
  const ranking = computeMgRanking();
  const moves = [];
  const patch = {};
  gamers().forEach((p) => {
    const place = ranking.findIndex((r) => r.uid === p.uid);
    const prize = place >= 0 && place < 3 ? MG_PRIZES[place] : 0;
    patch[`players/${p.uid}/lastMg`] = { round: H.round, place: place + 1, prize };
  });
  ranking.slice(0, 3).forEach((r, i) => {
    moves.push({ uid: r.uid, steps: MG_PRIZES[i] });
    hostLog(`${MEDALS[i]} ${nameHtml(S.players[r.uid])} +${plural(MG_PRIZES[i], "casilla")}`);
  });
  await update(rref(), patch);
  if (moves.length) SFX.coin();
  await sleep(700);
  if (await runMovePipeline(moves)) return;
  await endRetos();
}

async function endRetos() {
  H.phase = "round-end";
  await writeState({ phase: "round-end" });
  popup(`end-${H.round}`, "📋 Así quedó el turno", "", { log: true, lb: true });
  const n = S.players[H.nextUid];
  await setNext(n ? `➡️ Sigue ${nameOf(n)}` : "➡️ Siguiente turno", "turn");
}

// --- Juegos de grupo: los modera el moderador o votan todos en su celular ---
async function startSocial(type) {
  const def = SOCIAL[type];
  const uid = type === "tod" && H.forcedTod && S.players[H.forcedTod] ? H.forcedTod : H.turnUid;
  if (type === "tod") H.forcedTod = null;
  H.phase = "minigame-intro";
  H.socialIn = {};
  await update(rref(), { socialIn: null });
  await writeState({ phase: "minigame-intro", event: `${def.emoji} ${def.title}` });
  renderTurnBar();
  SFX.alarm();
  await announce(`${def.emoji} ${def.title}`, 2000);
  const social = { id: `${H.round}-${type}-${Date.now()}`, type, uid, stage: "do", text: "" };
  const p = S.players[uid];
  if (type === "cari") social.text = `Caricachupas… presenta… nombres de… ${drawCard("cari", party().caricachupas)}`;
  if (type === "nunca") social.text = drawCard("nunca", party().nunca);
  if (type === "probable") social.text = drawCard("probable", party().probable);
  if (type === "tod") { social.stage = "pick"; social.text = `${nameOf(p)}, ¿verdad o reto?`; }
  let endsAt = null;
  if (type === "tod" || def.vote) endsAt = serverNow() + SOCIAL_TIME_MS;
  const judge = type === "tod" || def.vote ? null : { id: social.id, kind: "loser" };
  H.social = social;
  H.phase = "social";
  await writeState({ phase: "social", social, judge, endsAt, event: type === "tod" ? social.text : `${def.emoji} ${def.title}${def.vote ? ": contesten en su celular" : `: empieza ${nameOf(p)}`}` });
  renderTurnBar();
  renderSocialFeed();
  if (endsAt) startHostTimer(endsAt, () => (type === "tod" ? pickTod(pickRandom(["verdad", "reto"])) : closeVote()).catch(hostError), true);
}

function renderSocialFeed() {
  const s = H.social;
  if (H.phase !== "social" || !s) return;
  const def = SOCIAL[s.type];
  popup(`so-${s.id}-${s.stage}`, `${def.emoji} ${def.title}`, `<p class="tv-rules">${def.desc}</p>
    ${s.text ? `<p class="tv-question">${escapeHtml(s.text)}</p>` : ""}
    ${def.vote ? waitingChips(gamers(), H.socialIn) : ""}`);
}

function onSocialInput() {
  const s = H.social;
  if (H.phase !== "social" || !s) return;
  if (s.type === "tod" && s.stage === "pick") {
    const v = H.socialIn[s.uid];
    if (v && v.id === s.id) pickTod(v.v).catch(hostError);
    return;
  }
  if (!SOCIAL[s.type].vote) return;
  renderSocialFeed();
  const expected = activePlayers();
  if (expected.length && expected.every((p) => H.socialIn[p.uid])) closeVote().catch(hostError);
}

function todCard(kind) {
  const b = party();
  const spicy = S.cfg.spicy;
  return kind === "verdad"
    ? drawCard("verdad" + spicy, spicy ? b.verdades.concat(b.verdadesPicantes) : b.verdades)
    : drawCard("reto" + spicy, spicy ? b.retos.concat(b.retosPicantes) : b.retos);
}
async function pickTod(kind) {
  const s = H.social;
  if (H.phase !== "social" || s.type !== "tod" || s.stage !== "pick") return;
  stopHostTimer();
  s.stage = "do";
  s.choice = kind === "verdad" ? "verdad" : "reto";
  await showTod();
}
async function rerollTod() {
  if (H.phase === "social" && H.social.type === "tod" && H.social.stage === "do") await showTod();
}
async function showTod() {
  const s = H.social;
  const p = S.players[s.uid];
  s.text = todCard(s.choice);
  const label = s.choice === "verdad" ? "🗣️ Verdad" : "🔥 Reto";
  await writeState({ social: s, endsAt: null, judge: { id: s.id, kind: "comply", uid: s.uid }, event: `${label} para ${nameOf(p)}` });
  renderTurnBar();
  popup(`so-${s.id}-${s.text}`, `${label} para ${nameOf(p)}`, `<p class="tv-question">${escapeHtml(s.text)}</p>`);
}

async function closeVote() {
  const s = H.social;
  if (H.phase !== "social" || !SOCIAL[s.type].vote) return;
  const votes = Object.entries(H.socialIn).filter(([uid, v]) => S.players[uid] && v && v.id === s.id);
  if (s.type === "nunca") {
    const yes = votes.filter(([, v]) => v.v === "si").map(([uid]) => uid);
    await closeSocial(yes, yes.length ? `🙋 Sí lo han hecho: ${yes.map((u) => nameOf(S.players[u])).join(", ")}` : "😇 Nadie lo ha hecho… o nadie confesó", [], 1);
    return;
  }
  const count = {};
  votes.forEach(([, v]) => { if (S.players[v.v]) count[v.v] = (count[v.v] || 0) + 1; });
  const max = Math.max(0, ...Object.values(count));
  let top = Object.keys(count).filter((u) => count[u] === max);
  if (top.length > 2) top = []; // empate múltiple: nadie paga
  await closeSocial(top, top.length ? `🗳️ El grupo eligió a ${top.map((u) => nameOf(S.players[u])).join(" y ")} (${plural(max, "voto")})` : "🗳️ Empate: esta vez nadie paga", [], 1);
}

async function closeSocial(losers, summary, moves = [], level = 2) {
  if (H.phase !== "social") return;
  H.phase = "awarding";
  stopHostTimer();
  const title = SOCIAL[H.social.type].title;
  await writeState({ phase: "awarding", social: null, judge: null, endsAt: null, event: summary });
  renderTurnBar();
  popup(`sor-${H.social.id}`, `${SOCIAL[H.social.type].emoji} ${title}`, "", { log: true });
  hostLog(escapeHtml(summary), true);
  await sleep(1200);
  // Varios a la vez: un solo anuncio para no alargar el juego.
  const many = losers.length > 1;
  for (const uid of losers) await punish(uid, level, `por ${title}`, true, many);
  if (many && S.cfg.drinks) await announce(`🍻 ¡Salud! ${losers.map((u) => nameOf(S.players[u])).join(", ")}`, 2400);
  if (await runMovePipeline(moves)) return;
  await endRetos();
}

// ---------------------------------------------------------------------------
// 14. ANFITRIÓN: META, PODIO, BORRADO Y REVANCHA
// ---------------------------------------------------------------------------
function finalRanking() {
  return gamers().sort((a, b) => {
    if (a.uid === H.winner) return -1;
    if (b.uid === H.winner) return 1;
    return ((b.pos || 1) + (b.stars || 0)) - ((a.pos || 1) + (a.stars || 0)) || (b.stars || 0) - (a.stars || 0);
  });
}

async function finishGame() {
  if (H.phase === "finished") return;
  stopHostTimer();
  closePopup();
  $("btn-board-next-step").classList.add("hidden");
  H.phase = "finished";
  H.busy = false;
  const ranking = finalRanking();
  const podium = ranking.slice(0, 3).map((p) => p.uid);
  await writeState({ phase: "finished", winner: H.winner, podium, next: null, judge: null, social: null, mgRank: null, event: "🏆 ¡Tenemos campeón!" });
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
      <span>${i + 1}. ${p.avatar} ${escapeHtml(p.name)}</span>
      <span>📍 ${p.pos || 1} + ⭐ ${p.stars || 0} bonus = ${(p.pos || 1) + (p.stars || 0)}${S.cfg.drinks ? ` · 🥃${p.shots || 0} 🍻${p.sips || 0}` : ""}</span>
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
  S.cfg = { ...DEFAULT_CFG };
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
  closePopup();
  resetHostState();
}

async function replayGame() {
  const patch = {};
  playerList().forEach((p) => {
    patch[`players/${p.uid}/pos`] = 1;
    patch[`players/${p.uid}/stars`] = 0;
    patch[`players/${p.uid}/items`] = { shield: 0, double: 0, freeze: 0 };
    patch[`players/${p.uid}/doubleActive`] = false;
    ["shots", "sips", "drink"].forEach((k) => { patch[`players/${p.uid}/${k}`] = null; });
    patch[`players/${p.uid}/lastMg`] = null;
  });
  ["answers", "steal", "mg", "socialIn", "secret", "secretShot", "modCmd", "itemUse"].forEach((k) => { patch[k] = null; });
  patch["config/ready"] = false;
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
  H.lap = st.lap || 1;
  H.turnInLap = st.turnInLap || 0;
  H.played = st.played || {};
  H.turnUid = st.turnUid || null;
  H.nextUid = st.nextUid || null;
  H.lastModShotLap = st.lastModShotLap || 0;
  buildBoard();
  showView("view-board-game");
  H.phase = "round-end";
  await writeState({ phase: "round-end", mg: null, social: null, judge: null, mgRank: null, stealers: null, event: "♻️ Partida recuperada" });
  renderTurnBar();
  await setNext("➡️ Siguiente turno", "turn");
}

async function onNextStep() {
  const action = H.nextAction;
  if (!action) return;
  H.nextAction = null;
  $("btn-board-next-step").disabled = true;
  SFX.click();
  try {
    if (action === "minigame") await startMinigame();
    else if (action === "award") await awardMinigame();
    else await startTurn();
  } catch (err) {
    hostError(err);
    H.nextAction = action;
    $("btn-board-next-step").disabled = false;
  }
}

// ---------------------------------------------------------------------------
// 15. JUGADOR (CELULAR): CONEXIÓN Y SINCRONIZACIÓN
// ---------------------------------------------------------------------------
function me() { return S.players[S.uid] || null; }

// Marca presencia; se vuelve a armar cada vez que el celular se reconecta.
async function armPresence() {
  if (S.role !== "player" || !S.pin || !S.uid) return;
  try {
    await onDisconnect(rref(`players/${S.uid}/online`)).set(false);
    await update(rref(`players/${S.uid}`), { online: true });
  } catch (e) { console.warn(e); }
}

async function enterAsPlayer() {
  S.role = "player";
  clearListeners();
  setPinLabels(S.pin);
  await armPresence();
  listen(rref("meta"), (snap) => {
    if (!snap.exists() && S.role === "player") kickedOut("🛑 El anfitrión terminó la sala. ¡Gracias por jugar!");
  });
  listen(rref("config"), (snap) => {
    S.cfg = { ...DEFAULT_CFG, ...(snap.val() || {}) };
    renderPlayerHud();
    handlePlayerUpdate();
  });
  listen(rref("players"), (snap) => {
    S.players = snap.val() || {};
    renderPlayerHud();
    handlePlayerUpdate();
    showDrink();
  });
  listen(rref(`secret/${S.uid}`), (snap) => {
    P.secret = snap.val();
    if (!P.secret) $("secret-modal").classList.add("hidden");
    renderSecretButton();
  });
  listen(rref("state"), (snap) => {
    S.state = snap.val() || { phase: "lobby", round: 0 };
    handlePlayerUpdate();
  });
  showView("view-mobile-lobby-wait");
}

function kickedOut(msg) {
  clearListeners();
  clearPlayerTimers();
  S.role = null;
  S.state = null;
  S.players = {};
  S.cfg = { ...DEFAULT_CFG };
  P.renderedKey = null;
  P.modKey = null;
  P.secret = null;
  $("secret-modal").classList.add("hidden");
  $("drink-modal").classList.add("hidden");
  setPinLabels(null);
  showView("view-landing");
  toast(msg, 4500);
}

function isMod() { return !!S.uid && S.cfg.modUid === S.uid; }
function iPlay() { return gamers().some((p) => p.uid === S.uid); }

function renderPlayerHud() {
  const p = me();
  if (!p) return;
  $("my-avatar-preview").textContent = p.avatar;
  $("my-name-preview").textContent = p.name;
  $("my-level-badge").textContent = isMod() ? "👑 Eres el moderador" : "🎲 Jugador";
  $("hud-mob-avatar").textContent = p.avatar;
  $("hud-mob-name").textContent = p.name;
  $("hud-mob-pos").textContent = `${Math.min(goal(), p.pos || 1)}/${goal()}`;
  $("hud-mob-stars").textContent = String(p.stars || 0);
  $("tab-mod").classList.toggle("hidden", !isMod());
  if (!isMod() && P.tab === "mod") setTab("play");
  renderItemsBar();
  if (S.role === "player" && S.state && S.state.phase !== "lobby") {
    if (S.boardGoal !== goal() || !$("tile-1")) buildBoard(); else renderTokens();
    $("mob-leaderboard").innerHTML = leaderboardHtml();
  }
}

function setTab(tab) {
  P.tab = tab;
  ["play", "board", "mod"].forEach((t) => {
    $(`tab-${t}`).classList.toggle("selected", t === tab);
    $(`mob-tab-${t}`).classList.toggle("hidden", t !== tab);
  });
  if (tab === "board") {
    const tile = $(`tile-${(me() || {}).pos || 1}`);
    if (tile) tile.scrollIntoView({ block: "center" });
  }
}

function renderTurnStrip() {
  const st = S.state || {};
  const t = S.players[st.turnUid];
  const n = S.players[st.nextUid];
  $("mob-turn-now").innerHTML = t ? (st.turnUid === S.uid ? "🎯 ¡ES TU TURNO!" : `🎯 Turno de ${nameHtml(t)}`) : "";
  $("mob-turn-next").innerHTML = n ? (st.nextUid === S.uid ? "Sigues tú" : `Sigue ${nameHtml(n)}`) : "";
  $("mob-event").textContent = st.event || "";
  $("mob-turn-strip").classList.toggle("mine", st.turnUid === S.uid);
}

// Aviso de trago en el celular de quien le toca.
function showDrink() {
  const p = me();
  if (!p || !p.drink) return;
  const key = `spt_drink_${S.pin}`;
  if (localStorage.getItem(key) === p.drink.id) return;
  $("drink-title").textContent = `Te toca: ${p.drink.text}`;
  $("drink-why").textContent = p.drink.why || "";
  $("drink-modal").classList.remove("hidden");
  $("btn-drink-ok").onclick = () => {
    localStorage.setItem(key, p.drink.id);
    $("drink-modal").classList.add("hidden");
  };
  if (navigator.vibrate) navigator.vibrate(150);
}

// Todos reciben un sobre igual, sin sonido, para que nadie note quién trae el shot.
function secretKey() { return `spt_secret_${S.pin}_${P.secret ? P.secret.lap : 0}`; }
function renderSecretButton() {
  const show = P.secret && localStorage.getItem(secretKey()) !== "1";
  $("btn-secret").classList.toggle("hidden", !show);
}
function openSecret() {
  if (!P.secret) return;
  const mod = S.players[S.cfg.modUid];
  const pick = P.secret.pick && mod;
  $("secret-title").textContent = pick ? "¡Te tocó el poder!" : "Esta ronda no te tocó";
  $("secret-desc").textContent = pick
    ? `Puedes mandarle un shot a ${mod.name}, el moderador. Nadie sabrá que fuiste tú.`
    : "Otra persona trae el shot secreto. Disimula y no digas nada.";
  $("btn-secret-a").textContent = pick ? "🥃 Mandar el shot" : "😏 Entendido";
  $("btn-secret-b").textContent = pick ? "Perdonarlo" : "Cerrar";
  const close = () => {
    localStorage.setItem(secretKey(), "1");
    $("secret-modal").classList.add("hidden");
    renderSecretButton();
  };
  $("btn-secret-a").onclick = async () => {
    if (pick) {
      try { await push(rref("secretShot"), { lap: P.secret.lap }); }
      catch (err) { toast("No se envió, intenta otra vez."); return; }
    }
    close();
  };
  $("btn-secret-b").onclick = close;
  $("secret-modal").classList.remove("hidden");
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
    const others = gamers().filter((x) => x.uid !== S.uid);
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

// Dibuja un paso una sola vez y lleva al jugador a la pestaña donde debe actuar.
function once(key, tab, fn) {
  if (P.renderedKey === key) return;
  clearPlayerTimers();
  P.renderedKey = key;
  if (tab) setTab(tab);
  fn();
}

function handlePlayerUpdate() {
  if (S.role !== "player") return;
  const st = S.state || { phase: "lobby" };
  if (!me()) return;
  if (st.phase === "lobby") {
    clearPlayerTimers();
    P.renderedKey = "lobby";
    showView("view-mobile-lobby-wait");
    renderLobbyWait();
    return;
  }
  showView("view-mobile-game");
  if (!$("tile-1")) renderPlayerHud();
  renderTurnStrip();
  renderPlayStep(st);
  renderModPanel(st);
}

function renderPlayStep(st) {
  const phase = st.phase;
  const p = me();
  const turn = S.players[st.turnUid];
  const mine = st.turnUid === S.uid;
  if (phase === "finished") {
    const place = (st.podium || []).indexOf(S.uid);
    once(`fin-${st.winner}`, "play", () => {
      if (st.winner === S.uid) { showWait("🏆", "¡GANASTE LA FIESTA!", "Llegaste al Castillo Meta. ¡Eres el campeón!"); SFX.fanfare(); celebrate(); }
      else if (place >= 0) showWait(MEDALS[place], `¡Lugar ${place + 1} en el podio!`, "¡Gran partida! Mira el podio en la TV.");
      else showWait("🎉", "¡Fin de la partida!", "Mira el podio final en la pantalla principal.");
    });
    return;
  }
  if (phase === "turn" && turn) {
    once(`turn-${st.round}`, "play", () => {
      showWait(turn.avatar, mine ? "¡Es tu turno!" : `Turno de ${turn.name}`, mine ? "Prepárate, viene tu pregunta." : "Verás la pregunta, pero solo contesta quien tiene el turno.");
      if (mine && navigator.vibrate) navigator.vibrate([150, 80, 150]);
    });
    return;
  }
  if (phase === "question") {
    const sent = mine && localStorage.getItem(answeredKey(st.round)) === "1";
    once(`q-${st.round}-${sent}`, "play", () => {
      if (sent) showWait("⏳", "¡Respuesta enviada!", "Mira la pantalla principal.");
      else renderQuestion(st, mine);
    });
    return;
  }
  if (phase === "steal") {
    const choosing = st.stealers && st.stealers[S.uid] && P.stealDoneRound !== st.round;
    once(`steal-${st.round}-${!!choosing}`, "play", () => {
      if (choosing) renderStealTargets(st);
      else showWait("🏴‍☠️", "¡Casilla Pirata!", "Van a robar 3 casillas. Mira la pantalla principal.");
    });
    return;
  }
  if (phase === "minigame" && st.mg) {
    if (!iPlay()) { once(`mgno-${st.mg.id}`, null, () => showWait("🎮", MINIGAMES[st.mg.type].title, "Los jugadores están en el mini reto.")); return; }
    if (P.mgDoneId !== st.mg.id) once(`mg-${st.mg.id}`, "play", () => renderMinigamePhone(st.mg));
    else once(`mgwait-${st.mg.id}`, null, () => showWait("📨", "¡Resultado enviado!", "Esperando a que terminen los demás…"));
    return;
  }
  if (phase === "social" && st.social) {
    const s = st.social;
    once(`so-${s.id}-${s.stage}-${s.text}`, "play", () => renderSocialPhone(s));
    return;
  }
  if (phase === "minigame-intro") {
    once(`mgi-${st.round}`, "play", () => showWait("🎮", "¡Mini reto!", "Prepárate y mira la pantalla principal."));
    return;
  }
  if (["mg-results", "awarding", "round-end"].includes(phase)) {
    const lm = p.lastMg;
    const won = lm && lm.round === st.round && lm.prize > 0;
    once(`mgr-${st.round}-${!!won}`, null, () => {
      if (won) showWait(MEDALS[lm.place - 1], `¡Lugar ${lm.place}! +${plural(lm.prize, "casilla")}`, "Tu ficha ya va avanzando en el tablero.");
      else showWait("🏅", "Resultados del mini reto", "Míralos en la pantalla principal.");
    });
    return;
  }
  const r = st.result;
  const rp = r && S.players[r.uid];
  if (!rp) { once(`idle-${st.round}`, null, () => showWait("👀", "Mira la pantalla principal", "")); return; }
  once(`res-${st.round}`, "play", () => {
    const who = r.uid === S.uid ? "Tú" : rp.name;
    showWait(r.ok ? "✅" : "❌",
      r.ok ? `${who === "Tú" ? "¡Avanzas" : `${who} avanza`} ${plural(r.steps, "casilla")}!` : `${who === "Tú" ? "No avanzas" : `${who} no avanza`}`,
      `La respuesta correcta era: ${r.correctText}`);
    if (r.uid === S.uid) { if (r.ok) SFX.coin(); else SFX.wrong(); }
  });
}

function showWait(icon, title, desc) {
  $("mob-result-icon").textContent = icon;
  $("mob-result-title").textContent = title;
  $("mob-result-desc").textContent = desc;
  showMobStep("mob-step-wait");
}

// ---------------------------------------------------------------------------
// 15B. MODERADOR: CONFIGURACIÓN INICIAL Y PESTAÑA DE CONTROL
// ---------------------------------------------------------------------------
function renderLobbyWait() {
  const mod = isMod();
  $("setup-card").classList.toggle("hidden", !mod);
  const boss = S.players[S.cfg.modUid];
  $("lobby-wait-text").textContent = mod
    ? "Fuiste el primero en conectarte: tú pones las reglas y decides quién cumple."
    : boss ? `👑 ${boss.name} es el moderador. ${S.cfg.ready ? "Ya casi empezamos…" : "Está eligiendo las reglas…"}` : "Esperando a que inicien la partida…";
  if (mod && !P.setupOpen) { P.setupOpen = true; renderSetup($("setup-body"), true); }
  if (!mod) P.setupOpen = false;
  $("setup-players").innerHTML = mod ? `<div class="feed-title mt-1">Conectados (${playerList().length})</div><div class="roster-grid compact">${playerList().map((p) => `<div class="roster-chip">${nameHtml(p)}</div>`).join("")}</div>` : "";
}

const SETUP_QUESTIONS = [
  { key: "drinks", adult: true, label: "🍻 ¿Incluir juegos para beber y castigos de tomar?" },
  { key: "secretShot", adult: true, needs: "drinks", label: "🤫 ¿Permitir shots secretos al moderador?" },
  { key: "spicy", adult: true, needs: "social", label: "🌶️ ¿Incluir preguntas y retos picantes?" },
  { key: "social", label: "🎭 ¿Incluir verdad o reto, caricachupas y juegos de grupo?" },
  { key: "physical", label: "🦘 ¿Incluir retos físicos? (salen muy poco)" },
  { key: "modPlays", label: "👑 ¿El moderador también juega?" }
];

function renderSetup(box, initial) {
  const draft = { ...S.cfg };
  const allowed = (q) => (!q.adult || draft.youngest >= ADULT_AGE) && (!q.needs || draft[q.needs]);
  const draw = () => {
    const known = draft.youngest > 0;
    box.innerHTML = `
      <div class="form-group"><label for="setup-age">¿Cuántos años tiene la persona más joven que va a jugar?</label>
        <input type="number" id="setup-age" min="1" max="99" inputmode="numeric" placeholder="Ej. 25" value="${known ? draft.youngest : ""}" /></div>
      ${known && draft.youngest < ADULT_AGE ? `<p class="setup-note">Hay menores de ${ADULT_AGE}: los juegos para beber y los picantes quedan apagados.</p>` : ""}
      ${SETUP_QUESTIONS.map((q) => `<div class="setup-row${allowed(q) ? "" : " off"}"><span>${q.label}</span>
        <span class="yesno"><button type="button" data-set="${q.key}" data-v="1" class="${allowed(q) && draft[q.key] ? "on" : ""}" ${allowed(q) ? "" : "disabled"}>Sí</button>
        <button type="button" data-set="${q.key}" data-v="" class="${allowed(q) && draft[q.key] ? "" : "on"}" ${allowed(q) ? "" : "disabled"}>No</button></span></div>`).join("")}
      ${initial ? `<div class="setup-row"><span>🏁 ¿De cuántas casillas es el tablero?</span><span class="yesno">
        ${GOALS.map((g) => `<button type="button" data-goal="${g}" class="${draft.goal === g ? "on" : ""}">${g}</button>`).join("")}</span></div>` : ""}
      <button type="button" class="btn btn-green btn-lg btn-block push-btn mt-1" data-save="1" ${known ? "" : "disabled"}>${initial ? "🏁 Guardar y comenzar" : "💾 Guardar cambios"}</button>
      ${initial ? `<p class="text-sm text-muted mt-05">Comienza cuando ya estén todos conectados.</p>` : ""}`;
    const age = box.querySelector("#setup-age");
    age.addEventListener("change", () => {
      const v = Math.max(0, Math.min(99, parseInt(age.value, 10) || 0));
      const wasAdult = draft.youngest >= ADULT_AGE;
      draft.youngest = v;
      if (v < ADULT_AGE) { draft.drinks = false; draft.spicy = false; draft.secretShot = false; }
      else if (!wasAdult) { draft.drinks = true; draft.secretShot = true; }
      draw();
    });
    age.addEventListener("input", () => { if (age.value.length >= 2) age.blur(); });
    box.querySelectorAll("[data-set]").forEach((b) => b.addEventListener("click", () => { draft[b.getAttribute("data-set")] = !!b.getAttribute("data-v"); SFX.click(); draw(); }));
    box.querySelectorAll("[data-goal]").forEach((b) => b.addEventListener("click", () => { draft.goal = Number(b.getAttribute("data-goal")); SFX.click(); draw(); }));
    box.querySelector("[data-save]").addEventListener("click", async (e) => {
      e.target.disabled = true;
      const out = { ready: true, youngest: draft.youngest };
      SETUP_QUESTIONS.forEach((q) => { out[q.key] = !!(allowed(q) && draft[q.key]); });
      if (initial) out.goal = draft.goal;
      try {
        await update(rref("config"), out);
        if (initial) await sendMod({ type: "start" });
        else toast("✅ Reglas actualizadas");
      } catch (err) { toast("No se guardó, intenta otra vez."); }
      e.target.disabled = false;
    });
  };
  draw();
}

function renderModPanel(st) {
  if (!isMod()) return;
  const judge = st.judge;
  // Lleva al moderador a su pestaña cuando hay algo que decidir.
  const need = judge ? `j-${judge.id}` : null;
  if (need && P.modNeed !== need) setTab("mod");
  P.modNeed = need;
  $("tab-mod").classList.toggle("alert", !!(judge || st.next));
  const skippable = ["question", "minigame", "social"].includes(st.phase);
  const sel = S.players[P.modSel] ? P.modSel : null;
  const drinks = S.cfg.drinks;
  const html = `
    ${st.next ? `<button type="button" class="btn btn-gold btn-lg btn-block push-btn" data-cmd="next">${escapeHtml(st.next)}</button>` : ""}
    ${st.social && st.social.text ? `<p class="mt-05"><strong>${escapeHtml(st.social.text)}</strong></p>` : ""}
    ${judgeHtml(judge)}${dqHtml(st.mgRank)}
    ${skippable ? `<button type="button" class="btn btn-ghost btn-sm btn-block mt-05" data-cmd="skip">⏭️ Saltar esto</button>` : ""}
    <div class="feed-title mt-1">Quitar casillas o mandar un shot: elige a alguien</div>
    <div class="roster-grid compact">${playerList().map((p) => `<button type="button" class="roster-chip${p.uid === sel ? " picked" : ""}${p.out ? " offline" : ""}" data-sel="${p.uid}">${nameHtml(p)}
      <span class="chip-level">📍${p.pos || 1}${drinks ? ` 🥃${p.shots || 0} 🍻${p.sips || 0}` : ""}${p.sober ? " 🥤" : ""}</span></button>`).join("")}</div>
    ${sel ? `<div class="mod-actions mt-05">
      ${drinks ? `<button type="button" class="btn btn-purple btn-sm" data-act="shot">🥃 Shot</button><button type="button" class="btn btn-blue btn-sm" data-act="sip">🍻 Traguito</button>` : ""}
      <button type="button" class="btn btn-red btn-sm" data-act="back">➖ Quitar 2</button>
      <button type="button" class="btn btn-green btn-sm" data-act="fwd">➕ Dar 2</button>
      <button type="button" class="btn btn-white btn-sm" data-act="pause">${S.players[sel].out ? "▶️ Reactivar" : "💤 Pausar"}</button>
      ${sel !== S.uid ? `<button type="button" class="btn btn-white btn-sm" data-act="crown">👑 Pasar corona</button>` : ""}</div>` : ""}`;
  if (P.modKey === html) return;
  P.modKey = html;
  const box = $("mod-panel");
  box.innerHTML = html;
  bindModeration(box);
  box.querySelectorAll("[data-cmd]").forEach((b) => b.addEventListener("click", () => { b.disabled = true; sendMod({ type: b.getAttribute("data-cmd") }); }));
  box.querySelectorAll("[data-sel]").forEach((b) => b.addEventListener("click", () => {
    const uid = b.getAttribute("data-sel");
    P.modSel = P.modSel === uid ? null : uid;
    SFX.click();
    renderModPanel(S.state);
  }));
  box.querySelectorAll("[data-act]").forEach((b) => b.addEventListener("click", () => {
    const type = b.getAttribute("data-act");
    sendMod({ type, target: sel });
    toast(`✅ Enviado: ${b.textContent} · ${S.players[sel].name}`);
    P.modSel = null;
    renderModPanel(S.state);
  }));
}

function toggleRules() {
  const box = $("mod-rules");
  const open = box.classList.toggle("hidden");
  if (!open) renderSetup(box, false);
}

// ---------------------------------------------------------------------------
// 16. JUGADOR: PREGUNTA (todos la ven, solo contesta el del turno)
// ---------------------------------------------------------------------------
function renderQuestion(st, mine) {
  const q = bank()[st.qIdx];
  if (!q) { showWait("⚠️", "No se encontró la pregunta", "Recarga la página."); return; }
  const turn = S.players[st.turnUid] || { avatar: "", name: "" };
  $("mob-q-category").textContent = mine ? "🎯 ¡CONTESTA TÚ!" : `👀 Contesta ${nameOf(turn)}`;
  $("mob-q-level").textContent = `${"⭐".repeat(q.d)} · +${plural(q.d, "casilla")}`;
  $("mob-q-text").textContent = q.q;
  const box = $("mob-q-options");
  box.innerHTML = "";
  box.classList.toggle("readonly", !mine);
  let locked = !mine;
  const lock = (on) => box.querySelectorAll("button").forEach((x) => { x.disabled = on; });
  q.opts.forEach((opt, i) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = `btn btn-lg btn-block push-btn opt-arcade-btn opt-${i}`;
    b.innerHTML = `<span class="opt-letter">${LETTERS[i]}</span><span>${escapeHtml(opt)}</span>`;
    b.disabled = !mine;
    b.addEventListener("click", async () => {
      if (locked) return;
      locked = true;
      b.classList.add("chosen");
      lock(true);
      SFX.click();
      try {
        await set(rref(`answers/${st.round}/${S.uid}`), { choice: i, at: Date.now() });
        localStorage.setItem(answeredKey(st.round), "1");
        handlePlayerUpdate();
      } catch (err) {
        locked = false;
        lock(false);
        toast("No se envió tu respuesta, intenta de nuevo.");
      }
    });
    box.appendChild(b);
  });
  showMobStep("mob-step-question");
  if (mine) SFX.alarm();
  const fill = $("mob-q-timer-fill");
  P.timerId = setInterval(() => {
    const left = st.endsAt - serverNow();
    const pct = Math.max(0, Math.min(100, (left / QUESTION_TIME_MS) * 100));
    fill.style.width = pct + "%";
    fill.style.background = pct > 50 ? "var(--green)" : pct > 25 ? "var(--gold)" : "var(--red)";
    if (left <= 0) { clearInterval(P.timerId); P.timerId = null; locked = true; lock(true); }
  }, 150);
}

// ---------------------------------------------------------------------------
// 16B. JUGADOR: JUEGOS DE GRUPO
// ---------------------------------------------------------------------------
function renderSocialPhone(s) {
  const def = SOCIAL[s.type];
  const area = $("mob-mg-area");
  $("mob-mg-title").textContent = `${def.emoji} ${def.title}`;
  $("mob-mg-desc").textContent = def.desc;
  let html = `<p class="social-card">${escapeHtml(s.text || "Sigan las instrucciones en voz alta.")}</p>`;
  const picking = s.type === "tod" && s.stage === "pick";
  if (picking && s.uid === S.uid) html += `<div class="grid-2 mt-1"><button type="button" class="btn btn-blue btn-lg push-btn" data-in="verdad">🗣️ Verdad</button><button type="button" class="btn btn-red btn-lg push-btn" data-in="reto">🔥 Reto</button></div>`;
  if (def.vote && iPlay()) {
    html += s.type === "nunca"
      ? `<div class="grid-2 mt-1"><button type="button" class="btn btn-red btn-lg push-btn" data-in="si">🙋 Yo sí</button><button type="button" class="btn btn-green btn-lg push-btn" data-in="no">😇 Yo nunca</button></div>`
      : `<div class="roster-grid compact mt-1">${gamers().map((p) => `<button type="button" class="roster-chip" data-in="${p.uid}">${nameHtml(p)}</button>`).join("")}</div>`;
  }
  area.innerHTML = html;
  showMobStep("mob-step-minigame");
  area.querySelectorAll("[data-in]").forEach((b) => b.addEventListener("click", async () => {
    area.querySelectorAll("[data-in]").forEach((x) => { x.disabled = true; });
    b.classList.add("picked");
    SFX.click();
    try { await set(rref(`socialIn/${S.uid}`), { id: s.id, v: b.getAttribute("data-in") }); }
    catch (err) { area.querySelectorAll("[data-in]").forEach((x) => { x.disabled = false; }); toast("No se envió, intenta otra vez."); }
  }));
}

// ---------------------------------------------------------------------------
// 17. JUGADOR: CASILLA PIRATA (ELEGIR RIVAL)
// ---------------------------------------------------------------------------
function renderStealTargets(st) {
  const others = gamers().filter((x) => x.uid !== S.uid).sort((a, b) => (b.pos || 1) - (a.pos || 1));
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

// Igual que mgEndTimer, pero busca la etiqueta en cada paso porque estos retos redibujan la pantalla.
function mgLiveTimer(mg, onEnd) {
  const iv = setInterval(() => {
    const left = mg.endsAt - serverNow();
    const el = $("mg-time");
    if (el) el.textContent = `⏱️ ${Math.max(0, left / 1000).toFixed(1)} s`;
    if (left <= 0) { clearInterval(iv); onEnd(); }
  }, 100);
  P.mgTimers.push(iv);
}

function renderMinigamePhone(mg) {
  const def = MINIGAMES[mg.type];
  $("mob-mg-title").textContent = `${def.emoji} ${def.title}`;
  $("mob-mg-desc").textContent = mg.type === "color" ? mg.challenge : def.desc;
  showMobStep("mob-step-minigame");
  if (serverNow() > mg.endsAt) { submitMg(mg, null, null, true); return; }
  const handlers = { mash: mgMash, words: mgWords, reflex: mgReflex, clock: mgClock, jump: mgReady, color: mgReady, anagram: mgAnagram, letters: mgLetters, math: mgQuick, stroop: mgQuick, target: mgTarget, order: mgOrder, memory: mgMemory };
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
      <div class="mg-timer mt-05" id="mg-time">⏱️ 20.0 s</div>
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

// 7. Arma la Palabra: tres palabras con letras revueltas
function mgAnagram(mg) {
  mgCountdown(mg, () => {
    const area = $("mob-mg-area");
    let n = 0;
    let lastMs = mg.endsAt - mg.startAt;
    const finish = () => submitMg(mg, n ? n * 1e6 - lastMs : null, { n, ms: lastMs }, !n);
    const next = (i) => {
      if (i >= mg.words.length) { finish(); return; }
      const w = mg.words[i];
      const used = [];
      const draw = () => {
        area.innerHTML = `<div class="mg-timer" id="mg-time"></div><p class="mt-05">Palabra ${i + 1} de ${mg.words.length} · Pista: <strong>${escapeHtml(w.hint)}</strong></p>
          <div class="letter-row slots">${w.mix.split("").map((_, k) => `<span class="letter-tile ${used[k] != null ? "" : "empty"}">${used[k] != null ? w.mix[used[k]].toUpperCase() : ""}</span>`).join("")}</div>
          <div class="letter-row mt-1">${w.mix.split("").map((c, k) => `<button type="button" class="letter-tile" data-l="${k}" ${used.includes(k) ? "disabled" : ""}>${c.toUpperCase()}</button>`).join("")}</div>
          <div class="grid-2 mt-1"><button type="button" class="btn btn-white" data-undo="1">⌫ Borrar</button><button type="button" class="btn btn-ghost" data-skip="1">Pasar ⏭️</button></div>`;
        area.querySelectorAll("[data-l]").forEach((b) => b.addEventListener("click", () => {
          used.push(Number(b.getAttribute("data-l")));
          SFX.click();
          if (used.length === w.mix.length) {
            if (w.ok.includes(used.map((k) => w.mix[k]).join(""))) { n += 1; lastMs = Math.round(serverNow() - mg.startAt); SFX.coin(); next(i + 1); return; }
            SFX.wrong();
            toast("Esa no es, intenta otra vez");
            used.length = 0;
          }
          draw();
        }));
        area.querySelector("[data-undo]").addEventListener("click", () => { used.pop(); draw(); });
        area.querySelector("[data-skip]").addEventListener("click", () => next(i + 1));
      };
      draw();
    };
    next(0);
    mgLiveTimer(mg, finish);
  });
}

// 8. Letras Locas: forma muchas palabras con las mismas letras
function mgLetters(mg) {
  const valid = new Set((party().letras[mg.base] || "").split(" "));
  mgCountdown(mg, () => {
    const area = $("mob-mg-area");
    const words = [];
    let points = 0;
    let letters = mg.base.split("").map((c, k) => ({ c, k }));
    let used = [];
    area.innerHTML = `<div class="mg-timer" id="mg-time"></div><div class="letter-row slots" id="lt-slots"></div><div class="letter-row mt-05" id="lt-keys"></div>
      <div class="mod-actions mt-1"><button type="button" class="btn btn-white" id="lt-undo">⌫</button><button type="button" class="btn btn-white" id="lt-mix">🔀</button><button type="button" class="btn btn-green" id="lt-ok">✅ Va</button></div>
      <p class="mt-05"><strong id="lt-pts">0</strong> puntos</p><div class="word-chips mt-05" id="lt-words"></div>`;
    const draw = () => {
      $("lt-slots").innerHTML = used.map((k) => `<span class="letter-tile">${mg.base[k].toUpperCase()}</span>`).join("") || `<span class="text-muted">Toca las letras (mínimo 3)</span>`;
      $("lt-keys").innerHTML = letters.map((l) => `<button type="button" class="letter-tile" data-l="${l.k}" ${used.includes(l.k) ? "disabled" : ""}>${l.c.toUpperCase()}</button>`).join("");
      $("lt-keys").querySelectorAll("[data-l]").forEach((b) => b.addEventListener("click", () => { used.push(Number(b.getAttribute("data-l"))); SFX.click(); draw(); }));
    };
    $("lt-undo").addEventListener("click", () => { used.pop(); draw(); });
    $("lt-mix").addEventListener("click", () => { letters = shuffle(letters); draw(); });
    $("lt-ok").addEventListener("click", () => {
      const w = used.map((k) => mg.base[k]).join("");
      used = [];
      if (words.includes(w)) { toast("¡Ya la escribiste!"); SFX.wrong(); }
      else if (w.length < 3 || !valid.has(w)) { toast(`"${w.toUpperCase()}" no vale`); SFX.wrong(); }
      else {
        words.push(w);
        points += w.length - 2;
        SFX.coin();
        $("lt-pts").textContent = String(points);
        $("lt-words").innerHTML = words.map((x) => `<span class="word-chip">${x}</span>`).join("");
      }
      draw();
    });
    draw();
    mgLiveTimer(mg, () => submitMg(mg, points || null, { words }, !points));
  });
}

// 9 y 10. Respuestas rápidas: Cálculo Relámpago y Colores Traidores
function mgQuick(mg) {
  mgCountdown(mg, () => {
    const area = $("mob-mg-area");
    let score = 0;
    let i = 0;
    const finish = () => submitMg(mg, Math.max(0, score), null);
    const draw = () => {
      let head, opts, right;
      if (mg.type === "math") {
        const op = mg.ops[i];
        if (!op) { finish(); return; }
        head = `<div class="mg-counter">${op.t}</div>`;
        opts = op.opts.map((o) => ({ v: o, t: o }));
        right = op.ans;
      } else {
        const word = pickRandom(INKS);
        const ink = pickRandom(INKS.filter((c) => c !== word));
        head = `<div class="mg-counter stroop" style="color:${ink.hex}">${word.name}</div>`;
        opts = shuffle(INKS).map((c) => ({ v: c.name, t: c.name }));
        right = ink.name;
      }
      area.innerHTML = `<div class="mg-timer" id="mg-time"></div>${head}<div class="grid-2 mt-1">${opts.map((o) => `<button type="button" class="btn btn-white btn-lg" data-o="${o.v}">${o.t}</button>`).join("")}</div>
        <p class="mt-05">Aciertos: <strong>${score}</strong> (cada error resta 1)</p>`;
      area.querySelectorAll("[data-o]").forEach((b) => b.addEventListener("click", () => {
        if (b.getAttribute("data-o") === String(right)) { score += 1; SFX.hop(); } else { score -= 1; SFX.wrong(); }
        i += 1;
        draw();
      }));
    };
    draw();
    mgLiveTimer(mg, finish);
  });
}

// 11. Llega al Número: combina los cuatro números
function mgTarget(mg) {
  mgCountdown(mg, () => {
    const area = $("mob-mg-area");
    let nums, first, op, history;
    const reset = () => { nums = mg.nums.slice(); first = null; op = null; history = []; };
    const draw = () => {
      area.innerHTML = `<div class="mg-timer" id="mg-time"></div><div class="mg-counter">🎯 ${mg.target}</div><p class="text-sm">Toca número, signo y número. Usa los cuatro.</p>
        <div class="letter-row mt-05">${nums.map((n, k) => `<button type="button" class="letter-tile big ${first === k ? "on" : ""}" data-n="${k}">${n}</button>`).join("")}</div>
        <div class="letter-row mt-05">${["+", "-", "×"].map((o) => `<button type="button" class="letter-tile op ${op === o ? "on" : ""}" data-op="${o}">${o}</button>`).join("")}</div>
        <p class="text-sm mt-05">${history.join(" · ")}</p><button type="button" class="btn btn-white btn-block mt-05" data-reset="1">↩️ Empezar de nuevo</button>`;
      area.querySelector("[data-reset]").addEventListener("click", () => { reset(); draw(); });
      area.querySelectorAll("[data-op]").forEach((b) => b.addEventListener("click", () => { op = b.getAttribute("data-op"); SFX.click(); draw(); }));
      area.querySelectorAll("[data-n]").forEach((b) => b.addEventListener("click", () => {
        const k = Number(b.getAttribute("data-n"));
        SFX.click();
        if (first === null || op === null || first === k) { first = k; draw(); return; }
        const r = applyOp(nums[first], op, nums[k]);
        history.push(`${nums[first]} ${op} ${nums[k]} = ${r}`);
        nums = nums.filter((_, x) => x !== first && x !== k).concat(r);
        op = null;
        first = nums.length - 1;
        if (nums.length === 1) {
          if (r === mg.target) { SFX.star(); submitMg(mg, Math.round(serverNow() - mg.startAt), null); return; }
          SFX.wrong();
          toast(`Te dio ${r}. ¡Otra vez!`);
          reset();
        }
        draw();
      }));
    };
    reset();
    draw();
    mgLiveTimer(mg, () => submitMg(mg, null, null, true));
  });
}

// 12. En Orden: toca del 1 al 16
function mgOrder(mg) {
  mgCountdown(mg, () => {
    const area = $("mob-mg-area");
    let want = 1;
    area.innerHTML = `<div class="mg-timer" id="mg-time"></div><p>Sigue el <strong id="or-want">1</strong></p>
      <div class="order-grid mt-05">${shuffle(Array.from({ length: 16 }, (_, i) => i + 1)).map((n) => `<button type="button" class="letter-tile big" data-n="${n}">${n}</button>`).join("")}</div>`;
    area.querySelectorAll("[data-n]").forEach((b) => b.addEventListener("click", () => {
      if (Number(b.getAttribute("data-n")) !== want) { SFX.wrong(); return; }
      b.disabled = true;
      SFX.hop();
      want += 1;
      if (want > 16) { submitMg(mg, Math.round(serverNow() - mg.startAt), null); return; }
      $("or-want").textContent = String(want);
    }));
    mgLiveTimer(mg, () => submitMg(mg, null, null, true));
  });
}

// 13. Memoria de Elefante: números cada vez más largos
function mgMemory(mg) {
  mgCountdown(mg, () => {
    const area = $("mob-mg-area");
    let best = 0;
    const finish = () => submitMg(mg, best || null, null, !best);
    const level = (i) => {
      const digits = mg.digits[i];
      if (!digits) { finish(); return; }
      area.innerHTML = `<div class="mg-timer" id="mg-time"></div><p>Memoriza:</p><div class="mg-counter">${digits}</div>`;
      P.mgTimers.push(setTimeout(() => {
        let typed = "";
        const draw = () => {
          area.innerHTML = `<div class="mg-timer" id="mg-time"></div><p>Escríbelo:</p><div class="mg-counter">${typed.padEnd(digits.length, "·")}</div>
            <div class="keypad mt-05">${[1, 2, 3, 4, 5, 6, 7, 8, 9, 0].map((d) => `<button type="button" class="letter-tile big" data-d="${d}">${d}</button>`).join("")}</div>`;
          area.querySelectorAll("[data-d]").forEach((b) => b.addEventListener("click", () => {
            typed += b.getAttribute("data-d");
            SFX.click();
            if (typed.length < digits.length) { draw(); return; }
            if (typed === digits) { best = digits.length; SFX.coin(); level(i + 1); } else { SFX.wrong(); finish(); }
          }));
        };
        draw();
      }, 900 + digits.length * 350));
    };
    level(0);
    mgLiveTimer(mg, finish);
  });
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
  $("btn-start-game").addEventListener("click", () => { SFX.ensure(); startGame().catch(hostError); });
  $("btn-board-sound").addEventListener("click", toggleSound);
  $("btn-board-popup").addEventListener("click", () => { SFX.click(); togglePopup(); });
  $("btn-popup-close").addEventListener("click", closePopup);
  ["play", "board", "mod"].forEach((t) => $(`tab-${t}`).addEventListener("click", () => { SFX.click(); setTab(t); }));
  $("btn-mod-rules").addEventListener("click", toggleRules);
  $("btn-secret").addEventListener("click", openSecret);
  $("btn-board-next-step").addEventListener("click", onNextStep);
  $("btn-board-wipe").addEventListener("click", () => { if (armWipe($("btn-board-wipe"), "🛑")) wipeRoom(); });
  $("btn-podium-wipe").addEventListener("click", () => { if (armWipe($("btn-podium-wipe"), "🛑 Terminar y Borrar Sala")) wipeRoom(); });
  $("btn-podium-replay").addEventListener("click", () => { SFX.click(); replayGame().catch((err) => toast("Error: " + (err.code || err.message))); });
  let cols = 0;
  window.addEventListener("resize", () => {
    if (S.role !== "host" || !$("tile-1") || cols === currentBoardCols()) return;
    cols = currentBoardCols();
    buildBoard();
  });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") armPresence();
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

  if (!window.PARTY) showAlert("⚠️ No se cargó <code>party.js</code>. Revisa que el archivo esté junto a index.html.");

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
    if (snap.val() === true) armPresence();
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
