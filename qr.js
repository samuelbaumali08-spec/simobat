/* ==========================================================
   SIMOBAT — QR Code generator (offline, tanpa library luar)
   Mode byte (UTF-8), koreksi kesalahan level M, versi 1–10.
   Pemakaian:
     QR.matrix("teks")            -> array 2D boolean
     QR.draw(canvas, "teks", 280) -> menggambar ke <canvas>
   ========================================================== */
const QR = (() => {
  // Tabel blok RS level M: [jumlah blok, total codeword, data codeword, ...]
  const RS_M = [null,
    [1,26,16],[1,44,28],[1,70,44],[2,50,32],[2,67,43],
    [4,43,27],[4,49,31],[2,60,38,2,61,39],[3,58,36,2,59,37],[4,69,43,1,70,44]];
  const ALIGN = [null,[],[6,18],[6,22],[6,26],[6,30],[6,34],[6,22,38],[6,24,42],[6,26,46],[6,28,50]];

  const EXP = new Array(256), LOG = new Array(256);
  for (let i = 0, v = 1; i < 255; i++) { EXP[i] = v; LOG[v] = i; v <<= 1; if (v & 256) v ^= 0x11d; }
  const mul = (a, b) => (a && b ? EXP[(LOG[a] + LOG[b]) % 255] : 0);

  function rsEncode(data, n) {
    let g = [1];
    for (let i = 0; i < n; i++) {
      const q = new Array(g.length + 1).fill(0);
      for (let j = 0; j < g.length; j++) { q[j] ^= g[j]; q[j + 1] ^= mul(g[j], EXP[i]); }
      g = q;
    }
    const res = data.concat(new Array(n).fill(0));
    for (let i = 0; i < data.length; i++) {
      const c = res[i];
      if (c) for (let j = 0; j < g.length; j++) res[i + j] ^= mul(g[j], c);
    }
    return res.slice(data.length);
  }

  const bl = x => { let n = 0; while (x) { n++; x >>>= 1; } return n; };
  function bch(data, g, shift) {
    let d = data << shift;
    while (bl(d) - bl(g) >= 0) d ^= g << (bl(d) - bl(g));
    return (data << shift) | d;
  }

  function blocksOf(v) {
    const t = RS_M[v], out = [];
    for (let i = 0; i < t.length; i += 3) for (let j = 0; j < t[i]; j++) out.push({ total: t[i + 1], data: t[i + 2] });
    return out;
  }

  function buildCodewords(bytes) {
    let v = 1;
    for (; v <= 10; v++) {
      const cap = blocksOf(v).reduce((a, b) => a + b.data, 0);
      if (cap * 8 >= 4 + (v < 10 ? 8 : 16) + bytes.length * 8) break;
    }
    if (v > 10) throw new Error("Data QR terlalu panjang");
    const blocks = blocksOf(v), cap = blocks.reduce((a, b) => a + b.data, 0);
    const bits = [];
    const put = (val, len) => { for (let i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1); };
    put(4, 4); put(bytes.length, v < 10 ? 8 : 16);
    bytes.forEach(b => put(b, 8));
    for (let i = 0; i < 4 && bits.length < cap * 8; i++) bits.push(0);
    while (bits.length % 8) bits.push(0);
    const cw = [];
    for (let i = 0; i < bits.length; i += 8) { let b = 0; for (let j = 0; j < 8; j++) b = (b << 1) | bits[i + j]; cw.push(b); }
    for (let p = 0; cw.length < cap; p ^= 1) cw.push(p ? 0x11 : 0xec);
    // pisah menjadi blok + hitung EC
    let off = 0;
    const dcs = [], ecs = [];
    blocks.forEach(b => { const d = cw.slice(off, off + b.data); off += b.data; dcs.push(d); ecs.push(rsEncode(d, b.total - b.data)); });
    const out = [];
    const maxD = Math.max(...dcs.map(d => d.length)), maxE = Math.max(...ecs.map(e => e.length));
    for (let i = 0; i < maxD; i++) dcs.forEach(d => { if (i < d.length) out.push(d[i]); });
    for (let i = 0; i < maxE; i++) ecs.forEach(e => { if (i < e.length) out.push(e[i]); });
    return { v, out };
  }

  const MASKS = [
    (i, j) => (i + j) % 2 === 0, (i) => i % 2 === 0, (i, j) => j % 3 === 0, (i, j) => (i + j) % 3 === 0,
    (i, j) => (Math.floor(i / 2) + Math.floor(j / 3)) % 2 === 0,
    (i, j) => ((i * j) % 2) + ((i * j) % 3) === 0,
    (i, j) => (((i * j) % 2) + ((i * j) % 3)) % 2 === 0,
    (i, j) => (((i * j) % 3) + ((i + j) % 2)) % 2 === 0,
  ];

  function baseMatrix(v) {
    const n = 17 + 4 * v;
    const m = Array.from({ length: n }, () => new Array(n).fill(null));
    const finder = (r0, c0) => {
      for (let r = -1; r <= 7; r++) for (let c = -1; c <= 7; c++) {
        if (r0 + r < 0 || r0 + r >= n || c0 + c < 0 || c0 + c >= n) continue;
        m[r0 + r][c0 + c] = (r >= 0 && r <= 6 && (c === 0 || c === 6)) || (c >= 0 && c <= 6 && (r === 0 || r === 6)) || (r >= 2 && r <= 4 && c >= 2 && c <= 4);
      }
    };
    finder(0, 0); finder(n - 7, 0); finder(0, n - 7);
    const pos = ALIGN[v];
    pos.forEach(r => pos.forEach(c => {
      if (m[r][c] !== null) return;
      for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++)
        m[r + a][c + b] = a === -2 || a === 2 || b === -2 || b === 2 || (a === 0 && b === 0);
    }));
    for (let i = 8; i < n - 8; i++) { if (m[i][6] === null) m[i][6] = i % 2 === 0; if (m[6][i] === null) m[6][i] = i % 2 === 0; }
    // area format (dicadangkan)
    for (let i = 0; i < 15; i++) {
      const a = i < 6 ? [i, 8] : i < 8 ? [i + 1, 8] : [n - 15 + i, 8];
      const b = i < 8 ? [8, n - i - 1] : i < 9 ? [8, 15 - i - 1 + 1] : [8, 15 - i - 1];
      m[a[0]][a[1]] = false; m[b[0]][b[1]] = false;
    }
    m[n - 8][8] = true;
    if (v >= 7) {
      const bits = bch(v, 0x1f25, 12);
      for (let i = 0; i < 18; i++) {
        const d = ((bits >> i) & 1) === 1;
        m[Math.floor(i / 3)][(i % 3) + n - 11] = d;
        m[(i % 3) + n - 11][Math.floor(i / 3)] = d;
      }
    }
    return m;
  }

  function place(base, data, mask) {
    const n = base.length, m = base.map(r => r.slice());
    let inc = -1, row = n - 1, bit = 7, idx = 0;
    for (let col = n - 1; col > 0; col -= 2) {
      if (col === 6) col--;
      for (;;) {
        for (let c = 0; c < 2; c++) {
          if (m[row][col - c] === null) {
            let dark = idx < data.length ? ((data[idx] >>> bit) & 1) === 1 : false;
            if (MASKS[mask](row, col - c)) dark = !dark;
            m[row][col - c] = dark;
            if (--bit === -1) { idx++; bit = 7; }
          }
        }
        row += inc;
        if (row < 0 || n <= row) { row -= inc; inc = -inc; break; }
      }
    }
    // informasi format (level M = 0)
    const bits = bch((0 << 3) | mask, 0x537, 10) ^ 0x5412;
    for (let i = 0; i < 15; i++) {
      const d = ((bits >> i) & 1) === 1;
      if (i < 6) m[i][8] = d; else if (i < 8) m[i + 1][8] = d; else m[n - 15 + i][8] = d;
      if (i < 8) m[8][n - i - 1] = d; else if (i < 9) m[8][15 - i - 1 + 1] = d; else m[8][15 - i - 1] = d;
    }
    m[n - 8][8] = true;
    return m;
  }

  function penalty(m) {
    const n = m.length; let p = 0;
    for (let pass = 0; pass < 2; pass++) {
      for (let a = 0; a < n; a++) {
        let run = 1, s = "";
        for (let b = 0; b < n; b++) {
          const cur = pass ? m[b][a] : m[a][b];
          s += cur ? "1" : "0";
          if (b > 0) {
            const prev = pass ? m[b - 1][a] : m[a][b - 1];
            if (cur === prev) { run++; if (run === 5) p += 3; else if (run > 5) p++; } else run = 1;
          }
        }
        for (let i = 0; i + 11 <= n; i++) {
          const w = s.substr(i, 11);
          if (w === "10111010000" || w === "00001011101") p += 40;
        }
      }
    }
    let dark = 0;
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
      if (m[r][c]) dark++;
      if (r < n - 1 && c < n - 1 && m[r][c] === m[r + 1][c] && m[r][c] === m[r][c + 1] && m[r][c] === m[r + 1][c + 1]) p += 3;
    }
    p += Math.floor(Math.abs((dark * 100) / (n * n) - 50) / 5) * 10;
    return p;
  }

  function matrix(text) {
    const bytes = Array.from(new TextEncoder().encode(String(text)));
    const { v, out } = buildCodewords(bytes);
    const base = baseMatrix(v);
    let best = null, bestP = Infinity;
    for (let mask = 0; mask < 8; mask++) {
      const m = place(base, out, mask), p = penalty(m);
      if (p < bestP) { bestP = p; best = m; }
    }
    return best;
  }

  function draw(canvas, text, size = 280) {
    const m = matrix(text), n = m.length, quiet = 4, total = n + quiet * 2;
    const scale = Math.max(1, Math.floor(size / total)), px = total * scale;
    canvas.width = canvas.height = px;
    const g = canvas.getContext("2d");
    g.fillStyle = "#fff"; g.fillRect(0, 0, px, px);
    g.fillStyle = "#0a2a5c";
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++)
      if (m[r][c]) g.fillRect((c + quiet) * scale, (r + quiet) * scale, scale, scale);
    canvas.style.width = canvas.style.height = Math.min(size, px) + "px";
  }

  return { matrix, draw, _internals: { EXP, LOG, mul, MASKS, blocksOf, baseMatrix } };
})();
if (typeof module !== "undefined") module.exports = QR;
