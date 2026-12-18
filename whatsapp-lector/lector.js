// Lector de WhatsApp para Mis tareas.
// Se conecta como "dispositivo vinculado" (igual que WhatsApp Web), SOLO LEE los chats
// que pongas en config.json, le pide a Gemini que saque las tareas y las guarda en
// Firestore (users/<uid>/tasks). Nunca envía mensajes.
import { makeWASocket, useMultiFileAuthState, DisconnectReason, fetchLatestBaileysVersion, Browsers } from "baileys";
import { initializeApp, cert } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import pino from "pino";
import qrcode from "qrcode-terminal";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const DIR = path.dirname(fileURLToPath(import.meta.url));
const F = n => path.join(DIR, n);
const SOLO_LISTAR = process.argv.includes("--chats");

const cfg = JSON.parse(fs.readFileSync(F("config.json"), "utf8"));
const ESPERA = (cfg.esperaSegundos || 120) * 1000;
const quiere = (cfg.chats || []).map(s => norm(String(s))).filter(Boolean);

function norm(s) { return s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim(); }
function hoy(d = new Date()) {
  const p = n => String(n).padStart(2, "0");
  const b = new Date(d.toLocaleString("en-US", { timeZone: "America/Bogota" }));
  return b.getFullYear() + "-" + p(b.getMonth() + 1) + "-" + p(b.getDate());
}
const log = (...a) => console.log(new Date().toLocaleTimeString("es-CO", { timeZone: "America/Bogota" }), ...a);

// ---------- estado local (para no repetir mensajes) ----------
let estado = { desde: Math.floor(Date.now() / 1000), vistos: [] };
try { estado = { ...estado, ...JSON.parse(fs.readFileSync(F("estado.json"), "utf8")) }; } catch {}
const guardarEstado = () => { estado.vistos = estado.vistos.slice(-3000); fs.writeFileSync(F("estado.json"), JSON.stringify(estado)); };
guardarEstado();

// ---------- Firestore ----------
let db = null, base = null;
if (!SOLO_LISTAR) {
  initializeApp({ credential: cert(JSON.parse(fs.readFileSync(F("clave-firebase.json"), "utf8"))) });
  db = getFirestore();
}
async function prepararBase() {
  let uid = cfg.uid && !/PEGA_AQUI/.test(cfg.uid) ? cfg.uid : null;
  if (!uid) { const docs = await db.collection("users").listDocuments(); if (docs.length !== 1) throw new Error("Pon tu uid en config.json"); uid = docs[0].id; }
  base = db.collection("users").doc(uid);
}
async function claveGemini() {
  const s = await base.collection("config").doc("conexiones").get();
  const k = s.exists && s.data().geminiKey;
  if (!k) throw new Error("No hay clave de Gemini guardada en la app (⚙︎).");
  return k.trim();
}

// ---------- Gemini ----------
const MODELOS = ["gemini-3.5-flash", "gemini-3-flash-preview", "gemini-3.1-flash-lite", "gemini-flash-latest", "gemini-3.5-flash-lite", "gemini-flash-lite-latest"];
async function gemini(prompt) {
  const key = await claveGemini();
  const body = JSON.stringify({ contents: [{ role: "user", parts: [{ text: prompt }] }], generationConfig: { responseMimeType: "application/json", temperature: 0.2 } });
  let ultimo = "";
  for (const m of MODELOS) {
    try {
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent`, { method: "POST", headers: { "Content-Type": "application/json", "x-goog-api-key": key }, body, signal: AbortSignal.timeout(45000) });
      if (!r.ok) { ultimo = m + " " + r.status; continue; }
      const j = await r.json();
      const t = j.candidates?.[0]?.content?.parts?.map(p => p.text || "").join("") || "";
      const mm = t.match(/\{[\s\S]*\}/);
      return JSON.parse(mm ? mm[0] : t);
    } catch (e) { ultimo = m + " " + e.message; }
  }
  throw new Error("Gemini no respondió: " + ultimo);
}

function prompt(chat, mensajes) {
  return `Eres el asistente de Mariana (Colombia, hora de Bogotá). Hoy es ${hoy()}.
Estos son mensajes nuevos del chat de WhatsApp "${chat}". Saca SOLO lo que Mariana tiene que hacer: pedidos, encargos, pendientes, cosas que le asignan o que ella se compromete a hacer. Ignora saludos, charla, cosas ya resueltas y lo que le toca hacer a otra persona.
Responde JSON: {"tareas":[{"text":"verbo + qué, corto (máx 90 letras)","date":"YYYY-MM-DD o null","time":"HH:MM o null","type":"todo|call|meet|mail","msg":número del mensaje de donde sale}]}
Si no hay nada, {"tareas":[]}.

Mensajes:
${mensajes.map((m, i) => `[${i}] ${m.quien}: ${m.texto}`).join("\n")}`;
}

// ---------- cola por chat ----------
const colas = new Map(); // jid -> {nombre, msgs:[], timer}
function encolar(jid, nombre, m) {
  let c = colas.get(jid);
  if (!c) { c = { nombre, msgs: [], timer: null }; colas.set(jid, c); }
  c.nombre = nombre; c.msgs.push(m);
  clearTimeout(c.timer);
  c.timer = setTimeout(() => procesar(jid).catch(e => log("Error:", e.message)), ESPERA);
}
async function procesar(jid) {
  const c = colas.get(jid); if (!c || !c.msgs.length) return;
  const lote = c.msgs.splice(0);
  const v = await gemini(prompt(c.nombre, lote));
  const tareas = Array.isArray(v?.tareas) ? v.tareas : [];
  const ahora = Date.now();
  for (const [i, t] of tareas.entries()) {
    if (!t || !t.text) continue;
    const orig = lote[t.msg] || lote[lote.length - 1];
    const D = /^\d{4}-\d{2}-\d{2}$/.test(t.date || "") ? t.date : hoy();
    const T = /^\d{2}:\d{2}$/.test(t.time || "") ? t.time : null;
    const type = ["todo", "call", "meet", "mail"].includes(t.type) ? t.type : "todo";
    const id = "t" + (ahora + i).toString(36) + "w";
    await base.collection("tasks").doc(id).set({
      text: String(t.text).slice(0, 200), type, date: D, time: T, repeat: "none", remind: 0, dur: 180,
      note: `WhatsApp · ${c.nombre}: "${String(orig.texto).slice(0, 300)}"`,
      done: false, doneOn: {}, created: ahora + i, src: "whatsapp"
    });
    log(`✓ Tarea de ${c.nombre}: ${t.text}`);
  }
  if (!tareas.length) log(`(${c.nombre}: ${lote.length} mensajes, sin tareas)`);
  estado.desde = Math.max(estado.desde, ...lote.map(m => m.ts)); guardarEstado();
}

// ---------- WhatsApp ----------
const nombres = new Map(); // jid -> nombre de grupo/contacto
function texto(msg) {
  const m = msg.message || {};
  const e = m.ephemeralMessage?.message || m.viewOnceMessage?.message || m;
  return e.conversation || e.extendedTextMessage?.text || e.imageMessage?.caption || e.videoMessage?.caption || e.documentMessage?.caption || "";
}
async function nombreChat(sock, jid, msg) {
  if (nombres.has(jid)) return nombres.get(jid);
  let n = "";
  if (jid.endsWith("@g.us")) { try { n = (await sock.groupMetadata(jid)).subject; } catch {} }
  else n = msg.key?.fromMe ? "" : (msg.pushName || "");
  if (!n) return jid.split("@")[0];
  nombres.set(jid, n); return n;
}
function esDeLosMios(jid, nombre) {
  const num = jid.split("@")[0];
  const n = norm(nombre);
  return quiere.some(q => n === q || n.includes(q) || num === q.replace(/\D/g, ""));
}

async function iniciar() {
  if (!SOLO_LISTAR && !base) await prepararBase();
  const { state, saveCreds } = await useMultiFileAuthState(F("sesion"));
  const { version } = await fetchLatestBaileysVersion().catch(() => ({ version: undefined }));
  const sock = makeWASocket({ version, auth: state, logger: pino({ level: "silent" }), browser: Browsers.windows("Mis tareas"), markOnlineOnConnect: false, syncFullHistory: false });
  sock.ev.on("creds.update", saveCreds);
  sock.ev.on("connection.update", u => {
    if (u.qr) { console.log("\nEn tu celular: WhatsApp > Ajustes > Dispositivos vinculados > Vincular un dispositivo, y escanea:\n"); qrcode.generate(u.qr, { small: true }); }
    if (u.connection === "open") log(SOLO_LISTAR ? "Conectado. Escribe o recibe un mensaje en cada chat y verás su nombre aquí." : `Conectado. Leyendo: ${cfg.chats.join(", ")}`);
    if (u.connection === "close") {
      const code = u.lastDisconnect?.error?.output?.statusCode;
      if (code === DisconnectReason.loggedOut) { log("Se cerró la sesión desde el celular. Borra la carpeta 'sesion' y vuelve a abrir para escanear."); process.exit(1); }
      log("Conexión cerrada, reintentando en 10 s…"); setTimeout(iniciar, 10000);
    }
  });
  sock.ev.on("messages.upsert", async ({ messages }) => {
    for (const msg of messages) {
      const jid = msg.key?.remoteJid; if (!jid || jid === "status@broadcast" || jid.endsWith("@newsletter")) continue;
      const t = texto(msg); if (!t) continue;
      const ts = Number(msg.messageTimestamp || 0);
      const nombre = await nombreChat(sock, jid, msg);
      if (SOLO_LISTAR) { log(`Chat: "${nombre}" (${jid.split("@")[0]})`); continue; }
      if (!esDeLosMios(jid, nombre)) continue;
      const mid = msg.key.id; if (estado.vistos.includes(mid) || ts < estado.desde) continue;
      estado.vistos.push(mid);
      const quien = msg.key.fromMe ? "Mariana" : (msg.pushName || "Otra persona");
      encolar(jid, nombre, { texto: t, quien, ts });
    }
  });
}
iniciar();
