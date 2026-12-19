/* ==========================================================
   SIMOBAT — Pembaca QR Code offline (tanpa internet / CDN)
   Mendukung QR buatan qr.js: versi 1–10, koreksi level M, mode byte.
   Pemakaian: QRDecode.decode(rgbaArray, lebar, tinggi) -> teks | null
   ========================================================== */
const QRDecode = (() => {
  const { EXP, LOG, mul, MASKS, blocksOf, baseMatrix } = QR._internals;
  const div = (a, b) => (a === 0 ? 0 : EXP[(LOG[a] - LOG[b] + 255) % 255]);
  const bl = x => { let n = 0; while (x) { n++; x >>>= 1; } return n; };
  const bchCalc = (data, g, shift) => { let d = data << shift; while (bl(d) - bl(g) >= 0) d ^= g << (bl(d) - bl(g)); return (data << shift) | d; };
  const pop = x => { let n = 0; while (x) { n += x & 1; x >>>= 1; } return n; };
  const FORMATS = Array.from({ length: 32 }, (_, d) => ({ d, w: bchCalc(d, 0x537, 10) ^ 0x5412 }));

  /* ---------- Reed-Solomon ---------- */
  function syndromes(r, nsym) {
    const S = new Array(nsym).fill(0); let bad = false;
    for (let j = 0; j < nsym; j++) { let s = 0; const x = EXP[j]; for (let i = 0; i < r.length; i++) s = mul(s, x) ^ r[i]; S[j] = s; if (s) bad = true; }
    return { S, bad };
  }
  function rsDecode(r, nsym) {
    const n = r.length, { S, bad } = syndromes(r, nsym);
    if (!bad) return r;
    let C = [1], B = [1], L = 0, m = 1, b = 1;
    for (let k = 0; k < nsym; k++) {
      let d = S[k]; for (let i = 1; i <= L; i++) d ^= mul(C[i] || 0, S[k - i]);
      if (d === 0) { m++; continue; }
      const coef = div(d, b), T = C.slice(), NC = new Array(Math.max(C.length, B.length + m)).fill(0);
      for (let i = 0; i < C.length; i++) NC[i] = C[i];
      for (let i = 0; i < B.length; i++) NC[i + m] ^= mul(coef, B[i]);
      if (2 * L <= k) { L = k + 1 - L; B = T; b = d; m = 1; } else m++;
      C = NC;
    }
    if (L * 2 > nsym) return null;
    const pos = [];
    for (let p = 0; p < n; p++) { let s = 0; for (let i = 0; i < C.length; i++) s ^= mul(C[i], EXP[((255 - p) * i) % 255]); if (s === 0) pos.push(p); }
    if (pos.length !== L) return null;
    const Om = new Array(nsym).fill(0);
    for (let i = 0; i < nsym; i++) for (let j = 0; j < C.length && i + j < nsym; j++) Om[i + j] ^= mul(S[i], C[j]);
    const out = r.slice();
    for (const p of pos) {
      let om = 0; for (let i = 0; i < nsym; i++) om ^= mul(Om[i], EXP[((255 - p) * i) % 255]);
      let dl = 0; for (let i = 1; i < C.length; i += 2) dl ^= mul(C[i], EXP[((255 - p) * (i - 1)) % 255]);
      if (dl === 0) return null;
      out[n - 1 - p] ^= mul(EXP[p % 255], div(om, dl));
    }
    return syndromes(out, nsym).bad ? null : out;
  }

  /* ---------- Citra: grayscale + binarisasi ---------- */
  function gray(rgba, w, h) { const g = new Uint8Array(w * h); for (let i = 0, j = 0; i < g.length; i++, j += 4) g[i] = (rgba[j] * 77 + rgba[j + 1] * 150 + rgba[j + 2] * 29) >> 8; return g; }
  function adaptive(g, w, h) {
    const r = Math.max(8, Math.round(Math.min(w, h) / 10)), W = w + 1, I = new Uint32Array(W * (h + 1));
    for (let y = 0; y < h; y++) { let row = 0; for (let x = 0; x < w; x++) { row += g[y * w + x]; I[(y + 1) * W + x + 1] = I[y * W + x + 1] + row; } }
    const bin = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) {
      const y0 = Math.max(0, y - r), y1 = Math.min(h, y + r + 1);
      for (let x = 0; x < w; x++) {
        const x0 = Math.max(0, x - r), x1 = Math.min(w, x + r + 1);
        const sum = I[y1 * W + x1] - I[y0 * W + x1] - I[y1 * W + x0] + I[y0 * W + x0], mean = sum / ((x1 - x0) * (y1 - y0));
        bin[y * w + x] = g[y * w + x] < mean - 7 ? 1 : 0;
      }
    }
    return bin;
  }
  function otsu(g, w, h) {
    const hist = new Array(256).fill(0); for (let i = 0; i < g.length; i++) hist[g[i]]++;
    let sum = 0; for (let i = 0; i < 256; i++) sum += i * hist[i];
    let wB = 0, sB = 0, best = 0, thr = 128; const total = g.length;
    for (let t = 0; t < 256; t++) { wB += hist[t]; if (!wB) continue; const wF = total - wB; if (!wF) break; sB += t * hist[t]; const mB = sB / wB, mF = (sum - sB) / wF, v = wB * wF * (mB - mF) * (mB - mF); if (v > best) { best = v; thr = t; } }
    const bin = new Uint8Array(w * h); for (let i = 0; i < g.length; i++) bin[i] = g[i] <= thr ? 1 : 0; return bin;
  }

  /* ---------- Deteksi pola pojok (finder 1:1:3:1:1) ---------- */
  const okRatio = (c, total) => { const m = total / 7, t = m * 0.8; return Math.abs(c[0] - m) < t && Math.abs(c[1] - m) < t && Math.abs(c[2] - 3 * m) < 3 * t && Math.abs(c[3] - m) < t && Math.abs(c[4] - m) < t; };
  function line(bin, w, h, x, y, dx, dy) {
    const get = (px, py) => (px < 0 || py < 0 || px >= w || py >= h ? -1 : bin[py * w + px]);
    const cnt = [0, 0, 0, 0, 0]; let px = x, py = y, up = 0, down = 0;
    while (get(px, py) === 1) { up++; px -= dx; py -= dy; }
    if (get(px, py) !== 0) return null;
    while (get(px, py) === 0) { cnt[1]++; px -= dx; py -= dy; }
    if (get(px, py) !== 1) return null;
    while (get(px, py) === 1) { cnt[0]++; px -= dx; py -= dy; }
    px = x + dx; py = y + dy;
    while (get(px, py) === 1) { down++; px += dx; py += dy; }
    if (get(px, py) !== 0) return null;
    while (get(px, py) === 0) { cnt[3]++; px += dx; py += dy; }
    if (get(px, py) !== 1) return null;
    while (get(px, py) === 1) { cnt[4]++; px += dx; py += dy; }
    cnt[2] = up + down; const total = cnt[0] + cnt[1] + cnt[2] + cnt[3] + cnt[4];
    if (!okRatio(cnt, total)) return null;
    const a = dx ? x : y; return { center: a + (down - up) / 2 + 1, total };
  }
  function findFinders(bin, w, h) {
    const cands = [];
    for (let y = 0; y < h; y++) {
      const base = y * w, runs = []; let c = bin[base], s = 0;
      for (let x = 1; x <= w; x++) { const v = x < w ? bin[base + x] : -1; if (v !== c) { runs.push(c, x - s, s); c = v; s = x; } }
      for (let i = 0; i + 14 < runs.length; i += 3) {
        if (runs[i] !== 1) continue;
        const cnt = [runs[i + 1], runs[i + 4], runs[i + 7], runs[i + 10], runs[i + 13]], total = cnt[0] + cnt[1] + cnt[2] + cnt[3] + cnt[4];
        if (total < 7 || !okRatio(cnt, total)) continue;
        const cx0 = runs[i + 8] + cnt[2] / 2, X = Math.floor(cx0);
        const v = line(bin, w, h, X, y, 0, 1); if (!v || Math.abs(v.total - total) > total * 0.4) continue;
        const hh = line(bin, w, h, X, Math.floor(v.center), 1, 0); if (!hh || Math.abs(hh.total - v.total) > v.total * 0.4) continue;
        const m = (hh.total + v.total) / 14, cx = hh.center, cy = v.center;
        const ex = cands.find(q => Math.hypot(q.x - cx, q.y - cy) < Math.max(m, q.m) * 2);
        if (ex) { ex.x = (ex.x * ex.n + cx) / (ex.n + 1); ex.y = (ex.y * ex.n + cy) / (ex.n + 1); ex.m = (ex.m * ex.n + m) / (ex.n + 1); ex.n++; }
        else cands.push({ x: cx, y: cy, m, n: 1 });
      }
    }
    return cands.filter(c => c.n >= 2).sort((a, b) => b.n - a.n).slice(0, 9);
  }
  function triples(c) {
    const out = [];
    for (let i = 0; i < c.length; i++) for (let j = i + 1; j < c.length; j++) for (let k = j + 1; k < c.length; k++) {
      const P = [c[i], c[j], c[k]], ms = P.map(p => p.m); if (Math.max(...ms) / Math.min(...ms) > 1.7) continue;
      const d = [[0, 1], [0, 2], [1, 2]].map(([a, b]) => ({ a, b, d: Math.hypot(P[a].x - P[b].x, P[a].y - P[b].y) })).sort((x, y) => x.d - y.d);
      const l1 = d[0].d, l2 = d[1].d, hyp = d[2].d; if (l2 / l1 > 1.6) continue;
      const r = hyp / ((l1 + l2) / 2); if (r < 1.15 || r > 1.7) continue;
      const tl = 3 - d[2].a - d[2].b; let A = P[d[2].a], B = P[d[2].b]; const T = P[tl];
      if ((A.x - T.x) * (B.y - T.y) - (A.y - T.y) * (B.x - T.x) < 0) [A, B] = [B, A];
      out.push({ score: Math.abs(l1 - l2) / l2 + Math.abs(r - 1.414), TL: T, TR: A, BL: B });
    }
    return out.sort((a, b) => a.score - b.score).slice(0, 4);
  }

  /* ---------- Geometri ---------- */
  function homography(src, dst) {
    const A = [], bv = [];
    for (let i = 0; i < 4; i++) { const [x, y] = src[i], [u, v] = dst[i]; A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]); bv.push(u); A.push([0, 0, 0, x, y, 1, -v * x, -v * y]); bv.push(v); }
    for (let c = 0; c < 8; c++) {
      let p = c; for (let r = c + 1; r < 8; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
      if (Math.abs(A[p][c]) < 1e-12) return null;
      [A[c], A[p]] = [A[p], A[c]]; [bv[c], bv[p]] = [bv[p], bv[c]];
      for (let r = 0; r < 8; r++) { if (r === c) continue; const f = A[r][c] / A[c][c]; for (let k = c; k < 8; k++) A[r][k] -= f * A[c][k]; bv[r] -= f * bv[c]; }
    }
    return bv.map((v, i) => v / A[i][i]);
  }
  function findAlign(bin, w, h, pred, ux, uy, vx, vy) {
    const get = (x, y) => { const px = Math.floor(x), py = Math.floor(y); return px < 0 || py < 0 || px >= w || py >= h ? 0 : bin[py * w + px]; };
    const score = (cx, cy) => { let s = 0; for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) { const e = Math.max(Math.abs(i), Math.abs(j)) === 2 || (i === 0 && j === 0) ? 1 : 0; if (get(cx + i * ux + j * vx, cy + i * uy + j * vy) === e) s++; } return s; };
    let best = -1, bp = null;
    const scan = (c0x, c0y, range, step) => {            // ambil titik TENGAH dari semua posisi dengan skor terbaik
      let sx = 0, sy = 0, cnt = 0, top = -1;
      for (let dy = -range; dy <= range + 1e-9; dy += step) for (let dx = -range; dx <= range + 1e-9; dx += step) {
        const cx = c0x + dx * ux + dy * vx, cy = c0y + dx * uy + dy * vy, sc = score(cx, cy);
        if (sc > top) { top = sc; sx = cx; sy = cy; cnt = 1; } else if (sc === top) { sx += cx; sy += cy; cnt++; }
      }
      if (top > best || best < 0) { best = top; bp = { x: sx / cnt, y: sy / cnt }; }
    };
    scan(pred.x, pred.y, 3, 0.25); if (bp) { best = -1; scan(bp.x, bp.y, 0.75, 0.125); }
    return best >= 19 ? bp : null;
  }

  /* ---------- Baca matriks -> teks ---------- */
  function readFormat(M, n) {
    let b1 = 0, b2 = 0;
    for (let i = 0; i < 15; i++) {
      const a = i < 6 ? [i, 8] : i < 8 ? [i + 1, 8] : [n - 15 + i, 8];
      const b = i < 8 ? [8, n - i - 1] : i < 9 ? [8, 15 - i - 1 + 1] : [8, 15 - i - 1];
      b1 |= M[a[0]][a[1]] << i; b2 |= M[b[0]][b[1]] << i;
    }
    let best = null, bd = 99;
    for (const f of FORMATS) { const d = Math.min(pop(b1 ^ f.w), pop(b2 ^ f.w)); if (d < bd) { bd = d; best = f; } }
    return bd <= 3 ? { ec: (best.d >> 3) & 3, mask: best.d & 7 } : null;
  }
  function extract(M, v) {
    const n = 17 + 4 * v, fmt = readFormat(M, n); if (!fmt || fmt.ec !== 0) return null;
    const base = baseMatrix(v), bytes = []; let cur = 0, nb = 0, inc = -1, row = n - 1;
    for (let col = n - 1; col > 0; col -= 2) {
      if (col === 6) col--;
      for (;;) {
        for (let c = 0; c < 2; c++) if (base[row][col - c] === null) {
          const bit = M[row][col - c] ^ (MASKS[fmt.mask](row, col - c) ? 1 : 0);
          cur = (cur << 1) | bit; if (++nb === 8) { bytes.push(cur); cur = 0; nb = 0; }
        }
        row += inc; if (row < 0 || n <= row) { row -= inc; inc = -inc; break; }
      }
    }
    const blocks = blocksOf(v), dcs = blocks.map(b => new Array(b.data)), ecs = blocks.map(b => new Array(b.total - b.data));
    const maxD = Math.max(...blocks.map(b => b.data)), maxE = Math.max(...blocks.map(b => b.total - b.data)); let k = 0;
    for (let i = 0; i < maxD; i++) blocks.forEach((b, bi) => { if (i < b.data) dcs[bi][i] = bytes[k++]; });
    for (let i = 0; i < maxE; i++) blocks.forEach((b, bi) => { if (i < ecs[bi].length) ecs[bi][i] = bytes[k++]; });
    let data = [];
    for (let bi = 0; bi < blocks.length; bi++) { const r = rsDecode(dcs[bi].concat(ecs[bi]), ecs[bi].length); if (!r) return null; data = data.concat(r.slice(0, blocks[bi].data)); }
    const bits = []; data.forEach(b => { for (let i = 7; i >= 0; i--) bits.push((b >> i) & 1); });
    let p = 0; const read = len => { let x = 0; for (let i = 0; i < len; i++) x = (x << 1) | (bits[p++] || 0); return x; };
    if (read(4) !== 4) return null;
    const len = read(v < 10 ? 8 : 16), out = []; for (let i = 0; i < len; i++) out.push(read(8));
    try { return new TextDecoder("utf-8", { fatal: true }).decode(Uint8Array.from(out)); } catch (e) { return null; }
  }
  function tryVersion(bin, w, h, T, v) {
    const D = 17 + 4 * v, k = D - 7;
    const ux = (T.TR.x - T.TL.x) / k, uy = (T.TR.y - T.TL.y) / k, vx = (T.BL.x - T.TL.x) / k, vy = (T.BL.y - T.TL.y) / k;
    let al = { x: T.TL.x + (D - 10) * ux + (D - 10) * vx, y: T.TL.y + (D - 10) * uy + (D - 10) * vy };
    if (v >= 2) { const f = findAlign(bin, w, h, al, ux, uy, vx, vy); if (f) al = f; }
    const H = homography([[3.5, 3.5], [D - 3.5, 3.5], [3.5, D - 3.5], [D - 6.5, D - 6.5]], [[T.TL.x, T.TL.y], [T.TR.x, T.TR.y], [T.BL.x, T.BL.y], [al.x, al.y]]);
    if (!H) return null;
    const pt = (mx, my) => { const den = H[6] * mx + H[7] * my + 1, x = (H[0] * mx + H[1] * my + H[2]) / den, y = (H[3] * mx + H[4] * my + H[5]) / den, px = Math.floor(x), py = Math.floor(y); return px < 0 || py < 0 || px >= w || py >= h ? 0 : bin[py * w + px]; };
    const M = Array.from({ length: D }, (_, r) => Array.from({ length: D }, (_, c) => {
      const x = c + 0.5, y = r + 0.5, s = pt(x, y) * 2 + pt(x - 0.28, y) + pt(x + 0.28, y) + pt(x, y - 0.28) + pt(x, y + 0.28); return s >= 4 ? 1 : 0;
    }));
    return extract(M, v);
  }
  /* Ukur ukuran 1 modul searah sumbu QR (tahan terhadap rotasi): dari pusat finder ke tepi luar = 3,5 modul */
  function axisModule(bin, w, h, P, dx, dy) {
    const get = (x, y) => { const px = Math.floor(x), py = Math.floor(y); return px < 0 || py < 0 || px >= w || py >= h ? -1 : bin[py * w + px]; };
    const lim = P.m * 12; let prev = get(P.x, P.y), cross = 0;
    if (prev !== 1) return null;
    for (let t = 0.25; t < lim; t += 0.25) {
      const v = get(P.x + dx * t, P.y + dy * t); if (v < 0) return null;
      if (v !== prev) { cross++; prev = v; if (cross === 3) return t / 3.5; }
    }
    return null;
  }
  function modSize(bin, w, h, A, B, other) {   // ukuran modul di A sepanjang arah A->B (dan sebaliknya)
    const L = Math.hypot(B.x - A.x, B.y - A.y), ex = (B.x - A.x) / L, ey = (B.y - A.y) / L, r = [];
    [axisModule(bin, w, h, A, ex, ey), axisModule(bin, w, h, A, -ex, -ey)].forEach(v => { if (v) r.push(v); });
    return r.length ? r.reduce((a, b) => a + b) / r.length : null;
  }
  function decodeBin(bin, w, h) {
    const cands = findFinders(bin, w, h); if (cands.length < 3) return null;
    for (const T of triples(cands)) {
      const dU = Math.hypot(T.TR.x - T.TL.x, T.TR.y - T.TL.y), dV = Math.hypot(T.BL.x - T.TL.x, T.BL.y - T.TL.y);
      const mU = [modSize(bin, w, h, T.TL, T.TR), modSize(bin, w, h, T.TR, T.TL)].filter(Boolean), mV = [modSize(bin, w, h, T.TL, T.BL), modSize(bin, w, h, T.BL, T.TL)].filter(Boolean);
      const avg = a => a.reduce((x, y) => x + y, 0) / a.length;
      const est = [];
      if (mU.length) est.push(dU / avg(mU) + 7);
      if (mV.length) est.push(dV / avg(mV) + 7);
      if (!est.length) { const m = (T.TL.m + T.TR.m + T.BL.m) / 3; est.push((dU + dV) / 2 / m + 7); }
      const v0 = Math.round((avg(est) - 17) / 4), tried = new Set();
      for (const v of [v0, v0 - 1, v0 + 1]) { if (v < 1 || v > 10 || tried.has(v)) continue; tried.add(v); const r = tryVersion(bin, w, h, T, v); if (r !== null) return r; }
    }
    return null;
  }
  function decode(rgba, w, h) {
    const g = gray(rgba, w, h);
    return decodeBin(adaptive(g, w, h), w, h) ?? decodeBin(otsu(g, w, h), w, h);
  }
  return { decode };
})();
if (typeof module !== "undefined") module.exports = QRDecode;
