"use strict";
/* ==========================================================
   SIMOBAT — Sistem Informasi Manajemen Stok Obat (front-end demo)
   Data disimpan di localStorage browser. Membutuhkan qr.js.
   ========================================================== */

/* ---------- Konfigurasi ---------- */
const CFG = window.SIMOBAT_CONFIG || {};   // diisi di config.js
const NEAR_DAYS = 90;                      // batas "mendekati kedaluwarsa" (hari)
const IDLE_LOCK_MS = 15 * 60 * 1000;    // panel petugas terkunci otomatis

/* ---------- Utilitas ---------- */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const pad = n => String(n).padStart(2, "0");
const sum = (a, f) => a.reduce((x, y) => x + f(y), 0);
const parseDate = v => {
  if (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v)) { const [y, m, d] = v.split("-").map(Number); return new Date(y, m - 1, d); }
  return new Date(v);
};
const dayKey = v => { const d = parseDate(v); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const todayKey = () => dayKey(new Date());
const fmtDate = v => parseDate(v).toLocaleDateString("id-ID", { day: "2-digit", month: "short", year: "numeric" });
const fmtTime = v => `${pad(new Date(v).getHours())}:${pad(new Date(v).getMinutes())}`;
const fmtDT = v => `${fmtDate(v)} · ${fmtTime(v)}`;
const startOfToday = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };
const daysUntil = iso => Math.round((parseDate(iso) - startOfToday()) / 864e5);
const nowLocalInput = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const byName = (a, b) => a.localeCompare(b, "id");

/* SHA-256 kecil (kode akses di config.js disimpan sebagai hash, bukan teks biasa) */
function sha256hex(str) {
  const rotr = (x, n) => (x >>> n) | (x << (32 - n));
  const primes = []; for (let n = 2; primes.length < 64; n++) if (primes.every(p => n % p)) primes.push(n);
  const frac = x => Math.floor((x - Math.floor(x)) * 4294967296);
  const K = primes.map(p => frac(Math.cbrt(p))), H = primes.slice(0, 8).map(p => frac(Math.sqrt(p)));
  const bytes = Array.from(new TextEncoder().encode(String(str))), bitLen = bytes.length * 8;
  bytes.push(0x80); while (bytes.length % 64 !== 56) bytes.push(0);
  for (let i = 7; i >= 0; i--) bytes.push(i >= 4 ? 0 : (bitLen >>> (i * 8)) & 255);
  for (let o = 0; o < bytes.length; o += 64) {
    const w = new Array(64);
    for (let i = 0; i < 16; i++) w[i] = (bytes[o + i * 4] << 24) | (bytes[o + i * 4 + 1] << 16) | (bytes[o + i * 4 + 2] << 8) | bytes[o + i * 4 + 3];
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3), s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) | 0;
    }
    let [a, b, c, d, e, f, g, h] = H;
    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25), ch = (e & f) ^ (~e & g), t1 = (h + S1 + ch + K[i] + w[i]) | 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22), mj = (a & b) ^ (a & c) ^ (b & c), t2 = (S0 + mj) | 0;
      h = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
    }
    [a, b, c, d, e, f, g, h].forEach((v, i) => { H[i] = (H[i] + v) | 0; });
  }
  return H.map(x => (x >>> 0).toString(16).padStart(8, "0")).join("");
}
window.hashCode = sha256hex;   // di Console: hashCode("kode-baru") -> tempel hasilnya ke config.js
const ADMIN_HASH = CFG.adminCodeHash || sha256hex("UKS-2026");

let toastTimer;
function toast(msg) {
  const el = $("#toast"); el.textContent = msg; el.classList.add("show");
  clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove("show"), 3200);
}

/* ---------- Gambar kemasan (dibuat otomatis, tanpa file aset) ---------- */
function shade(hex, amt) {
  const n = parseInt(hex.slice(1), 16), c = v => Math.max(0, Math.min(255, v));
  return "#" + ((1 << 24) | (c((n >> 16) + amt) << 16) | (c(((n >> 8) & 255) + amt) << 8) | c((n & 255) + amt)).toString(16).slice(1);
}
const crossPath = (x, y) => `<path d="M${x - 3} ${y - 9}h6v6h6v6h-6v6h-6v-6h-6v-6h6z" fill="#e64c61"/>`;
function artSVG(m) {
  const c = m.color || "#1767c5", d = shade(c, -45), l = shade(c, 45);
  const nm = m.name.length > 13 ? m.name.slice(0, 12) + "…" : m.name, fs = m.name.length > 9 ? 11 : 14;
  const defs = `<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${l}"/><stop offset="1" stop-color="${d}"/></linearGradient></defs>`;
  const shadow = '<ellipse cx="100" cy="180" rx="66" ry="8" fill="#0a2a5c" opacity=".14"/>';
  const text = y => `<text x="100" y="${y}" text-anchor="middle" font-family="Arial,sans-serif" font-weight="700" font-size="${fs}" fill="#0a2a5c">${esc(nm)}</text>`;
  let body;
  if (m.shape === "bottle") {
    body = `<rect x="88" y="14" width="24" height="14" rx="4" fill="${d}"/><rect x="80" y="26" width="40" height="20" rx="5" fill="${d}"/>
      <rect x="52" y="44" width="96" height="130" rx="26" fill="url(#g)"/><rect x="52" y="44" width="20" height="130" rx="20" fill="#fff" opacity=".18"/>
      <rect x="62" y="80" width="76" height="66" rx="8" fill="#fff"/>${crossPath(100, 100)}${text(136)}`;
  } else if (m.shape === "sachet") {
    body = `<g transform="rotate(-7 100 100)"><rect x="44" y="34" width="112" height="132" rx="6" fill="url(#g)"/>
      <path d="M44 34h112v12H44z" fill="${d}"/><path d="M44 46l7 -6 7 6 7 -6 7 6 7 -6 7 6 7 -6 7 6 7 -6 7 6 7 -6 7 6 7 -6 7 6 7 -6 7 6" fill="none" stroke="#fff" stroke-opacity=".5" stroke-width="2"/>
      <rect x="56" y="64" width="88" height="66" rx="8" fill="#fff"/>${crossPath(100, 84)}${text(120)}</g>`;
  } else {
    body = `<rect x="42" y="34" width="116" height="138" rx="10" fill="url(#g)"/><rect x="42" y="34" width="22" height="138" rx="10" fill="#fff" opacity=".15"/>
      <rect x="56" y="62" width="88" height="68" rx="8" fill="#fff"/>${crossPath(100, 82)}${text(118)}
      <rect x="56" y="142" width="88" height="6" rx="3" fill="#fff" opacity=".6"/><rect x="56" y="154" width="56" height="6" rx="3" fill="#fff" opacity=".4"/>`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200">${defs}${shadow}${body}</svg>`;
}
const artURI = m => m.image || "data:image/svg+xml;utf8," + encodeURIComponent(artSVG(m));

/* ---------- Penyimpanan data ---------- */
function seed() {
  const M = (id, name, category, use, complaints, shape, color, unit, minStock, maxOrder) =>
    ({ id, name, category, use, complaints, shape, color, unit, minStock, maxOrder, image: null });
  const B = (id, medId, batchNo, qtyIn, expiry, receivedAt) => ({ id, medId, batchNo, qtyIn, qty: qtyIn, expiry, receivedAt });
  const medicines = [
    M("m1", "Paracetamol", "Analgesik dan antipiretik", "Membantu meredakan demam dan nyeri ringan hingga sedang.", ["Demam", "Sakit kepala", "Nyeri ringan"], "box", "#1767c5", "tablet", 50, 4),
    M("m2", "Oralit", "Larutan rehidrasi oral", "Membantu mengganti cairan dan elektrolit yang hilang akibat diare.", ["Diare", "Kehilangan cairan"], "sachet", "#f08a24", "sachet", 30, 3),
    M("m3", "Antasida", "Antasida", "Digunakan untuk membantu meredakan gejala akibat kelebihan asam lambung.", ["Perih ulu hati", "Rasa tidak nyaman pada lambung"], "box", "#12a8b8", "tablet", 30, 4),
    M("m4", "Vitamin C", "Vitamin dan suplemen", "Merupakan vitamin yang membantu memenuhi kebutuhan vitamin C tubuh.", ["Pemenuhan kebutuhan vitamin C"], "box", "#f2b705", "tablet", 30, 2),
    M("m5", "Ibuprofen", "Antiinflamasi nonsteroid", "Obat yang digunakan untuk membantu meredakan nyeri dan peradangan sesuai petunjuk tenaga kesehatan.", ["Nyeri", "Peradangan"], "box", "#d9435a", "tablet", 30, 3),
    M("m6", "Cetirizine", "Antihistamin", "Membantu meredakan gejala alergi.", ["Bersin karena alergi", "Gatal", "Biduran"], "box", "#3b9be8", "tablet", 20, 2),
    M("m7", "Betadine", "Antiseptik", "Antiseptik untuk penggunaan luar sesuai petunjuk pada kemasan.", ["Perawatan luka ringan"], "bottle", "#8a5a3c", "botol", 10, 1),
    M("m8", "Minyak Kayu Putih", "Minyak gosok luar", "Digunakan pada kulit sebagai minyak luar sesuai petunjuk kemasan.", ["Rasa tidak nyaman karena kembung"], "bottle", "#2f9e6b", "botol", 10, 1),
  ];
  const batches = [
    B("b1", "m1", "BT-PCT-2409", 200, "2027-10-15", "2026-09-12T08:30:00"),
    B("b2", "m1", "BT-PCT-2411", 120, "2028-06-20", "2026-11-03T09:10:00"),
    B("b3", "m2", "BT-ORL-2501", 200, "2028-03-22", "2026-10-05T10:00:00"),
    B("b4", "m3", "BT-ANT-2406", 150, "2027-01-05", "2026-08-20T08:45:00"),
    B("b5", "m4", "BT-VTC-2410", 24, "2027-11-11", "2026-10-14T13:20:00"),
    B("b6", "m5", "BT-IBU-2408", 80, "2027-08-12", "2026-09-02T09:00:00"),
    B("b7", "m6", "BT-CTZ-2410", 65, "2027-10-18", "2026-10-14T13:25:00"),
    B("b8", "m7", "BT-BTD-2412", 45, "2026-12-30", "2026-07-02T10:15:00"),
    B("b9", "m8", "BT-MKP-2412", 110, "2027-12-10", "2026-11-18T11:00:00"),
  ];
  const log = batches.map((b, i) => {
    const m = medicines.find(x => x.id === b.medId);
    return { id: "l" + (i + 1), ts: new Date(b.receivedAt).toISOString(), type: "incoming", medName: m.name, qty: b.qtyIn, unit: m.unit, who: "Petugas UKS", detail: "Batch " + b.batchNo, ref: b.batchNo };
  });
  return { medicines, batches, transactions: [], outgoing: [], log, suggestions: [] };
}
/* ----------------------------------------------------------
   Penyimpanan data
   - Mode lokal : localStorage (hanya satu perangkat) bila databaseURL kosong.
   - Mode online: Firebase Realtime Database (REST). Data & foto obat tersimpan
     di server sehingga tersinkron di semua perangkat dan tidak hilang
     saat kode di GitHub diperbarui.
   ---------------------------------------------------------- */
const DB_URL = String(CFG.databaseURL || "").trim().replace(/\/+$/, "");
const CLOUD = /^https?:\/\//.test(DB_URL);
const LOCAL_KEY = "simobat.v3";
const COLS = ["medicines", "batches", "transactions", "outgoing", "log", "suggestions"];
const emptyDb = () => Object.fromEntries(COLS.map(c => [c, []]));
let db = emptyDb(), snapshot = {}, remoteRev = 0, ready = false, syncing = false, syncAgain = false, retryTimer = 0, pollTimer = 0;
const imgDirty = new Set(), imgLoaded = {};

const uid = p => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const nid = k => uid(k[0]);
function addLog(type, o) { db.log.push({ id: nid("log"), ts: new Date().toISOString(), type, ...o }); }

function loadLocal() {
  try {
    const r = localStorage.getItem(LOCAL_KEY);
    if (r) { const d = JSON.parse(r); if (d && d.medicines && d.batches) { COLS.forEach(c => { d[c] = d[c] || []; }); return d; } }
  } catch (e) { /* abaikan */ }
  return seed();
}
function save() {
  if (CLOUD) { syncUp(); return; }
  try { localStorage.setItem(LOCAL_KEY, JSON.stringify(db)); }
  catch (e) { toast("Penyimpanan browser penuh. Gunakan gambar obat yang lebih kecil."); }
}
function markImage(m, dataUrl) { m.image = dataUrl; m.imgV = Date.now(); imgLoaded[m.id] = m.imgV; imgDirty.add(m.id); }

async function rest(method, path, body) {
  const res = await fetch(`${DB_URL}/${path}.json`, { method, headers: body === undefined ? undefined : { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
  if (!res.ok) throw new Error("HTTP " + res.status);
  return res.json();
}
const recOf = (col, r) => JSON.stringify(col === "medicines" ? { ...r, image: undefined } : r);   // foto disimpan terpisah
function mapOf(src) { const out = {}; COLS.forEach(c => { out[c] = {}; (src[c] || []).forEach(r => { out[c][r.id] = recOf(c, r); }); }); return out; }
function buildPatch() {
  const next = mapOf(db), patch = {};
  COLS.forEach(c => {
    const prev = snapshot[c] || {};
    Object.keys(next[c]).forEach(id => { if (prev[id] !== next[c][id]) patch[`${c}/${id}`] = JSON.parse(next[c][id]); });
    Object.keys(prev).forEach(id => { if (!(id in next[c])) patch[`${c}/${id}`] = null; });
  });
  return { patch, next };
}
/* Kirim hanya data yang berubah (per record) agar pemesanan dari banyak HP tidak saling menimpa */
async function syncUp() {
  if (!CLOUD || !ready) return;
  if (syncing) { syncAgain = true; return; }
  syncing = true; clearTimeout(retryTimer);
  try {
    do {
      syncAgain = false;
      for (const id of [...imgDirty]) { const m = med(id); if (m && m.image) await rest("PUT", `simobat_img/${id}`, m.image); imgDirty.delete(id); }
      const { patch, next } = buildPatch();
      if (Object.keys(patch).length) { patch.rev = Date.now(); await rest("PATCH", "simobat", patch); snapshot = next; }
    } while (syncAgain);
    setSync("ok");
  } catch (e) { setSync("err"); retryTimer = setTimeout(syncUp, 5000); }
  finally { syncing = false; }
}
async function pull() {
  if (syncing) return;
  const data = await rest("GET", "simobat");
  if (data === null) { db = seed(); snapshot = {}; ready = true; await syncUp(); refreshViews(); return; }   // server masih kosong: isi data awal
  const prev = Object.fromEntries(db.medicines.map(m => [m.id, [m.imgV, m.image]]));
  COLS.forEach(c => { db[c] = Object.values(data[c] || {}); });
  db.medicines.forEach(m => { const p = prev[m.id]; if (p && p[0] === m.imgV && p[1]) m.image = p[1]; });
  snapshot = mapOf(db); remoteRev = data.rev || 0; ready = true;
  setSync("ok"); refreshViews(); hydrateImages();
}
async function hydrateImages() {
  let changed = false;
  for (const m of db.medicines) {
    if (!m.imgV || (m.image && imgLoaded[m.id] === m.imgV)) continue;
    try { const img = await rest("GET", `simobat_img/${m.id}`); if (img) { m.image = img; imgLoaded[m.id] = m.imgV; changed = true; } } catch (e) { /* coba lagi nanti */ }
  }
  if (changed) refreshViews();
}
async function pollRev() {
  if (!CLOUD || !ready || syncing || document.hidden) return;
  try { const r = await rest("GET", "simobat/rev"); setSync("ok"); if (r !== remoteRev) await pull(); }
  catch (e) { setSync("err"); }
}
function setSync(state) {
  const c = $("#syncCaption"), d = $(".live-dot"); if (!c) return;
  const [txt, st] = !CLOUD ? ["Mode lokal · data hanya di perangkat ini", "local"] : state === "err" ? ["Tidak tersambung · mencoba lagi", "err"] : ["Tersinkron online", "ok"];
  c.textContent = txt; d.dataset.state = st;
}

/* ---------- Logika stok ---------- */
const med = id => db.medicines.find(m => m.id === id);
const batchesOf = id => db.batches.filter(b => b.medId === id);
const isExpired = b => daysUntil(b.expiry) < 0;
const byExpiry = (a, b) => a.expiry.localeCompare(b.expiry) || a.receivedAt.localeCompare(b.receivedAt);
const pendingQty = id => sum(db.transactions.filter(t => t.medId === id && t.status === "pending"), t => t.qty);

function medInfo(m) {
  const live = batchesOf(m.id).filter(b => b.qty > 0).sort(byExpiry);
  const valid = live.filter(b => !isExpired(b)), expired = live.filter(isExpired);
  const usable = sum(valid, b => b.qty), reserved = pendingQty(m.id);
  const nearest = valid[0], flags = [];
  if (expired.length) flags.push("expired");
  if (nearest && daysUntil(nearest.expiry) <= NEAR_DAYS) flags.push("near");
  if (usable < m.minStock) flags.push("low");
  return {
    usable, reserved, available: Math.max(0, usable - reserved), expQty: sum(expired, b => b.qty),
    physical: sum(live, b => b.qty), activeBatches: valid.length, nearest, focus: live[0] || null, flags,
    rank: flags.includes("expired") ? 0 : flags.includes("near") ? 1 : flags.includes("low") ? 2 : 3,
  };
}
function statusPills(i) {
  const p = [];
  if (i.flags.includes("expired")) p.push(["Kedaluwarsa", "expired"]);
  if (i.flags.includes("near")) p.push(["Mendekati kedaluwarsa", "near"]);
  if (i.flags.includes("low")) p.push(["Stok menipis", "low"]);
  if (!p.length) p.push(["Aman", "safe"]);
  return p;
}
const pillsHTML = i => statusPills(i).map(([t, c]) => `<span class="status ${c}">${t}</span>`).join("");
const statusText = i => statusPills(i).map(p => p[0]).join(" + ");
function batchStatus(b) {
  if (b.qty === 0) return ["Habis", "grey"];
  const d = daysUntil(b.expiry);
  if (d < 0) return ["Kedaluwarsa", "expired"];
  if (d <= NEAR_DAYS) return ["Mendekati kedaluwarsa", "near"];
  return ["Aman", "safe"];
}
function sortedMeds(mode) {
  const arr = db.medicines.map(m => ({ m, i: medInfo(m) }));
  if (mode === "status") arr.sort((a, b) => a.i.rank - b.i.rank || (a.i.focus?.expiry || "9999").localeCompare(b.i.focus?.expiry || "9999") || byName(a.m.name, b.m.name));
  else arr.sort((a, b) => byName(a.m.name, b.m.name));
  return arr;
}
function stockState(m, i) {
  if (i.available <= 0) return { cls: "out", label: "Habis" };
  if (i.available < m.minStock) return { cls: "limited", label: "Terbatas" };
  return { cls: "ok", label: "Tersedia" };
}

/* Pengurangan stok: batch yang paling cepat kedaluwarsa dipakai lebih dulu (FEFO) */
function planFEFO(m, qty) {
  let left = qty; const plan = [];
  batchesOf(m.id).filter(b => b.qty > 0 && !isExpired(b)).sort(byExpiry).forEach(b => {
    if (left <= 0) return; const take = Math.min(b.qty, left); plan.push({ b, take }); left -= take;
  });
  return { plan, ok: left === 0 };
}
function addOutgoing(o) {
  const e = { id: nid("out"), ts: new Date().toISOString(), medId: o.m.id, medName: o.m.name, unit: o.m.unit, batchId: o.b.id, batchNo: o.b.batchNo,
    qty: o.qty, remaining: o.b.qty, expiry: o.b.expiry, reason: o.reason, note: o.note || "", ref: o.ref || "", who: o.who || "" };
  db.outgoing.push(e); return e;
}
function deductFEFO(m, qty, meta) {
  const { plan, ok } = planFEFO(m, qty); if (!ok) return null;
  return plan.map(({ b, take }) => { b.qty -= take; return addOutgoing({ ...meta, m, b, qty: take }); });
}
function disposeBatch(b) {
  const m = med(b.medId), q = b.qty; if (q <= 0) return;
  b.qty = 0; addOutgoing({ m, b, qty: q, reason: "kedaluwarsa", who: "Petugas UKS", note: "Dibuang karena kedaluwarsa" });
  addLog("expired", { medName: m.name, qty: q, unit: m.unit, who: "Petugas UKS", detail: `Batch ${b.batchNo} (exp ${fmtDate(b.expiry)})`, ref: b.batchNo });
}

/* ---------- Navigasi layar ---------- */
const screens = ["loginScreen", "catalogScreen", "detailScreen", "adminScreen"];
let student = { name: "", nim: "", prodi: "" };
function showScreen(id) {
  screens.forEach(x => $("#" + x).classList.toggle("active", x === id));
  window.scrollTo({ top: 0, behavior: "smooth" });
}
function goStudentHome() { if (student.nim) { renderCatalog(); showScreen("catalogScreen"); } else showScreen("loginScreen"); }

/* ---------- Modal ---------- */
function openModal(html, { cls = "", onMount } = {}) {
  const root = $("#modalRoot");
  root.innerHTML = `<div class="modal-backdrop"><div class="modal ${cls}" role="dialog" aria-modal="true"><button class="modal-close" data-close aria-label="Tutup">×</button>${html}</div></div>`;
  root.classList.add("open"); document.body.classList.add("modal-open");
  root.firstElementChild.addEventListener("mousedown", e => { if (e.target === e.currentTarget) closeModal(); });
  $$("[data-close]", root).forEach(b => b.addEventListener("click", closeModal));
  const first = root.querySelector("input:not([type=file]),select,textarea"); if (first) setTimeout(() => first.focus(), 60);
  if (onMount) onMount($(".modal", root));
}
function closeModal() { const r = $("#modalRoot"); r.classList.remove("open"); r.innerHTML = ""; document.body.classList.remove("modal-open"); }
document.addEventListener("keydown", e => { if (e.key === "Escape") closeModal(); });

/* ==========================================================
   TAMPILAN MAHASISWA
   ========================================================== */
let currentMed = null, orderQty = 1;

function renderCatalog() {
  const q = $("#searchInput").value.trim().toLowerCase();
  const list = db.medicines.filter(m => !q || m.name.toLowerCase().includes(q) || m.category.toLowerCase().includes(q)).sort((a, b) => byName(a.name, b.name));
  $("#medicineGrid").innerHTML = list.length ? list.map((m, i) => {
    const info = medInfo(m), s = stockState(m, info);
    return `<article class="medicine-card ${s.cls === "out" ? "out" : ""}" style="animation-delay:${i * 45}ms" data-id="${m.id}" tabindex="0" role="button" aria-label="Lihat ${esc(m.name)}">
      <div class="medicine-art"><span class="stock-chip ${s.cls}">${s.label}</span><img src="${artURI(m)}" alt="Kemasan ${esc(m.name)}"></div>
      <div class="medicine-card-bottom"><div><h3>${esc(m.name)}</h3><small>${esc(m.category)}</small>
        <div class="stock-line">${info.available} ${esc(m.unit)} <span>tersedia</span></div></div><span class="card-arrow">›</span></div></article>`;
  }).join("") : '<div class="empty-state">Obat tidak ditemukan. Coba kata kunci lain, atau kirim <b>Saran Obat</b>.</div>';
  $("#resultCount").textContent = `${list.length} informasi obat`;
  updateMyOrdersBadge();
}
function updateMyOrdersBadge() {
  const n = db.transactions.filter(t => t.nim === student.nim && t.status === "pending").length, el = $("#myOrdersCount");
  el.textContent = n; el.hidden = n === 0;
}

function openDetail(id) {
  const m = med(id); if (!m) return;
  currentMed = id; orderQty = 1;
  const i = medInfo(m);
  renderDetailImage(m);
  $("#detailName").textContent = m.name; $("#detailCategory").textContent = m.category; $("#detailUse").textContent = m.use;
  $("#detailComplaints").innerHTML = m.complaints.map(c => `<span>${esc(c)}</span>`).join("");
  $("#detailMeta").innerHTML = `<span>Nama obat</span><b>${esc(m.name)}</b><span>Golongan obat</span><b>${esc(m.category)}</b><span>Satuan</span><b>${esc(m.unit)}</b>
    <span>Maks. per pesanan</span><b>${m.maxOrder} ${esc(m.unit)}</b><span>Kedaluwarsa terdekat</span><b>${i.nearest ? fmtDate(i.nearest.expiry) : "-"}</b>`;
  $("#detailUser").textContent = student.name;
  renderOrderCard(); showScreen("detailScreen");
}
function renderDetailImage(m) { $("#detailImage").innerHTML = `<img src="${artURI(m)}" alt="Kemasan ${esc(m.name)}">`; }
function renderOrderCard() {
  const m = med(currentMed); if (!m) return;
  const i = medInfo(m), s = stockState(m, i), max = Math.min(m.maxOrder, i.available);
  orderQty = Math.max(1, Math.min(orderQty, Math.max(1, max)));
  $("#orderBox").innerHTML = `<div style="width:100%"><div class="order-top"><div><span class="info-label">STOK TERSEDIA</span>
    <div class="stock-big"><strong>${i.available}</strong><span>${esc(m.unit)}</span></div></div><span class="stock-badge ${s.cls}">${s.label}</span></div>
    ${max > 0 ? `<div class="order-row"><div><span class="info-label">JUMLAH DIAMBIL</span><small>Maksimal ${max} ${esc(m.unit)} per pesanan</small></div>
      <div class="stepper"><button type="button" data-step="-1" ${orderQty <= 1 ? "disabled" : ""} aria-label="Kurangi">−</button><output>${orderQty}</output><button type="button" data-step="1" ${orderQty >= max ? "disabled" : ""} aria-label="Tambah">+</button></div></div>
      <button class="primary-button full-button" type="button" data-order><span>Pesan &amp; Buat Kode QR</span><b>→</b></button>
      <p class="order-note">Setelah memesan, tunjukkan kode QR kepada petugas UKS untuk mengambil obat. Stok ditahan sampai petugas memproses atau membatalkan pesanan.</p>`
      : `<div class="order-empty">Stok obat ini sedang tidak tersedia. Silakan hubungi petugas UKS atau kirim <b>Saran Obat</b>.</div>`}</div>`;
}

const qrPayload = t => "SB|" + t.id;   // singkat agar QR besar & mudah dipindai kamera

function createOrder() {
  const m = med(currentMed); if (!m) return;
  const i = medInfo(m), max = Math.min(m.maxOrder, i.available);
  if (max < 1) { toast("Stok sedang tidak tersedia."); renderOrderCard(); return; }
  if (db.transactions.some(t => t.status === "pending" && t.nim === student.nim && t.medId === m.id)) {
    toast(`Anda masih punya pesanan ${m.name} yang belum diambil. Lihat di "Pesanan Saya".`); return;
  }
  const qty = Math.min(orderQty, max), now = new Date();
  let id;
  do {
    id = `TRX-${String(now.getFullYear()).slice(2)}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}${Math.random().toString(36).slice(2, 4).toUpperCase()}`;
  } while (db.transactions.some(t => t.id === id));
  const t = { id, ts: now.toISOString(), name: student.name, nim: student.nim, prodi: student.prodi, medId: m.id, medName: m.name, unit: m.unit, qty, status: "pending", doneAt: null };
  db.transactions.push(t);
  addLog("order", { medName: m.name, qty, unit: m.unit, who: `${t.name} (${t.nim})`, detail: "Menunggu diambil di UKS", ref: id });
  save(); renderOrderCard(); updateMyOrdersBadge(); showQR(t);
}

function showQR(t) {
  openModal(`<div class="qr-card"><span class="eyebrow">KODE PENGAMBILAN OBAT</span><h2>Tunjukkan ke Petugas UKS</h2>
    <p class="sub" style="margin-bottom:0">Petugas akan memindai kode ini untuk memastikan data pemesan dan obatnya.</p>
    <div class="qr-box"><canvas id="qrCanvas" aria-label="Kode QR ${esc(t.id)}"></canvas></div>
    <dl class="qr-meta"><dt>Kode</dt><dd>${esc(t.id)}</dd><dt>Nama</dt><dd>${esc(t.name)}</dd><dt>NIM</dt><dd>${esc(t.nim)}</dd>
      <dt>Obat</dt><dd>${esc(t.medName)} × ${t.qty} ${esc(t.unit)}</dd><dt>Waktu pesan</dt><dd>${fmtDT(t.ts)}</dd></dl>
    <p class="qr-note">Kode hanya berlaku satu kali. Simpan gambarnya agar tetap bisa ditunjukkan jika halaman ditutup.</p>
    <div class="modal-actions" style="justify-content:center"><button class="small-ghost" type="button" id="qrSave">⬇ Simpan Gambar</button><button class="small-primary" type="button" data-close>Selesai</button></div></div>`,
  { onMount: m => {
    const cv = $("#qrCanvas", m);
    try { QR.draw(cv, qrPayload(t), 260); } catch (e) { QR.draw(cv, t.id, 260); }
    $("#qrSave", m).addEventListener("click", () => cv.toBlob(b => { const a = document.createElement("a"); a.href = URL.createObjectURL(b); a.download = t.id + ".png"; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); }));
  } });
}

const TRX_STATUS = { pending: ["Menunggu diambil", "near"], done: ["Sudah diserahkan", "safe"], cancelled: ["Dibatalkan", "grey"] };
function showMyOrders() {
  const mine = db.transactions.filter(t => t.nim === student.nim).sort((a, b) => b.ts.localeCompare(a.ts));
  openModal(`<span class="eyebrow">RIWAYAT SAYA</span><h2>Pesanan Saya</h2><p class="sub">Pesanan atas nama ${esc(student.name)} (${esc(student.nim)}).</p>
    <div class="order-list">${mine.length ? mine.map(t => `<div class="order-item"><div><b>${esc(t.medName)} × ${t.qty} ${esc(t.unit)}</b><small>${esc(t.id)} · ${fmtDT(t.ts)}</small></div>
      <div style="text-align:right"><span class="status ${TRX_STATUS[t.status][1]}">${TRX_STATUS[t.status][0]}</span>${t.status === "pending" ? `<div style="margin-top:8px"><button class="small-ghost" data-qr="${esc(t.id)}">Lihat QR</button></div>` : ""}</div></div>`).join("")
      : '<div class="empty-state">Belum ada pesanan.</div>'}</div>`, { onMount: m => $$("[data-qr]", m).forEach(b => b.addEventListener("click", () => showQR(db.transactions.find(t => t.id === b.dataset.qr)))) });
}

function showSuggest() {
  openModal(`<span class="eyebrow">USUL OBAT</span><h2>Saran Obat</h2><p class="sub">Tidak menemukan obat yang dibutuhkan? Kirim saran agar petugas UKS dapat mempertimbangkannya.</p>
    <form id="sugForm"><div class="form-grid"><label class="fld full">Nama obat yang disarankan<input name="name" required maxlength="60" placeholder="Contoh: Loperamide"></label>
    <label class="fld full">Keluhan / alasan (opsional)<textarea name="reason" maxlength="200" placeholder="Contoh: sering dibutuhkan saat diare ringan"></textarea></label></div>
    <div class="form-error" id="sugErr"></div><div class="modal-actions"><button type="button" class="small-ghost" data-close>Batal</button><button class="small-primary">Kirim Saran</button></div></form>`,
  { onMount: m => $("#sugForm", m).addEventListener("submit", e => {
    e.preventDefault(); const f = new FormData(e.target), name = f.get("name").trim(), key = name.toLowerCase();
    if (!name) return;
    if (db.medicines.some(x => x.name.toLowerCase() === key)) { $("#sugErr").textContent = `${name} sudah ada di katalog.`; return; }
    if (db.suggestions.some(s => s.name.trim().toLowerCase() === key && s.nim === student.nim)) { $("#sugErr").textContent = "Anda sudah pernah menyarankan obat ini."; return; }
    db.suggestions.push({ id: nid("sug"), ts: new Date().toISOString(), name, reason: f.get("reason").trim(), by: student.name, nim: student.nim, status: "baru" });
    save(); closeModal(); toast("Terima kasih! Saran obat sudah dikirim ke petugas UKS.");
  }) });
}

/* Event mahasiswa */
$("#loginForm").addEventListener("submit", e => {
  e.preventDefault();
  student = { name: $("#studentName").value.trim(), nim: $("#studentNim").value.trim(), prodi: $("#studentProdi").value.trim() };
  if (!student.name || !student.nim || !student.prodi) return;
  $("#helloName").textContent = student.name.split(" ")[0]; renderCatalog(); showScreen("catalogScreen"); toast("Selamat datang di SIMOBAT!");
});
$("#medicineGrid").addEventListener("click", e => { const c = e.target.closest(".medicine-card"); if (c) openDetail(c.dataset.id); });
$("#medicineGrid").addEventListener("keydown", e => { const c = e.target.closest(".medicine-card"); if (c && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); openDetail(c.dataset.id); } });
$("#orderBox").addEventListener("click", e => {
  const st = e.target.closest("[data-step]"); if (st) { orderQty += Number(st.dataset.step); renderOrderCard(); return; }
  if (e.target.closest("[data-order]")) createOrder();
});
$("#backToCatalog").addEventListener("click", () => { renderCatalog(); showScreen("catalogScreen"); });
$("#searchInput").addEventListener("input", e => { renderCatalog(); $("#clearSearch").style.display = e.target.value ? "block" : "none"; });
$("#clearSearch").addEventListener("click", () => { $("#searchInput").value = ""; $("#clearSearch").style.display = "none"; renderCatalog(); });
$("#myOrdersBtn").addEventListener("click", showMyOrders);
$("#suggestBtn").addEventListener("click", showSuggest);
$("#brandLink").addEventListener("click", e => { e.preventDefault(); if ($("#adminScreen").classList.contains("active")) return; goStudentHome(); });

/* ==========================================================
   AKSES PETUGAS (kode masuk)
   ========================================================== */
let adminAuthed = false, failCount = 0, lockUntil = 0, idleTimer;
function bumpIdle() { clearTimeout(idleTimer); if (adminAuthed) idleTimer = setTimeout(() => { adminLogout(); toast("Panel dikunci otomatis karena tidak ada aktivitas."); }, IDLE_LOCK_MS); }
["click", "keydown", "touchstart"].forEach(ev => document.addEventListener(ev, bumpIdle, { passive: true }));

function askAdminCode() {
  if (adminAuthed) { showAdmin("dashboard"); return; }
  openModal(`<span class="eyebrow">AKSES TERBATAS</span><h2>Masuk Panel Petugas</h2><p class="sub">Masukkan kode akses petugas UKS untuk memantau dan mengelola persediaan obat.</p>
    <form id="codeForm"><label class="fld">Kode akses<input type="password" name="code" autocomplete="off" required placeholder="••••••••"></label>
    <div class="form-error" id="codeErr"></div><div class="modal-actions"><button type="button" class="small-ghost" data-close>Batal</button><button class="small-primary">Masuk</button></div></form>`,
  { onMount: m => $("#codeForm", m).addEventListener("submit", e => {
    e.preventDefault(); const err = $("#codeErr"), wait = Math.ceil((lockUntil - Date.now()) / 1000);
    if (wait > 0) { err.textContent = `Terlalu banyak percobaan. Coba lagi dalam ${wait} detik.`; return; }
    if (sha256hex(new FormData(e.target).get("code").trim()) === ADMIN_HASH) { adminAuthed = true; failCount = 0; closeModal(); showAdmin("dashboard"); bumpIdle(); }
    else { failCount++; if (failCount >= 5) { lockUntil = Date.now() + 30000; failCount = 0; err.textContent = "Kode salah 5 kali. Akses dikunci 30 detik."; } else err.textContent = `Kode akses salah (${failCount}/5).`; e.target.reset(); }
  }) });
}
function adminLogout() {
  adminAuthed = false; clearTimeout(idleTimer); stopScanner(); stopPair(); closeModal(); goStudentHome();
}
$("#adminShortcut").addEventListener("click", askAdminCode);
$("#adminLogout").addEventListener("click", adminLogout);

/* ==========================================================
   PANEL PETUGAS
   ========================================================== */
const TABS = {
  dashboard: ["Dashboard", "Ringkasan persediaan, pemindai QR pesanan mahasiswa, dan status obat."],
  medicines: ["Data Obat", "Daftar obat, status persediaan, dan gambar obat."],
  incoming: ["Obat Masuk & Batch", "Pendataan obat masuk sekaligus nomor batch, urut dari data masuk terlama."],
  outgoing: ["Obat Keluar", "Obat yang keluar pada hari terpilih: transaksi mahasiswa, kedaluwarsa, atau manual."],
  reports: ["Laporan Persediaan", "Ringkasan persediaan seluruh obat, urut abjad."],
  history: ["Riwayat Transaksi", "Seluruh pembaruan transaksi pada hari terpilih."],
  suggestions: ["Saran Obat", "Obat yang disarankan mahasiswa dan belum terdata di katalog."],
};
let currentTab = "dashboard", adminQ = "", sortMode = "az", dayFilter = todayKey();

function showAdmin(tab) {
  if (!adminAuthed) { askAdminCode(); return; }
  if (tab !== currentTab || !$("#adminScreen").classList.contains("active")) { stopScanner(); adminQ = ""; sortMode = "az"; dayFilter = todayKey(); }
  currentTab = tab;
  $$("[data-admin-tab].side-link").forEach(b => b.classList.toggle("selected", b.dataset.adminTab === tab));
  $("#adminTitle").textContent = TABS[tab][0]; $("#adminSubtitle").textContent = TABS[tab][1];
  renderAdmin(); showScreen("adminScreen");
}
$$("[data-admin-tab]").forEach(b => b.addEventListener("click", e => { e.preventDefault(); showAdmin(b.dataset.adminTab); }));

function updateBadges() {
  const p = db.transactions.filter(t => t.status === "pending").length, s = groupSuggestions().filter(g => g.status === "baru").length;
  [["#badgePending", p], ["#badgeSuggest", s]].forEach(([sel, n]) => { const el = $(sel); el.textContent = n; el.hidden = n === 0; });
}

function toolbarHTML(tab) {
  const search = `<input class="admin-search" id="adminSearch" type="search" placeholder="Cari data...">`;
  const seg = `<div class="seg" role="group" aria-label="Urutan"><button data-act="sort" data-mode="az" class="${sortMode === "az" ? "on" : ""}">Abjad A–Z</button><button data-act="sort" data-mode="status" class="${sortMode === "status" ? "on" : ""}">Urut Status</button></div>`;
  const date = `<input class="date-input" type="date" id="dayFilter" value="${dayFilter}" max="${todayKey()}">`;
  const L = { dashboard: [search + seg, ""], medicines: [search + seg, `<button class="small-primary" data-act="add-med">＋ Tambah Obat</button>`],
    incoming: [search, `<button class="small-primary" data-act="add-in">＋ Catat Obat Masuk</button>`],
    outgoing: [date + search, `<button class="small-ghost" data-act="dispose-expired">🗑 Buang Kedaluwarsa</button><button class="small-primary" data-act="add-out">－ Keluar Manual</button>`],
    reports: [search, `<button class="small-ghost" data-act="backup">💾 Cadangkan Data</button><label class="small-ghost" style="cursor:pointer">♻ Pulihkan<input type="file" accept="application/json,.json" id="restoreFile" hidden></label><button class="small-ghost" data-act="csv">⬇ Unduh CSV</button><button class="small-primary" data-act="print">🖨 Cetak</button>`],
    history: [date + search, ""], suggestions: [search, ""] }[tab];
  return `<div class="admin-toolbar"><div class="toolbar-left">${L[0]}</div><div class="toolbar-right">${L[1]}</div></div>`;
}
function renderAdmin() {
  const root = $("#adminContent");
  if (currentTab === "dashboard") {
    root.innerHTML = `<div id="dashStats" class="stats-grid"></div><div id="dashAlerts" class="alert-grid"></div>
      <div class="dash-grid">${scannerHTML()}<section class="panel" id="pendingPanel"></section></div>${toolbarHTML("dashboard")}<div id="tableArea"></div>`;
    renderDashParts();
  } else root.innerHTML = `${toolbarHTML(currentTab)}<div id="tableArea"></div>`;
  renderTableArea(); const q = $("#adminSearch"); if (q) q.value = adminQ; updateBadges();
}
function refreshAdmin() { if (currentTab === "dashboard") renderDashParts(); renderTableArea(); updateBadges(); }

/* ----- Tabel ----- */
function tableCard(title, note, head, rows, empty = "Belum ada data.") {
  return `<div class="table-card"><div class="table-head"><h3>${title}</h3><span class="note">${note}</span></div><div class="table-scroll"><table><thead><tr>${head}</tr></thead><tbody>${rows || `<tr><td colspan="12" style="text-align:center;color:#8194aa;padding:28px">${empty}</td></tr>`}</tbody></table></div></div>`;
}
function renderTableArea() {
  const area = $("#tableArea"); if (!area) return;
  area.innerHTML = { dashboard: medTableHTML, medicines: medTableHTML, incoming: incomingHTML, outgoing: outgoingHTML, reports: reportHTML, history: historyHTML, suggestions: suggestionHTML }[currentTab]();
  labelCells(area); applyFilter();
}
function labelCells(root) {
  $$("table", root).forEach(t => {
    const heads = $$("thead th", t).map(h => h.textContent.trim());
    $$("tbody tr", t).forEach(tr => { let i = 0; $$("td", tr).forEach(td => { if (td.colSpan > 1) return; td.dataset.label = heads[i++] || ""; }); });
  });
}
function applyFilter() {
  const q = adminQ.toLowerCase();
  $$("#tableArea tbody tr").forEach(r => { r.style.display = !q || r.textContent.toLowerCase().includes(q) ? "" : "none"; });
}

function medTableHTML() {
  const full = currentTab === "medicines", rows = sortedMeds(sortMode).map(({ m, i }) => {
    const f = i.focus, st = pillsHTML(i);
    const stock = `${i.usable} ${esc(m.unit)}${i.reserved ? ` <small style="color:#8496ab">(ditahan ${i.reserved})</small>` : ""}`;
    if (!full) return `<tr><td>${esc(m.name)}</td><td>${stock}</td><td>${f ? esc(f.batchNo) : "-"}</td><td>${f ? fmtDate(f.expiry) : "-"}</td><td>${st}</td></tr>`;
    return `<tr><td><div class="med-cell"><img src="${artURI(m)}" alt=""><span>${esc(m.name)}</span></div></td><td>${esc(m.category)}</td><td>${stock}</td><td>${m.minStock} ${esc(m.unit)}</td>
      <td>${f ? fmtDate(f.expiry) : "-"}</td><td>${st}</td><td><div class="row-actions"><button class="small-ghost" data-act="set-img" data-id="${m.id}">🖼 Gambar</button></div></td></tr>`;
  }).join("");
  const order = sortMode === "status" ? "Urut status: kedaluwarsa → mendekati kedaluwarsa → stok menipis → aman" : "Urut abjad A–Z";
  return full ? tableCard("Data Obat", order, "<th>NAMA OBAT</th><th>GOLONGAN</th><th>STOK TERSEDIA</th><th>STOK MINIMUM</th><th>KEDALUWARSA TERDEKAT</th><th>STATUS</th><th>AKSI</th>", rows)
    : tableCard("Tabel Persediaan Obat", order, "<th>NAMA OBAT</th><th>JUMLAH STOK</th><th>NOMOR BATCH</th><th>TANGGAL KEDALUWARSA</th><th>STATUS PERSEDIAAN</th>", rows);
}
function incomingHTML() {
  const rows = [...db.batches].sort((a, b) => a.receivedAt.localeCompare(b.receivedAt)).map(b => {
    const m = med(b.medId), [st, c] = batchStatus(b);
    return `<tr><td>${fmtDT(b.receivedAt)}</td><td>${esc(m.name)}</td><td>${esc(b.batchNo)}</td><td class="num">${b.qtyIn} ${esc(m.unit)}</td><td class="num">${b.qty} ${esc(m.unit)}</td><td>${fmtDate(b.expiry)}</td><td><span class="status ${c}">${st}</span></td>
      <td>${isExpired(b) && b.qty > 0 ? `<button class="small-ghost danger" data-act="dispose-batch" data-id="${b.id}">Buang</button>` : ""}</td></tr>`;
  }).join("");
  return tableCard("Data Obat Masuk & Batch", "Urut dari data masuk terlama", "<th>TANGGAL &amp; JAM MASUK</th><th>NAMA OBAT</th><th>NOMOR BATCH</th><th class='num'>JUMLAH MASUK</th><th class='num'>SISA</th><th>KEDALUWARSA</th><th>STATUS BATCH</th><th>AKSI</th>", rows);
}
const REASON = { transaksi: ["Transaksi mahasiswa", "info"], kedaluwarsa: ["Kedaluwarsa", "expired"], manual: ["Manual", "near"] };
function outgoingHTML() {
  const list = db.outgoing.filter(o => dayKey(o.ts) === dayFilter).sort((a, b) => a.ts.localeCompare(b.ts));
  const chips = `<div class="sum-chips"><div class="chip">Entri keluar<b>${list.length}</b></div><div class="chip">Total unit berkurang<b>${sum(list, o => o.qty)}</b></div>
    <div class="chip">Via transaksi<b>${sum(list.filter(o => o.reason === "transaksi"), o => o.qty)}</b></div><div class="chip">Kedaluwarsa<b>${sum(list.filter(o => o.reason === "kedaluwarsa"), o => o.qty)}</b></div></div>`;
  const rows = list.map(o => { const [r, c] = REASON[o.reason] || [o.reason, "grey"];
    return `<tr><td>${fmtTime(o.ts)}</td><td>${esc(o.medName)}</td><td>${esc(o.batchNo)}</td><td class="num">−${o.qty} ${esc(o.unit)}</td><td class="num">${o.remaining} ${esc(o.unit)}</td><td>${fmtDate(o.expiry)}</td><td><span class="status ${c}">${r}</span></td><td>${esc(o.who || o.note || "-")}${o.ref ? ` <small style="color:#8496ab">· ${esc(o.ref)}</small>` : ""}</td></tr>`; }).join("");
  return chips + tableCard("Obat Keluar", dayFilter === todayKey() ? "Hari ini" : fmtDate(dayFilter), "<th>JAM</th><th>NAMA OBAT</th><th>NOMOR BATCH</th><th class='num'>JUMLAH BERKURANG</th><th class='num'>SISA BATCH</th><th>KEDALUWARSA</th><th>ALASAN</th><th>PENERIMA / KETERANGAN</th>", rows, "Belum ada obat keluar pada tanggal ini.");
}
function reportData() {
  return db.medicines.slice().sort((a, b) => byName(a.name, b.name)).map(m => { const i = medInfo(m); return { m, i }; });
}
function reportHTML() {
  const rows = reportData().map(({ m, i }) => `<tr><td>${esc(m.name)}</td><td>${esc(m.category)}</td><td class="num">${i.physical} ${esc(m.unit)}</td><td class="num">${i.expQty}</td><td class="num">${i.reserved}</td><td class="num"><b>${i.available}</b> ${esc(m.unit)}</td><td class="num">${i.activeBatches}</td><td>${i.nearest ? fmtDate(i.nearest.expiry) : "-"}</td><td>${pillsHTML(i)}</td></tr>`).join("");
  return tableCard("Laporan Persediaan Obat", `Per ${fmtDate(new Date())} · urut abjad`, "<th>NAMA OBAT</th><th>GOLONGAN</th><th class='num'>STOK FISIK</th><th class='num'>KEDALUWARSA</th><th class='num'>DITAHAN</th><th class='num'>TERSEDIA</th><th class='num'>BATCH AKTIF</th><th>KEDALUWARSA TERDEKAT</th><th>STATUS</th>", rows);
}
const LOGLABEL = { order: ["Pesanan dibuat", "info"], handover: ["Obat diserahkan", "safe"], cancel: ["Pesanan dibatalkan", "grey"], incoming: ["Obat masuk", "safe"], expired: ["Dibuang (kedaluwarsa)", "expired"], manual: ["Keluar manual", "near"], med: ["Obat baru", "info"] };
function historyHTML() {
  const list = db.log.filter(l => dayKey(l.ts) === dayFilter).sort((a, b) => b.ts.localeCompare(a.ts));
  const cnt = t => list.filter(l => l.type === t).length;
  const chips = `<div class="sum-chips"><div class="chip">Pesanan dibuat<b>${cnt("order")}</b></div><div class="chip">Diserahkan<b>${cnt("handover")}</b></div><div class="chip">Dibatalkan<b>${cnt("cancel")}</b></div><div class="chip">Obat masuk<b>${cnt("incoming")}</b></div></div>`;
  const rows = list.map(l => { const [t, c] = LOGLABEL[l.type] || [l.type, "grey"];
    return `<tr><td>${fmtTime(l.ts)}</td><td><span class="status ${c}">${t}</span></td><td>${esc(l.medName || "-")}</td><td class="num">${l.qty != null ? l.qty + " " + esc(l.unit || "") : "-"}</td><td>${esc(l.who || "-")}</td><td>${esc(l.detail || "")}${l.ref ? ` <small style="color:#8496ab">· ${esc(l.ref)}</small>` : ""}</td></tr>`; }).join("");
  return chips + tableCard("Riwayat Transaksi", (dayFilter === todayKey() ? "Hari ini" : fmtDate(dayFilter)) + " · pembaruan terbaru di atas", "<th>JAM</th><th>JENIS</th><th>NAMA OBAT</th><th class='num'>JUMLAH</th><th>PIHAK</th><th>KETERANGAN</th>", rows, "Belum ada transaksi pada tanggal ini.");
}

/* ----- Saran obat ----- */
const SUG_STATUS = { baru: "Baru", dipertimbangkan: "Dipertimbangkan", ditambahkan: "Sudah ditambahkan", ditolak: "Ditolak" };
function groupSuggestions() {
  const g = {};
  db.suggestions.forEach(s => { const k = s.name.trim().toLowerCase(); (g[k] = g[k] || { key: k, name: s.name.trim(), items: [] }).items.push(s); });
  return Object.values(g).map(x => { x.items.sort((a, b) => b.ts.localeCompare(a.ts)); x.latest = x.items[0]; x.status = x.items.some(i => i.status === "baru") ? "baru" : x.latest.status; return x; })
    .sort((a, b) => b.items.length - a.items.length || b.latest.ts.localeCompare(a.latest.ts));
}
function suggestionHTML() {
  const rows = groupSuggestions().map(g => {
    const listed = db.medicines.some(m => m.name.toLowerCase() === g.key);
    const reasons = [...new Set(g.items.map(i => i.reason).filter(Boolean))].slice(0, 2).join("; ") || "-";
    return `<tr><td>${esc(g.name)}${listed ? ' <span class="status safe">Sudah terdata</span>' : ' <span class="status low">Belum terdata</span>'}</td><td class="num">${g.items.length}</td>
      <td title="${esc(g.items.map(i => i.by + " (" + i.nim + ")").join(", "))}">${esc(g.items[0].by)}${g.items.length > 1 ? ` +${g.items.length - 1}` : ""}</td><td style="white-space:normal;min-width:180px">${esc(reasons)}</td><td>${fmtDT(g.latest.ts)}</td>
      <td><select class="date-input" style="height:36px" data-act="sug-status" data-key="${esc(g.key)}">${Object.entries(SUG_STATUS).map(([k, v]) => `<option value="${k}" ${g.status === k ? "selected" : ""}>${v}</option>`).join("")}</select></td>
      <td><div class="row-actions">${listed ? "" : `<button class="small-ghost" data-act="sug-add" data-key="${esc(g.key)}">＋ Tambah ke Data Obat</button>`}<button class="small-ghost danger" data-act="sug-del" data-key="${esc(g.key)}">Hapus</button></div></td></tr>`;
  }).join("");
  return tableCard("Daftar Saran Obat", "Urut dari yang paling banyak disarankan", "<th>NAMA OBAT</th><th class='num'>PENGUSUL</th><th>DISARANKAN OLEH</th><th>ALASAN / KELUHAN</th><th>TERAKHIR</th><th>STATUS</th><th>AKSI</th>", rows, "Belum ada saran obat dari mahasiswa.");
}

/* ----- Dashboard: statistik, peringatan, antrean pesanan ----- */
function renderDashParts() {
  const infos = sortedMeds("az"), by = f => infos.filter(x => f(x.i));
  const low = by(i => i.flags.includes("low")), near = by(i => i.flags.includes("near")), exp = by(i => i.flags.includes("expired"));
  const stat = $("#dashStats"); if (!stat) return;
  stat.innerHTML = `<div class="stat-card"><span class="stat-icon">⚕</span><div><small>Total Jenis Obat</small><strong>${db.medicines.length}</strong><em>Terdaftar di UKS</em></div></div>
    <div class="stat-card"><span class="stat-icon">⬡</span><div><small>Total Stok Tersedia</small><strong>${sum(infos, x => x.i.available).toLocaleString("id-ID")}</strong><em>Unit siap diberikan</em></div></div>
    <div class="stat-card warning"><span class="stat-icon">↘</span><div><small>Stok Menipis</small><strong>${low.length}</strong><em>Perlu diperiksa</em></div></div>
    <div class="stat-card ${exp.length ? "danger" : "warning"}"><span class="stat-icon">◷</span><div><small>Mendekati / Lewat Kedaluwarsa</small><strong>${near.length + exp.length}</strong><em>${exp.length ? exp.length + " sudah kedaluwarsa" : "Perlu pemeriksaan"}</em></div></div>`;
  const names = a => a.map(x => esc(x.m.name)).join(", ");
  const cards = [];
  if (exp.length) cards.push(`<div class="alert-card bad"><b>⚠ Sudah kedaluwarsa</b>${names(exp)} — buang batch lewat menu Obat Keluar.</div>`);
  if (near.length) cards.push(`<div class="alert-card"><b>⚠ Mendekati kedaluwarsa (≤ ${NEAR_DAYS} hari)</b>${names(near)}</div>`);
  if (low.length) cards.push(`<div class="alert-card"><b>⚠ Stok menipis</b>${names(low)}</div>`);
  if (!cards.length) cards.push('<div class="alert-card good"><b>✓ Semua persediaan aman</b>Tidak ada obat yang menipis atau mendekati kedaluwarsa.</div>');
  $("#dashAlerts").innerHTML = cards.join("");
  const pend = db.transactions.filter(t => t.status === "pending").sort((a, b) => a.ts.localeCompare(b.ts));
  $("#pendingPanel").innerHTML = `<div class="panel-pad"><h3>Pesanan Menunggu Diambil (${pend.length})</h3><p class="hint">Pindai QR mahasiswa atau pilih pesanan dari daftar ini.</p></div>
    <div class="order-list" style="padding:0 20px 18px;max-height:430px;overflow:auto">${pend.length ? pend.map(t => `<div class="order-item"><div><b>${esc(t.name)} · ${esc(t.nim)}</b><small>${esc(t.medName)} × ${t.qty} ${esc(t.unit)} · ${fmtTime(t.ts)}</small></div>
      <button class="small-primary" data-act="open-trx" data-id="${esc(t.id)}">Proses</button></div>`).join("") : '<div class="empty-state" style="padding:26px">Tidak ada pesanan yang menunggu.</div>'}</div>`;
}

/* ----- Pemindai QR ----- */
function scannerHTML() {
  return `<section class="panel panel-pad" id="scanPanel"><h3>Pindai QR Pesanan Mahasiswa</h3><p class="hint">Arahkan kamera ke QR di layar HP mahasiswa untuk melihat data pemesan, obat, dan waktu pesan.</p>
    <div class="scan-view" id="scanView"><video id="scanVideo" playsinline muted></video><img id="remoteFrame" alt="Tampilan kamera HP"><div class="remote-badge">📱 Kamera HP · langsung</div><div class="scan-frame"></div><div class="scan-line"></div><div class="scan-idle"><b>📷</b>Kamera belum aktif</div></div>
    <div class="row-actions"><button class="small-primary" data-act="scan-start" id="scanStartBtn">▶ Mulai Kamera</button><button class="small-ghost" data-act="scan-stop">■ Hentikan</button>
      <label class="small-ghost" style="cursor:pointer">🖼 Unggah foto QR<input type="file" accept="image/*" id="scanFile" hidden></label>
      <button class="small-ghost accent-btn" data-act="pair-open">📱 Pakai Kamera HP</button></div><div class="pair-status" id="pairStatus" hidden></div>
    <div class="manual-row"><input id="manualCode" placeholder="Atau ketik kode pesanan, mis. TRX-261219-143207AB"><button class="small-primary" data-act="manual-check">Cek</button></div>
    <div id="scanResult"></div></section>`;
}
let scanStream = null, scanRAF = 0, detector = null, lastScan = "", lastTick = 0, scanCanvas = null;
function ensureDecoder() {
  if (!detector && "BarcodeDetector" in window) { try { detector = new BarcodeDetector({ formats: ["qr_code"] }); } catch (e) { detector = null; } }
  return true;   // pembaca bawaan (qr-decode.js) selalu ada, tanpa internet
}
async function decodeSource(src, w, h) {
  if (detector) { try { const r = await detector.detect(src); if (r[0]?.rawValue) return r[0].rawValue; } catch (e) { /* pakai pembaca bawaan */ } }
  const c = scanCanvas || (scanCanvas = document.createElement("canvas")), k = Math.min(1, 640 / Math.max(w, h));
  c.width = Math.round(w * k); c.height = Math.round(h * k);
  const g = c.getContext("2d", { willReadFrequently: true }); g.drawImage(src, 0, 0, c.width, c.height);
  const d = g.getImageData(0, 0, c.width, c.height); return QRDecode.decode(d.data, d.width, d.height);
}
async function startScanner() {
  if (scanStream) return;
  if (!navigator.mediaDevices?.getUserMedia) { toast("Kamera tidak didukung di sini. Gunakan unggah foto atau kode manual."); return; }
  ensureDecoder();
  try { scanStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false }); }
  catch (e) { toast("Kamera tidak bisa diakses. Klik Izinkan pada kotak izin kamera di browser (perlu HTTPS atau localhost)."); return; }
  const v = $("#scanVideo"); if (!v) { stopScanner(); return; }
  v.srcObject = scanStream; await v.play().catch(() => {}); $("#scanView").classList.add("live"); scanLoop();
}
function stopScanner() {
  cancelAnimationFrame(scanRAF); if (scanStream) scanStream.getTracks().forEach(t => t.stop()); scanStream = null;
  const v = $("#scanVideo"); if (v) v.srcObject = null; const sv = $("#scanView"); if (sv) sv.classList.remove("live");
}
function scanLoop() {
  scanRAF = requestAnimationFrame(async ts => {
    if (!scanStream) return; const v = $("#scanVideo");
    if (v && v.readyState >= 2 && ts - lastTick > 200) {
      lastTick = ts;
      try { const text = await decodeSource(v, v.videoWidth, v.videoHeight); if (text && text !== lastScan) { lastScan = text; setTimeout(() => (lastScan = ""), 3000); handleScanText(text); } } catch (e) { /* frame gagal */ }
    }
    scanLoop();
  });
}
async function scanImageFile(file) {
  if (!file) return; ensureDecoder();
  try {
    const bmp = await createImageBitmap(file), text = await decodeSource(bmp, bmp.width, bmp.height);
    if (text) handleScanText(text); else toast("QR tidak terbaca pada foto. Coba foto yang lebih jelas dan tidak terpotong.");
  } catch (e) { toast("Foto tidak dapat dibaca."); }
}

async function resolveTrx(text) {
  text = String(text).trim(); let id = text.toUpperCase(), data = null;
  if (/^SB\|/i.test(text)) id = text.slice(3).trim().toUpperCase();
  else if (text.startsWith("SIMOBAT|")) {
    const p = text.split("|");
    if (p.length >= 10) { id = p[2]; data = { id: p[2], medId: p[3], qty: Number(p[4]), ts: p[5], name: p[6], nim: p[7], prodi: p[8], medName: p[9] }; }
    else return { error: "Format QR tidak lengkap." };
  }
  let t = db.transactions.find(x => x.id === id);
  if (!t && CLOUD && /^[A-Z0-9-]{6,40}$/.test(id)) {      // belum sempat tersinkron: ambil langsung dari server
    try { const r = await rest("GET", `simobat/transactions/${id}`); if (r && r.id) { if (!db.transactions.some(x => x.id === r.id)) db.transactions.push(r); t = db.transactions.find(x => x.id === id); } } catch (e) { /* lanjut */ }
  }
  if (!t && data) {                              // QR dari perangkat lain: buat data pesanan dari isi QR
    const m = db.medicines.find(x => x.id === data.medId && x.name === data.medName) || db.medicines.find(x => x.name === data.medName);
    if (!m || !(data.qty > 0) || isNaN(new Date(data.ts))) return { error: "Obat pada QR tidak ditemukan di data ini." };
    t = { id, ts: new Date(data.ts).toISOString(), name: data.name, nim: data.nim, prodi: data.prodi, medId: m.id, medName: m.name, unit: m.unit, qty: data.qty, status: "pending", doneAt: null };
    db.transactions.push(t); addLog("order", { medName: m.name, qty: t.qty, unit: m.unit, who: `${t.name} (${t.nim})`, detail: "Pesanan dari QR perangkat mahasiswa", ref: id }); save();
  }
  return t ? { t } : { error: `Kode ${esc(text.slice(0, 40))} tidak ditemukan.` };
}
async function handleScanText(text) {
  if (currentTab !== "dashboard") return;
  const r = await resolveTrx(text), box = $("#scanResult"); if (!box) return;
  if (r.error) { box.innerHTML = `<div class="scan-result bad"><h4>QR tidak valid</h4>${r.error}</div>`; return; }
  showScanResult(r.t); refreshAdmin();
}
function showScanResult(t) {
  const box = $("#scanResult"); if (!box) return;
  const m = med(t.medId), [stLabel] = TRX_STATUS[t.status];
  let plan = "", can = false, cls = t.status === "done" ? "good" : t.status === "cancelled" ? "bad" : "";
  if (t.status === "pending") {
    const p = planFEFO(m, t.qty); can = p.ok;
    plan = p.ok ? p.plan.map(x => `${esc(x.b.batchNo)} (exp ${fmtDate(x.b.expiry)}) × ${x.take}`).join("<br>") : "Stok batch yang masih berlaku tidak mencukupi. Periksa kedaluwarsa.";
    if (!p.ok) cls = "bad";
  }
  box.innerHTML = `<div class="scan-result ${cls}"><h4>${t.status === "done" ? "✓ " : ""}Data Pesanan · ${stLabel}</h4><dl class="kv"><dt>Kode</dt><dd>${esc(t.id)}</dd><dt>Nama</dt><dd>${esc(t.name)}</dd><dt>NIM</dt><dd>${esc(t.nim)}</dd><dt>Program studi</dt><dd>${esc(t.prodi)}</dd>
    <dt>Jenis obat</dt><dd>${esc(t.medName)}</dd><dt>Jumlah</dt><dd>${t.qty} ${esc(t.unit)}</dd><dt>Waktu pesan</dt><dd>${fmtDT(t.ts)}</dd>
    ${t.status === "done" ? `<dt>Diserahkan</dt><dd>${fmtDT(t.doneAt)}</dd>` : ""}${plan ? `<dt>Batch diambil</dt><dd>${plan}</dd>` : ""}</dl>
    ${t.status === "pending" ? `<div class="row-actions" style="margin-top:14px"><button class="small-primary ok" data-act="handover" data-id="${esc(t.id)}" ${can ? "" : "disabled"}>✓ Serahkan Obat</button><button class="small-primary danger" data-act="cancel-trx" data-id="${esc(t.id)}">Batalkan Pesanan</button></div>` : ""}</div>`;
}
function handover(id) {
  const t = db.transactions.find(x => x.id === id); if (!t || t.status !== "pending") { toast("Pesanan ini sudah diproses."); return; }
  const m = med(t.medId), done = deductFEFO(m, t.qty, { reason: "transaksi", ref: t.id, who: `${t.name} (${t.nim})` });
  if (!done) { toast("Stok batch yang masih berlaku tidak mencukupi."); showScanResult(t); return; }
  t.status = "done"; t.doneAt = new Date().toISOString();
  addLog("handover", { medName: m.name, qty: t.qty, unit: m.unit, who: `${t.name} (${t.nim})`, detail: "Batch " + done.map(o => `${o.batchNo}×${o.qty}`).join(", "), ref: t.id });
  save(); toast(`Obat ${m.name} diserahkan kepada ${t.name}.`); showScanResult(t); refreshAdmin();
}
function cancelTrx(id) {
  const t = db.transactions.find(x => x.id === id); if (!t || t.status !== "pending") return;
  if (!confirm(`Batalkan pesanan ${t.id} (${t.medName} × ${t.qty})?`)) return;
  t.status = "cancelled"; t.doneAt = new Date().toISOString();
  addLog("cancel", { medName: t.medName, qty: t.qty, unit: t.unit, who: `${t.name} (${t.nim})`, detail: "Dibatalkan petugas, stok dilepas kembali", ref: t.id });
  save(); toast("Pesanan dibatalkan."); showScanResult(t); refreshAdmin();
}

/* ----- Formulir petugas ----- */
function readImage(file, max = 480) {
  return new Promise((res, rej) => {
    if (!file || !file.type.startsWith("image/")) return rej(new Error("File harus berupa gambar."));
    const fr = new FileReader(); fr.onerror = () => rej(new Error("Gagal membaca file."));
    fr.onload = () => {
      const img = new Image(); img.onerror = () => rej(new Error("Gambar tidak valid."));
      img.onload = () => {
        const s = Math.min(1, max / Math.max(img.width, img.height)), c = document.createElement("canvas");
        c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
        const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
        res(c.toDataURL("image/jpeg", .85));
      };
      img.src = fr.result;
    };
    fr.readAsDataURL(file);
  });
}
const medOptions = () => db.medicines.slice().sort((a, b) => byName(a.name, b.name)).map(m => `<option value="${m.id}">${esc(m.name)} (${esc(m.unit)})</option>`).join("");
const PALETTE = ["#1767c5", "#f08a24", "#12a8b8", "#f2b705", "#d9435a", "#3b9be8", "#8a5a3c", "#2f9e6b", "#7b5ac8"];

function addMedModal(prefill = "") {
  let img = null;
  openModal(`<span class="eyebrow">DATA OBAT</span><h2>Tambah Obat Baru</h2><p class="sub">Lengkapi data obat. Stok awal bisa diisi sekarang atau dicatat nanti lewat Obat Masuk &amp; Batch.</p>
    <form id="medForm"><div class="form-grid"><label class="fld full">Nama obat<input name="name" required maxlength="50" value="${esc(prefill)}"></label>
    <label class="fld full">Golongan obat<input name="category" required maxlength="60" placeholder="Contoh: Antidiare"></label>
    <label class="fld full">Kegunaan<textarea name="use" required maxlength="300"></textarea></label>
    <label class="fld full">Keluhan terkait <small>(pisahkan dengan koma)</small><input name="complaints" placeholder="Diare, mual"></label>
    <label class="fld">Satuan<select name="unit"><option>tablet</option><option>kapsul</option><option>sachet</option><option>botol</option><option>tube</option><option>strip</option></select></label>
    <label class="fld">Bentuk kemasan<select name="shape"><option value="box">Kotak</option><option value="bottle">Botol</option><option value="sachet">Sachet</option></select></label>
    <label class="fld">Stok minimum<input type="number" name="minStock" min="0" value="20" required></label><label class="fld">Maks. per pesanan<input type="number" name="maxOrder" min="1" value="3" required></label>
    <div class="fld full">Gambar obat <small>(opsional — jika kosong dibuat otomatis)</small><div class="img-pick"><div class="thumb" id="imgThumb">Belum ada</div><label class="small-ghost" style="cursor:pointer">Pilih gambar<input type="file" accept="image/*" id="imgFile" hidden></label></div></div>
    <label class="fld">No. batch awal <small>(opsional)</small><input name="batchNo" maxlength="30"></label><label class="fld">Jumlah awal<input type="number" name="qty" min="0" value="0"></label>
    <label class="fld full">Tanggal kedaluwarsa batch awal<input type="date" name="expiry"></label></div>
    <div class="form-error" id="medErr"></div><div class="modal-actions"><button type="button" class="small-ghost" data-close>Batal</button><button class="small-primary">Simpan Obat</button></div></form>`,
  { cls: "wide", onMount: m => {
    $("#imgFile", m).addEventListener("change", async e => { try { img = await readImage(e.target.files[0]); $("#imgThumb", m).innerHTML = `<img src="${img}" alt="">`; } catch (er) { $("#medErr", m).textContent = er.message; } });
    $("#medForm", m).addEventListener("submit", e => {
      e.preventDefault(); const f = Object.fromEntries(new FormData(e.target)), err = $("#medErr", m), name = f.name.trim();
      if (db.medicines.some(x => x.name.toLowerCase() === name.toLowerCase())) { err.textContent = "Nama obat sudah ada di data."; return; }
      const qty = Number(f.qty) || 0;
      if (qty > 0 && (!f.batchNo.trim() || !f.expiry)) { err.textContent = "Isi nomor batch dan tanggal kedaluwarsa untuk stok awal."; return; }
      if (qty > 0 && daysUntil(f.expiry) < 0) { err.textContent = "Tanggal kedaluwarsa sudah lewat."; return; }
      const nm = { id: nid("med"), name, category: f.category.trim(), use: f.use.trim(), complaints: f.complaints.split(",").map(s => s.trim()).filter(Boolean), shape: f.shape, color: PALETTE[db.medicines.length % PALETTE.length],
        unit: f.unit, minStock: Number(f.minStock) || 0, maxOrder: Math.max(1, Number(f.maxOrder) || 1), image: null };
      if (img) markImage(nm, img);
      if (!nm.complaints.length) nm.complaints = ["Sesuai arahan tenaga kesehatan"];
      db.medicines.push(nm); addLog("med", { medName: name, who: "Petugas UKS", detail: "Obat baru ditambahkan ke data" });
      if (qty > 0) { const b = { id: nid("batch"), medId: nm.id, batchNo: f.batchNo.trim(), qtyIn: qty, qty, expiry: f.expiry, receivedAt: new Date().toISOString() }; db.batches.push(b);
        addLog("incoming", { medName: name, qty, unit: nm.unit, who: "Petugas UKS", detail: "Batch " + b.batchNo, ref: b.batchNo }); }
      db.suggestions.forEach(s => { if (s.name.trim().toLowerCase() === name.toLowerCase()) s.status = "ditambahkan"; });
      save(); closeModal(); refreshAdmin(); toast(`${name} ditambahkan.`);
    });
  } });
}
function addIncomingModal() {
  openModal(`<span class="eyebrow">OBAT MASUK &amp; BATCH</span><h2>Catat Obat Masuk</h2><p class="sub">Setiap penerimaan obat dicatat sebagai satu batch.</p>
    <form id="inForm"><div class="form-grid"><label class="fld full">Nama obat<select name="medId">${medOptions()}</select></label>
    <label class="fld">Nomor batch<input name="batchNo" required maxlength="30" placeholder="BT-XXX-2612"></label><label class="fld">Jumlah masuk<input type="number" name="qty" min="1" required></label>
    <label class="fld">Tanggal kedaluwarsa<input type="date" name="expiry" required></label><label class="fld">Tanggal &amp; jam masuk<input type="datetime-local" name="at" value="${nowLocalInput()}" max="${nowLocalInput()}" required></label></div>
    <div class="form-error" id="inErr"></div><div class="modal-actions"><button type="button" class="small-ghost" data-close>Batal</button><button class="small-primary">Simpan</button></div></form>`,
  { onMount: m => $("#inForm", m).addEventListener("submit", e => {
    e.preventDefault(); const f = Object.fromEntries(new FormData(e.target)), err = $("#inErr", m), md = med(f.medId), qty = Number(f.qty);
    if (!(qty > 0)) { err.textContent = "Jumlah harus lebih dari 0."; return; }
    if (daysUntil(f.expiry) < 0) { err.textContent = "Tanggal kedaluwarsa sudah lewat."; return; }
    if (db.batches.some(b => b.medId === md.id && b.batchNo.toLowerCase() === f.batchNo.trim().toLowerCase())) { err.textContent = "Nomor batch ini sudah ada untuk obat tersebut."; return; }
    const at = new Date(f.at).toISOString(), b = { id: nid("batch"), medId: md.id, batchNo: f.batchNo.trim(), qtyIn: qty, qty, expiry: f.expiry, receivedAt: at };
    db.batches.push(b); db.log.push({ id: nid("log"), ts: at, type: "incoming", medName: md.name, qty, unit: md.unit, who: "Petugas UKS", detail: "Batch " + b.batchNo, ref: b.batchNo });
    save(); closeModal(); refreshAdmin(); toast("Obat masuk tercatat.");
  }) });
}
function manualOutModal() {
  openModal(`<span class="eyebrow">OBAT KELUAR</span><h2>Catat Keluar Manual</h2><p class="sub">Untuk pemakaian langsung di UKS atau obat rusak. Stok diambil dari batch yang paling cepat kedaluwarsa.</p>
    <form id="outForm"><div class="form-grid"><label class="fld full">Nama obat<select name="medId">${medOptions()}</select></label>
    <label class="fld">Jumlah<input type="number" name="qty" min="1" required></label><label class="fld">Alasan<select name="why"><option>Pemakaian di UKS</option><option>Obat rusak</option></select></label></div>
    <div class="form-error" id="outErr"></div><div class="modal-actions"><button type="button" class="small-ghost" data-close>Batal</button><button class="small-primary">Simpan</button></div></form>`,
  { onMount: m => $("#outForm", m).addEventListener("submit", e => {
    e.preventDefault(); const f = Object.fromEntries(new FormData(e.target)), md = med(f.medId), qty = Number(f.qty), i = medInfo(md);
    if (!(qty > 0)) return; if (qty > i.available) { $("#outErr", m).textContent = `Stok tersedia hanya ${i.available} ${md.unit} (tidak termasuk yang ditahan pesanan).`; return; }
    const done = deductFEFO(md, qty, { reason: "manual", note: f.why, who: "Petugas UKS" });
    if (!done) { $("#outErr", m).textContent = "Stok batch yang berlaku tidak mencukupi."; return; }
    addLog("manual", { medName: md.name, qty, unit: md.unit, who: "Petugas UKS", detail: `${f.why} · batch ${done.map(o => o.batchNo + "×" + o.qty).join(", ")}` });
    save(); closeModal(); refreshAdmin(); toast("Obat keluar tercatat.");
  }) });
}
function disposeExpiredModal() {
  const ex = db.batches.filter(b => b.qty > 0 && isExpired(b));
  if (!ex.length) { toast("Tidak ada batch kedaluwarsa yang masih tercatat."); return; }
  openModal(`<span class="eyebrow">OBAT KELUAR</span><h2>Buang Batch Kedaluwarsa</h2><p class="sub">Batch berikut sudah lewat tanggal kedaluwarsa. Stoknya akan dikurangi dan dicatat sebagai obat keluar (kedaluwarsa).</p>
    <div class="order-list">${ex.map(b => `<div class="order-item"><div><b>${esc(med(b.medId).name)} · ${esc(b.batchNo)}</b><small>${b.qty} ${esc(med(b.medId).unit)} · exp ${fmtDate(b.expiry)}</small></div></div>`).join("")}</div>
    <div class="modal-actions"><button class="small-ghost" data-close>Batal</button><button class="small-primary danger" id="doDispose">Buang Semua</button></div>`,
  { onMount: m => $("#doDispose", m).addEventListener("click", () => { ex.forEach(disposeBatch); save(); closeModal(); refreshAdmin(); toast("Batch kedaluwarsa dicatat keluar."); }) });
}

/* ----- Event delegasi panel petugas ----- */
$("#adminContent").addEventListener("click", e => {
  const el = e.target.closest("[data-act]"); if (!el) return; const a = el.dataset.act, id = el.dataset.id;
  switch (a) {
    case "sort": sortMode = el.dataset.mode; $$("[data-act=sort]").forEach(b => b.classList.toggle("on", b === el)); renderTableArea(); break;
    case "add-med": addMedModal(); break;
    case "add-in": addIncomingModal(); break;
    case "add-out": manualOutModal(); break;
    case "dispose-expired": disposeExpiredModal(); break;
    case "dispose-batch": { const b = db.batches.find(x => x.id === id); if (b && confirm(`Buang batch ${b.batchNo} (${b.qty} ${med(b.medId).unit}) karena kedaluwarsa?`)) { disposeBatch(b); save(); refreshAdmin(); toast("Batch dicatat sebagai obat keluar."); } break; }
    case "set-img": { const inp = document.createElement("input"); inp.type = "file"; inp.accept = "image/*";
      inp.onchange = async () => { try { const m = med(id); markImage(m, await readImage(inp.files[0])); save(); refreshAdmin(); toast(`Gambar ${m.name} diperbarui.`); } catch (er) { toast(er.message); } }; inp.click(); break; }
    case "scan-start": startScanner(); break;
    case "scan-stop": stopScanner(); break;
    case "manual-check": { const v = $("#manualCode").value.trim(); if (v) handleScanText(v); break; }
    case "open-trx": { const t = db.transactions.find(x => x.id === id); if (t) { showScanResult(t); $("#scanPanel").scrollIntoView({ behavior: "smooth", block: "center" }); } break; }
    case "handover": handover(id); break;
    case "cancel-trx": cancelTrx(id); break;
    case "csv": exportCSV(); break;
    case "backup": exportBackup(); break;
    case "pair-open": openPairModal(); break;
    case "print": window.print(); break;
    case "sug-add": { const g = groupSuggestions().find(x => x.key === el.dataset.key); if (g) addMedModal(g.name); break; }
    case "sug-del": { const g = groupSuggestions().find(x => x.key === el.dataset.key); if (g && confirm(`Hapus saran "${g.name}"?`)) { db.suggestions = db.suggestions.filter(s => s.name.trim().toLowerCase() !== g.key); save(); refreshAdmin(); } break; }
  }
});
$("#adminContent").addEventListener("change", e => {
  const el = e.target;
  if (el.id === "scanFile") { scanImageFile(el.files[0]); el.value = ""; }
  else if (el.id === "restoreFile") { restoreBackup(el.files[0]); el.value = ""; }
  else if (el.id === "dayFilter") { dayFilter = el.value || todayKey(); renderTableArea(); }
  else if (el.dataset.act === "sug-status") { db.suggestions.forEach(s => { if (s.name.trim().toLowerCase() === el.dataset.key) s.status = el.value; }); save(); updateBadges(); toast("Status saran diperbarui."); }
});
$("#adminContent").addEventListener("input", e => { if (e.target.id === "adminSearch") { adminQ = e.target.value; applyFilter(); } });
$("#adminContent").addEventListener("keydown", e => { if (e.target.id === "manualCode" && e.key === "Enter") { e.preventDefault(); const v = e.target.value.trim(); if (v) handleScanText(v); } });

function exportCSV() {
  const head = ["Nama Obat", "Golongan", "Satuan", "Stok Fisik", "Kedaluwarsa", "Ditahan", "Tersedia", "Batch Aktif", "Kedaluwarsa Terdekat", "Status"];
  const rows = reportData().map(({ m, i }) => [m.name, m.category, m.unit, i.physical, i.expQty, i.reserved, i.available, i.activeBatches, i.nearest ? fmtDate(i.nearest.expiry) : "-", statusText(i)]);
  const csv = "\ufeff" + [head, ...rows].map(r => r.map(c => `"${String(c).replace(/"/g, '""')}"`).join(",")).join("\r\n");
  const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" })); a.download = `laporan-persediaan-${todayKey()}.csv`; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

/* ----- Cadangan & pemulihan data (JSON) ----- */
function exportBackup() {
  const out = { app: "SIMOBAT", version: 3, exportedAt: new Date().toISOString() }; COLS.forEach(c => { out[c] = db[c]; });
  const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([JSON.stringify(out)], { type: "application/json" })); a.download = `simobat-cadangan-${todayKey()}.json`; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000); toast("Cadangan data diunduh. Simpan file ini di tempat aman.");
}
async function restoreBackup(file) {
  if (!file) return;
  try {
    const d = JSON.parse(await file.text());
    if (d.app !== "SIMOBAT" || !Array.isArray(d.medicines) || !Array.isArray(d.batches)) throw new Error("bukan cadangan SIMOBAT");
    if (!confirm(`Pulihkan data dari cadangan ${d.exportedAt ? fmtDate(d.exportedAt) : ""}? Data saat ini akan DIGANTI.`)) return;
    COLS.forEach(c => { db[c] = Array.isArray(d[c]) ? d[c] : []; });
    db.medicines.forEach(m => { if (m.image) { m.imgV = m.imgV || Date.now(); imgLoaded[m.id] = m.imgV; imgDirty.add(m.id); } });
    save(); refreshAdmin(); toast("Data berhasil dipulihkan.");
  } catch (e) { toast("File cadangan tidak valid: " + e.message); }
}

/* ----- Kamera HP sebagai pemindai (lewat database online) ----- */
let pair = null, pairTimer = 0, watchTimer = 0;
const pairURL = id => { const u = new URL("scan.html", location.href); u.search = "?s=" + id; u.hash = ""; return u.href; };
function startPair() {
  pair = { id: Math.random().toString(36).slice(2, 10), lastN: 0, hello: 0, seen: 0, lastT: 0, frameSeen: 0 };
  pairTimer = setInterval(pollPair, 1000); watchTimer = setInterval(pingWatch, 3000); pingWatch(); frameLoop(); updatePairUI();
}
function stopPair() {
  clearInterval(pairTimer); clearInterval(watchTimer);
  if (pair && CLOUD) { rest("DELETE", `simobat_scan/${pair.id}`).catch(() => {}); rest("DELETE", `simobat_scan/${pair.id}_f`).catch(() => {}); }
  pair = null; updatePairUI(); updateRemoteState();
}
const pingWatch = () => { if (pair) rest("PATCH", `simobat_scan/${pair.id}`, { watch: Date.now() }).catch(() => {}); };   // memberi tahu HP bahwa komputer sedang menonton
async function frameLoop() {                                   // terima cuplikan kamera HP (± 2 gambar/detik) dan tampilkan
  const mine = pair;
  while (pair && pair === mine) {
    try {
      const f = await rest("GET", `simobat_scan/${pair.id}_f`);
      if (f && f.t && f.t !== pair.lastT) { pair.lastT = f.t; pair.frameSeen = Date.now(); const im = $("#remoteFrame"); if (im) im.src = f.img; }
    } catch (e) { /* coba lagi */ }
    updateRemoteState(); await new Promise(r => setTimeout(r, 500));
  }
}
function updateRemoteState() { const sv = $("#scanView"); if (sv) sv.classList.toggle("remote", !!pair && Date.now() - pair.frameSeen < 6000); }
function pairConnected() { return !!pair && pair.seen && Date.now() - pair.seen < 15000; }
function updatePairUI() {
  const txt = !pair ? "" : pairConnected() ? "📱 HP terhubung — tampilan kamera HP tayang di kotak di atas" : "📱 Menunggu HP terhubung…";
  [$("#pairStatus"), $("#pairModalStatus")].forEach(el => { if (el) { el.textContent = txt; el.classList.toggle("on", pairConnected()); el.hidden = !txt; } });
  const b = $("[data-act=pair-open]"); if (b) b.classList.toggle("on", pairConnected());
}
async function pollPair() {
  if (!pair) return;
  try {
    const d = await rest("GET", `simobat_scan/${pair.id}`);
    if (d && d.hello && d.hello !== pair.hello) { pair.hello = d.hello; pair.seen = Date.now(); }
    updatePairUI();
    if (d && d.n && d.n !== pair.lastN && d.text) {
      pair.lastN = d.n;
      if (currentTab !== "dashboard") showAdmin("dashboard");
      handleScanText(d.text); toast("QR diterima dari kamera HP.");
    }
  } catch (e) { /* abaikan, coba lagi */ }
}
function openPairModal() {
  if (!CLOUD) {
    openModal(`<span class="eyebrow">KAMERA HP</span><h2>Perlu Mode Online</h2><p class="sub">Menyambungkan kamera HP ke komputer butuh database online. Isi <b>databaseURL</b> di <b>config.js</b> (langkah lengkap ada di README).</p>
      <p class="sub">Sementara itu, buka SIMOBAT langsung di HP petugas lalu masuk dengan kode akses — pemindai di dashboard juga berjalan di HP.</p><div class="modal-actions"><button class="small-primary" data-close>Mengerti</button></div>`);
    return;
  }
  if (!pair) startPair();
  const url = pairURL(pair.id), local = location.protocol === "file:" || /^(localhost|127\.0\.0\.1)$/.test(location.hostname), secure = location.protocol === "https:";
  const warn = local ? "Alamat ini hanya bisa dibuka di komputer ini. Buka SIMOBAT dari alamat online (GitHub Pages) agar HP bisa terhubung."
    : !secure ? "Kamera HP hanya jalan di alamat HTTPS (mis. GitHub Pages)." : "";
  openModal(`<div class="qr-card"><span class="eyebrow">KAMERA HP</span><h2>Sambungkan HP sebagai Pemindai</h2>
    <p class="sub" style="margin-bottom:0">Pindai QR ini dengan kamera HP (HP dan komputer perlu internet). Halaman pemindai akan terbuka, tekan <b>Mulai Kamera</b>, dan tampilan kamera HP otomatis tayang di dashboard komputer.</p>
    <div class="qr-box"><canvas id="pairCanvas"></canvas></div>
    <div class="pair-status" id="pairModalStatus"></div>${warn ? `<div class="form-error" style="text-align:center">${warn}</div>` : ""}
    <div class="manual-row"><input readonly id="pairLink" value="${esc(url)}"><button class="small-ghost" type="button" id="pairCopy">Salin</button></div>
    <div class="modal-actions" style="justify-content:center"><button class="small-ghost danger" type="button" id="pairStop">Putuskan HP</button><button class="small-primary" type="button" data-close>Selesai</button></div></div>`,
  { onMount: m => {
    QR.draw($("#pairCanvas", m), url, 230); updatePairUI();
    $("#pairCopy", m).addEventListener("click", () => { navigator.clipboard?.writeText(url).then(() => toast("Tautan disalin."), () => { $("#pairLink", m).select(); }); });
    $("#pairStop", m).addEventListener("click", () => { stopPair(); closeModal(); toast("Sambungan HP diputus."); });
  } });
}

/* ---------- Penyegaran tampilan & mulai ---------- */
function refreshViews() {
  const on = id => $("#" + id).classList.contains("active");
  if (on("catalogScreen")) renderCatalog();
  else if (on("detailScreen")) { const m = med(currentMed); if (m) { renderDetailImage(m); renderOrderCard(); } else { renderCatalog(); showScreen("catalogScreen"); } }
  else if (on("adminScreen") && adminAuthed) refreshAdmin();
}
window.addEventListener("storage", e => {          // mode lokal: sinkron antar tab di browser yang sama
  if (CLOUD || e.key !== LOCAL_KEY || !e.newValue) return;
  try { db = JSON.parse(e.newValue); } catch (er) { return; } refreshViews();
});
document.addEventListener("visibilitychange", () => { if (!document.hidden) pollRev(); });

function init() {
  setSync("ok");
  if (!CLOUD) { db = loadLocal(); save(); renderCatalog(); return; }
  const overlay = $("#connectOverlay"); overlay.hidden = false; renderCatalog();
  const attempt = async () => {
    try { await pull(); overlay.hidden = true; clearInterval(pollTimer); pollTimer = setInterval(pollRev, 3000); }
    catch (e) { $("#connectMsg").textContent = "Tidak dapat tersambung ke server data. Periksa internet atau databaseURL di config.js. Mencoba lagi…"; setTimeout(attempt, 3000); }
  };
  attempt();
}
init();
