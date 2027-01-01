#!/usr/bin/env node
// Measure how close the Elementor page is to the design, at desktop, tablet and phone width.
//   node compare.mjs build/ <page url or snapshot.html> [--min 85]
// Writes build/compare.json and build/compare-{desktop,tablet,mobile}.png (design left, Elementor right).
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { launch } from "./chrome.mjs";
const args = process.argv.slice(2), [dir, url] = args, MIN = +(args[args.indexOf("--min") + 1] || 85) || 85;
if (!dir || !url) { console.error("Usage: node compare.mjs <build dir> <page url|snapshot.html> [--min 85]"); process.exit(2); }
const src = JSON.parse(readFileSync(join(dir, "source.json"), "utf8")), NAMES = { d: "desktop", t: "tablet", m: "mobile" };
// Every visible line of text with its position, plus problems a visitor would notice.
const probe = sel => { const root = document.querySelector(sel) || document.body, out = [], w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT); let n;
  while ((n = w.nextNode())) { const p = n.parentElement; if (!n.data.trim() || p.closest("script,style,noscript,template")) continue; const s = getComputedStyle(p); if (s.visibility === "hidden") continue; const g = document.createRange(); g.selectNodeContents(n); const b = g.getBoundingClientRect(); if (b.width < 1 || b.height < 1) continue; out.push({ t: n.data.replace(/\s+/g, " ").trim(), x: b.left + scrollX, y: b.top + scrollY, w: b.width, h: b.height, fs: parseFloat(s.fontSize), fw: s.fontWeight, c: s.color, ff: s.fontFamily.split(",")[0].replace(/["']/g, "").trim() }); }
  const vw = document.documentElement.clientWidth; return { text: out, height: document.documentElement.scrollHeight, overflow: document.documentElement.scrollWidth - vw, broken: [...document.images].filter(i => i.complete && !i.naturalWidth).map(i => i.src) }; };
const diff = async (a, b) => { // 16px tiles: share of tiles whose average colour matches
  const load = d => new Promise((r, j) => { const i = new Image(); i.onload = () => r(i); i.onerror = j; i.src = "data:image/png;base64," + d; }); const [p, q] = await Promise.all([load(a), load(b)]);
  const W = Math.ceil(p.width / 16), H = Math.ceil(Math.max(p.height, q.height) / 16), px = i => { const c = new OffscreenCanvas(W, H), x = c.getContext("2d", { willReadFrequently: true }); x.fillStyle = "#f0f"; x.fillRect(0, 0, W, H); x.imageSmoothingQuality = "high"; x.drawImage(i, 0, 0, i.width / 16, i.height / 16); return x.getImageData(0, 0, W, H).data; };
  const A = px(p), B = px(q); let ok = 0; for (let i = 0; i < A.length; i += 4) if (Math.abs(A[i] - B[i]) + Math.abs(A[i + 1] - B[i + 1]) + Math.abs(A[i + 2] - B[i + 2]) < 60) ok++;
  const s = Math.min(1, 900 / p.width), c = new OffscreenCanvas(Math.round(p.width * s * 2 + 24), Math.round(Math.max(p.height, q.height) * s)), x = c.getContext("2d"); x.fillStyle = "#d33"; x.fillRect(0, 0, c.width, c.height); x.drawImage(p, 0, 0, p.width * s, p.height * s); x.drawImage(q, p.width * s + 24, 0, q.width * s, q.height * s);
  const u = new Uint8Array(await (await c.convertToBlob({ type: "image/png" })).arrayBuffer()); let t = ""; for (let i = 0; i < u.length; i += 8192) t += String.fromCharCode(...u.subarray(i, i + 8192)); return { visual: ok / (A.length / 4), png: btoa(t) }; };
const browser = await launch(), result = {}; let bad = false;
try {
  const [A, B, C] = await Promise.all([browser.newPage(), browser.newPage(), browser.newPage()]);
  await Promise.all([[A, src.input], [B, url]].map(async ([p, u]) => { await p.viewport(...src.widths.d); await p.goto(u); }));
  for (const [k, [w, h]] of Object.entries(src.widths)) {
    await Promise.all([A, B].map(async p => { await p.viewport(w, h); await p.settle(); })); const a = await A.evaluate(probe, src.select), b = await B.evaluate(probe, "body");
    const pool = b.text.map(x => ({ ...x })), missing = [], moved = [], style = []; let placed = 0;
    for (const t of a.text) { let i = -1, best = 1e9; pool.forEach((x, j) => { if (x.t === t.t) { const d = Math.abs(x.x - t.x) + Math.abs(x.y - t.y); if (d < best) { best = d; i = j; } } }); if (i < 0) { const host = b.text.filter(x => x.t.includes(t.t)).sort((p, q) => Math.abs(p.y - t.y) - Math.abs(q.y - t.y))[0]; // same words, joined into a longer text
        if (host) { if (t.y > host.y - 24 && t.y < host.y + host.h + 24 && t.x > host.x - 8 && t.x < host.x + host.w + 8) placed++; else moved.push({ text: t.t.slice(0, 60), dx: 0, dy: Math.round(host.y - t.y), dw: 0 }); continue; } missing.push(t.t.slice(0, 80)); continue; } const x = pool.splice(i, 1)[0];
      if (Math.abs(x.x - t.x) <= 8 && Math.abs(x.y - t.y) <= 24 && Math.abs(x.w - t.w) <= 12) placed++; else moved.push({ text: t.t.slice(0, 60), dx: Math.round(x.x - t.x), dy: Math.round(x.y - t.y), dw: Math.round(x.w - t.w) });
      const s = []; if (Math.abs(x.fs - t.fs) > .6) s.push(`size ${t.fs} -> ${x.fs}`); if (x.fw !== t.fw) s.push(`weight ${t.fw} -> ${x.fw}`); if (x.c !== t.c) s.push(`colour ${t.c} -> ${x.c}`); if (x.ff !== t.ff) s.push(`font ${t.ff} -> ${x.ff}`); if (s.length) style.push({ text: t.t.slice(0, 60), changed: s }); }
    const v = await C.evaluate(diff, (await A.screenshot()).toString("base64"), (await B.screenshot()).toString("base64")); writeFileSync(join(dir, `compare-${NAMES[k]}.png`), Buffer.from(v.png, "base64"));
    const n = a.text.length || 1, pct = x => Math.round(x * 1000) / 10, r = result[NAMES[k]] = { textKept: pct(1 - missing.length / n), textInPlace: pct(placed / n), styleMatch: pct(1 - style.length / n), visualMatch: pct(v.visual), heightDesign: a.height, heightElementor: b.height, sidewaysScroll: b.overflow > 1 ? b.overflow : 0, designSidewaysScroll: a.overflow > 1 ? a.overflow : 0, brokenImages: b.broken, missing, moved: moved.slice(0, 40), style: style.slice(0, 40) };
    const fail = r.textKept < 100 || r.visualMatch < MIN || r.sidewaysScroll > r.designSidewaysScroll || r.brokenImages.length; bad ||= fail;
    console.log(`${fail ? "CHECK" : "OK   "} ${NAMES[k].padEnd(8)} text kept ${r.textKept}%  in place ${r.textInPlace}%  styles ${r.styleMatch}%  visual ${r.visualMatch}%  height ${a.height} -> ${b.height}${r.sidewaysScroll ? `  SIDEWAYS SCROLL ${r.sidewaysScroll}px` : ""}${r.brokenImages.length ? `  ${r.brokenImages.length} broken image(s)` : ""}`);
  }
} finally { await browser.close(); }
writeFileSync(join(dir, "compare.json"), JSON.stringify(result, null, 2)); console.log(`Details: ${join(dir, "compare.json")} and compare-*.png`); process.exit(bad ? 1 : 0);
