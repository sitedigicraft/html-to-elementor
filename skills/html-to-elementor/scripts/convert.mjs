#!/usr/bin/env node
// HTML design -> native Elementor page data.
//   node convert.mjs design.html --out build/ [--select main] [--form-shortcode '[contact-form-7 id="12"]']
// Writes build/template.json (importable), build/report.json and build/source.json.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { createHash } from "node:crypto";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { launch, toUrl } from "./chrome.mjs";

const args = process.argv.slice(2), opt = (n, d) => { const i = args.indexOf("--" + n); return i < 0 ? d : args[i + 1]; };
const input = args[0]; if (!input || input.startsWith("--")) { console.error("Usage: node convert.mjs <design.html|url> --out <dir> [--select css] [--form-shortcode sc]"); process.exit(2); }
const OUT = opt("out", "build"), SELECT = opt("select", "body"), FORM = opt("form-shortcode", "");
const WIDTHS = { d: [1440, 900], t: [820, 1100], m: [390, 844] };   // Elementor's default breakpoints: tablet <= 1024, mobile <= 767

const browser = await launch(); let nodes, M = {}, hov, info, rootId;
try {
  const page = await browser.newPage(); await page.viewport(...WIDTHS.d); await page.goto(input);
  await page.evaluate(readFileSync(join(dirname(fileURLToPath(import.meta.url)), "measure.js"), "utf8") + ";0");
  await page.evaluate(() => __h2e.tag()); nodes = await page.evaluate(() => __h2e.structure());
  rootId = await page.evaluate(s => { const e = document.querySelector(s); return e ? +e.dataset.h2eId : -1; }, SELECT);
  if (rootId < 0) throw new Error(`--select ${SELECT} matches nothing`);
  for (const [k, [w, h]] of Object.entries(WIDTHS)) { await page.viewport(w, h); M[k] = await page.evaluate(() => __h2e.measure()); if (k === "d") { hov = await page.evaluate(() => __h2e.hovers()); info = await page.evaluate(() => __h2e.info()); } }
  info.errors = page.errors;
} catch (e) { console.error("ERROR: " + e.message); process.exitCode = 1; } finally { await browser.close(); }
if (process.exitCode) process.exit(1);

// ---------------------------------------------------------------- helpers
const BP = ["d", "t", "m"], SUF = { d: "", t: "_tablet", m: "_mobile" };
const px = v => parseFloat(v) || 0, r1 = v => Math.round(v * 10) / 10, r3 = v => Math.floor(v * 1000) / 1000, near = (a, b, e = 1.5) => Math.abs(a - b) <= e;
const warnings = new Map(), warn = (code, msg) => { const w = warnings.get(code) || { code, message: msg, count: 0 }; w.count++; warnings.set(code, w); };
const stats = { containers: 0, native: 0, html: 0, icons: 0, widgets: {} }, colors = {}, fonts = {}, assets = new Set(), css = [];
const uid = key => createHash("sha1").update("h2e" + key).digest("hex").slice(0, 7);
const m = (id, k) => M[k][id], st = (id, k = "d") => M[k][id].s, node = id => nodes[id];
const visAny = id => BP.some(k => M[k][id].vis);
const clear = c => !c || c === "transparent" || /rgba\([^)]*,\s*0\)$/.test(c);
const hex = c => { const a = (c.match(/[\d.]+/g) || []).map(Number); if (!/^rgba?\(/.test(c) || a.length < 3) return c; const h = "#" + a.slice(0, 3).map(x => Math.round(x).toString(16).padStart(2, "0")).join("").toUpperCase(); return a.length > 3 && a[3] < 1 ? h + Math.round(a[3] * 255).toString(16).padStart(2, "0").toUpperCase() : h; };
const color = c => { const h = hex(c); colors[h] = (colors[h] || 0) + 1; return h; };
const esc = s => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const attr = s => esc(s).replace(/"/g, "&quot;");
const kebab = k => k.replace(/^webkit/, "-webkit").replace(/[A-Z]/g, c => "-" + c.toLowerCase());
const sz = (v, unit = "px") => ({ unit, size: unit === "px" ? r1(v) : r3(v), sizes: [] });
const box = a => { const v = a.map(x => String(r1(x))); return { unit: "px", top: v[0], right: v[1], bottom: v[2], left: v[3], isLinked: v.every(x => x === v[0]) }; };
// Write a value per breakpoint, but only where it differs from what would be inherited.
function resp(set, key, fn, skip = () => false) { let prev; for (const k of BP) { const v = fn(k); if (v === undefined) continue; const j = JSON.stringify(v); if (prev === undefined ? !skip(v) : j !== prev) set[key + SUF[k]] = v; prev = j; } }
const sides = (s, a, b = "") => ["Top", "Right", "Bottom", "Left"].map(x => px(s[a + x + b]));
const kidsOf = id => node(id).kids;
const parentOf = new Map(); nodes.forEach(n => n.kids.forEach(c => c.el !== undefined && parentOf.set(c.el, n.id)));
const INLINE = new Set(["a","span","b","strong","i","em","small","br","code","mark","sup","sub","u","s","del","ins","abbr","time","label","q","cite","kbd","font","wbr","bdi","bdo"]);
const BLOCKTEXT = new Set(["p","h1","h2","h3","h4","h5","h6","blockquote","figcaption","li","dt","dd","address","div","span","a","label","small","strong","em","b","time","cite","button","legend","pre","i","code"]);
const inlineLevel = id => /^inline/.test(st(id).display) || st(id).display === "none" && INLINE.has(node(id).tag);
const boxed = (id, k = "d") => { const s = st(id, k); return !clear(s.backgroundColor) || s.backgroundImage !== "none" && s.webkitBackgroundClip !== "text" || sides(s, "border", "Width").some(x => x > 0) || s.boxShadow !== "none"; };
// True when everything inside can live in one text widget.
function textOnly(id, top = true) { // Words wrapped one by one for an animation still count as plain text in a heading or paragraph.
  let up = parentOf.get(id); while (!top && up !== undefined && INLINE.has(node(up).tag)) up = parentOf.get(up);
  const word = !top && /^(h[1-6]|p)$/.test(node(up)?.tag) && st(id).display === "inline-block" && !boxed(id);
  const n = node(id); if (n.tag === "br") return true; if (!top && (!INLINE.has(n.tag) || !(st(id).display === "inline" || st(id).display === "none" || word) || boxed(id) && sides(st(id), "padding").some(x => x > 6))) return false;
  return n.kids.every(c => c.el === undefined || textOnly(c.el, false));
}
const hasText = id => kidsOf(id).some(c => c.text || c.el !== undefined && hasText(c.el));
const DIFF = ["color","fontFamily","fontSize","fontWeight","fontStyle","textDecorationLine","textTransform","letterSpacing","backgroundColor","backgroundImage","webkitBackgroundClip","webkitTextFillColor","paddingLeft","paddingRight"];
function inlineHtml(id, base = id) {
  return kidsOf(id).map(c => {
    if (c.space) return " "; if (c.text) return esc(c.text.replace(/\s+/g, " "));
    const n = node(c.el); if (n.tag === "br") return "<br>"; if (!visAny(c.el)) return "";
    if (n.tag === "svg") return n.svg;
    const a = st(c.el), b = st(base), d = DIFF.filter(p => a[p] !== b[p] || p === "color" && n.tag === "a").filter(p => !(p === "backgroundImage" && a[p] === "none")).filter(p => !(p === "webkitTextFillColor" && a[p] === a.color));
    const style = d.map(p => `${kebab(p)}:${p === "color" ? color(a[p]) : a[p].replace(/"/g, "'")}`).join(";");
    const inner = inlineHtml(c.el, c.el), tag = n.tag === "font" ? "span" : n.tag;
    if (tag === "a") return `<a href="${attr(n.href)}"${n.attrs.target ? ` target="${attr(n.attrs.target)}"` : ""}${style ? ` style="${style}"` : ""}>${inner}</a>`;
    if (tag === "span" && !style) return inner;
    return `<${tag}${style ? ` style="${style}"` : ""}>${inner}</${tag}>`;
  }).join("");
}
const trimHtml = s => s.replace(/^\s+|\s+$/g, "").replace(/\s*<br>\s*/g, "<br>");
const GENERIC = /^(system-ui|-apple-system|blinkmacsystemfont|sans-serif|serif|monospace|ui-sans-serif|ui-serif|ui-monospace|inherit)$/i;
function typo(set, id, prefix = "typography", sel = "") {
  const s = st(id), fam = s.fontFamily.split(",")[0].trim().replace(/^["']|["']$/g, ""); fonts[fam] = (fonts[fam] || 0) + 1;
  set[prefix + "_typography"] = "custom"; if (!GENERIC.test(fam)) set[prefix + "_font_family"] = fam; else extra(id, sel, { fontFamily: s.fontFamily });
  set[prefix + "_font_weight"] = s.fontWeight; if (s.fontStyle !== "normal") set[prefix + "_font_style"] = s.fontStyle;
  if (s.textTransform !== "none") set[prefix + "_text_transform"] = s.textTransform;
  set[prefix + "_text_decoration"] = /underline|line-through|overline/.test(s.textDecorationLine) ? s.textDecorationLine.split(" ")[0] : "none";
  resp(set, prefix + "_font_size", k => sz(px(st(id, k).fontSize)));
  resp(set, prefix + "_line_height", k => st(id, k).lineHeight === "normal" ? { unit: "em", size: 1.2, sizes: [] } : sz(px(st(id, k).lineHeight)));
  resp(set, prefix + "_letter_spacing", k => sz2(px(st(id, k).letterSpacing)), v => v.size === 0);
}
const sz2 = v => ({ unit: "px", size: Math.round(v * 100) / 100, sizes: [] });
const align = a => a === "start" || a === "-webkit-auto" ? "left" : a === "end" ? "right" : a.replace("-webkit-", "");
const cls = id => "h2e-" + uid(id);
function extra(id, sel, props, media = "") { const body = Object.entries(props).map(([k, v]) => `${kebab(k)}:${v}`).join(";"); if (body) css.push({ id, text: `${media ? media + "{" : ""}.${cls(id)}${sel}{${body}}${media ? "}" : ""}` }); }
const MEDIA = { t: "@media(max-width:1024px)", m: "@media(max-width:767px)" };

// ---------------------------------------------------------------- shared visual settings
function gradient(set, p, img) {
  const g = img.match(/^linear-gradient\(\s*(?:(-?[\d.]+)deg,\s*|to ([a-z ]+),\s*)?(rgba?\([^)]*\))(?:\s+([\d.]+)%)?,\s*(rgba?\([^)]*\))(?:\s+([\d.]+)%)?\s*\)$/); if (!g) return false;
  const dirs = { top: 0, right: 90, bottom: 180, left: 270, "top right": 45, "right top": 45, "bottom right": 135, "right bottom": 135, "bottom left": 225, "left bottom": 225, "top left": 315, "left top": 315 };
  Object.assign(set, { [p + "background"]: "gradient", [p + "color"]: color(g[3]), [p + "color_b"]: color(g[5]), [p + "color_stop"]: sz(+(g[4] || 0), "%"), [p + "color_b_stop"]: sz(+(g[6] || 100), "%"), [p + "gradient_type"]: "linear", [p + "gradient_angle"]: { unit: "deg", size: g[1] !== undefined ? +g[1] : g[2] ? dirs[g[2]] ?? 180 : 180, sizes: [] } }); return true;
}
// pre: "" for containers, "_" for a widget's own box
function surface(set, id, pre, sel = "") {
  const s = st(id), bg = pre + "background_";
  if (s.backgroundImage !== "none" && s.webkitBackgroundClip !== "text") {
    const u = s.backgroundImage.match(/^url\("?([^")]+)"?\)$/);
    if (u && !u[1].startsWith("data:")) { assets.add(u[1]); Object.assign(set, { [bg + "background"]: "classic", [bg + "image"]: { url: u[1], id: "" }, [bg + "repeat"]: s.backgroundRepeat.startsWith("no-repeat") ? "no-repeat" : "repeat" });
      const pos = { "50% 50%": "center center", "0% 0%": "top left", "50% 0%": "top center", "50% 100%": "bottom center", "100% 50%": "center right", "0% 50%": "center left", "100% 0%": "top right", "0% 100%": "bottom left", "100% 100%": "bottom right" }[s.backgroundPosition];
      if (pos) set[bg + "position"] = pos; else extra(id, sel, { backgroundPosition: s.backgroundPosition });
      if (/^(cover|contain|auto)$/.test(s.backgroundSize)) set[bg + "size"] = s.backgroundSize; else extra(id, sel, { backgroundSize: s.backgroundSize });
      if (!clear(s.backgroundColor)) set[bg + "color"] = color(s.backgroundColor);
    } else if (!gradient(set, bg, s.backgroundImage)) { for (const a of s.backgroundImage.matchAll(/url\("?([^")]+)"?\)/g)) if (!a[1].startsWith("data:")) assets.add(a[1]);
      extra(id, sel, { backgroundColor: s.backgroundColor, backgroundImage: s.backgroundImage, backgroundSize: s.backgroundSize, backgroundPosition: s.backgroundPosition, backgroundRepeat: s.backgroundRepeat }); warn("complex-background", "Multi-layer or radial backgrounds are kept as CSS in the 'Design extras' widget."); }
  } else if (!clear(s.backgroundColor)) { set[bg + "background"] = "classic"; set[bg + "color"] = color(s.backgroundColor); }
  border(set, id, pre + "border", pre + "border_radius", sel); shadow(set, id, pre + "box_shadow_box_shadow", sel);
}
function border(set, id, pre, radiusKey, sel) {
  const s = st(id), w = sides(s, "border", "Width"); const on = ["Top", "Right", "Bottom", "Left"].filter((_, i) => w[i] > 0);
  if (on.length) { const same = on.every(x => s[`border${x}Style`] === s[`border${on[0]}Style`] && s[`border${x}Color`] === s[`border${on[0]}Color`]);
    if (same) { set[pre + "_border"] = s[`border${on[0]}Style`]; set[pre + "_color"] = color(s[`border${on[0]}Color`]); resp(set, pre + "_width", k => box(sides(st(id, k), "border", "Width"))); }
    else extra(id, sel, Object.fromEntries(on.map(x => [`border${x}`, `${s[`border${x}Width`]} ${s[`border${x}Style`]} ${s[`border${x}Color`]}`]))); }
  const pct = /%/.test(s.borderTopLeftRadius);
  resp(set, radiusKey, k => { const q = st(id, k), v = [q.borderTopLeftRadius, q.borderTopRightRadius, q.borderBottomRightRadius, q.borderBottomLeftRadius].map(px); const b = box(v.map(x => Math.min(x, 999))); if (pct) b.unit = "%"; return b; }, v => [v.top, v.right, v.bottom, v.left].every(x => x === "0"));
}
function shadow(set, id, key, sel) { const v = st(id).boxShadow; if (v === "none") return; const g = v.match(/^(rgba?\([^)]*\)|color\([^)]*\)) (-?[\d.]+)px (-?[\d.]+)px ([\d.]+)px (-?[\d.]+)px( inset)?$/);
  if (!g || !g[1].startsWith("rgb")) return extra(id, sel, { boxShadow: v });
  set[key + "_type"] = "yes"; set[key] = { horizontal: +g[2], vertical: +g[3], blur: +g[4], spread: +g[5], color: g[1] }; if (g[6]) set[key + "_position"] = "inset"; }
function effects(id, sel = "") {
  const s = st(id), o = {}; if (s.opacity !== "1") { if (+s.opacity < .05) warn("invisible", "Something was still invisible after scrolling (a reveal animation?). It was made visible."); else o.opacity = s.opacity; }
  for (const p of ["transform", "filter", "backdropFilter", "clipPath"]) if (s[p] && s[p] !== "none") o[p] = s[p]; if (s.mixBlendMode !== "normal") o.mixBlendMode = s.mixBlendMode; extra(id, sel, o);
  for (const [w, k] of [["::before", "before"], ["::after", "after"]]) { const q = m(id, "d")[k]; if (q) { if (!q.position || q.position === "static") warn("pseudo", "::before/::after decorations are kept as CSS in the 'Design extras' widget."); extra(id, sel + w, q); if (q.position === "absolute" && s.position === "static") extra(id, sel, { position: "relative" }); } }
}
function visibility(set, id) { for (const [k, key, v] of [["d", "hide_desktop", "hidden-desktop"], ["t", "hide_tablet", "hidden-tablet"], ["m", "hide_mobile", "hidden-mobile"]]) if (!M[k][id].vis) set[key] = v; }
function position(set, id, pre) {
  const s = st(id), posKey = pre ? "_position" : "position";
  if (s.position === "absolute") { const p = offsetParent(id); set[posKey] = "absolute"; set._offset_orientation_h = "start"; set._offset_orientation_v = "start";
    const at = (k, a, b) => { const q = m(id, k), o = m(p, k); return sz(q[a] - o[a] - px(st(p, k)[b])); }; resp(set, "_offset_x", k => at(k, "x", "borderLeftWidth")); resp(set, "_offset_y", k => at(k, "y", "borderTopWidth")); }
  else if (s.position === "fixed") { const [W, H] = WIDTHS.d, q = m(id, "d"), right = q.x + q.w / 2 > W / 2 + 2 && q.w < W * .9, low = q.y + q.h / 2 > H / 2; set[posKey] = "fixed"; set._offset_orientation_h = right ? "end" : "start"; set._offset_orientation_v = low ? "end" : "start";
    resp(set, "_offset_x" + (right ? "_end" : ""), k => sz(right ? WIDTHS[k][0] - m(id, k).x - m(id, k).w : m(id, k).x)); resp(set, "_offset_y" + (low ? "_end" : ""), k => sz(low ? WIDTHS[k][1] - m(id, k).y - m(id, k).h : m(id, k).y)); warn("fixed", "An element stays fixed on the screen while scrolling. Keep it once per site, in the header or footer template."); }
  else if (s.position === "sticky") extra(id, "", { position: "sticky", top: s.top === "auto" ? "0" : s.top, zIndex: s.zIndex === "auto" ? "10" : s.zIndex });
  if (s.zIndex !== "auto" && s.position !== "sticky") set[pre ? "_z_index" : "z_index"] = +s.zIndex;
}
const offsetParent = id => { let p = parentOf.get(id); while (p !== undefined && p !== rootId && st(p).position === "static") p = parentOf.get(p); return p ?? rootId; };
const label = id => { const n = node(id), c = (n.attrs.class || "").split(/\s+/).filter(x => x && x.length < 28)[0]; const s = n.attrs["aria-label"] || n.attrs.id || c || n.tag; return s.replace(/[-_]+/g, " ").replace(/^./, x => x.toUpperCase()).slice(0, 40); };

// ---------------------------------------------------------------- placement inside the parent
// ctx: { mode: "row" | "column" | "grid", box(k) -> parent's content box, prevBottom(k), first }
const contentBox = id => k => { const q = m(id, k), s = q.s, p = sides(s, "padding"), b = sides(s, "border", "Width"); return { x: q.x + p[3] + b[3], y: q.y + p[0] + b[0], w: q.w - p[1] - p[3] - b[1] - b[3], h: q.h - p[0] - p[2] - b[0] - b[2] }; };
function place(set, rect, ctx, isCon, id) {
  const pre = isCon ? "" : "_", abs = id !== undefined && /absolute|fixed/.test(st(id).position);
  const marg = {}; for (const k of BP) marg[k] = [0, 0, 0, 0];
  const visible = k => id === undefined ? rect(k) && rect(k).w > 0 : M[k][id].vis;
  if (abs) { const wide = k => sz(rect(k).w); if (isCon) resp(set, "width", k => visible(k) ? wide(k) : undefined); else if (!set.__auto) { set._element_width = "initial"; resp(set, "_element_custom_width", k => visible(k) ? sz(rect(k).w + 1) : undefined); } }
  else if (ctx.mode === "column") {
    for (const k of BP) if (visible(k)) marg[k][0] = Math.max(-400, r1(rect(k).y - ctx.edge(k)));
    const side = k => { const b = ctx.box(k), q = rect(k), l = q.x - b.x, r = b.x + b.w - q.x - q.w; return l < 2 && r < 2 ? "full" : near(l, r, 3) ? "center" : l > r ? "flex-end" : "flex-start"; };
    if (isCon || !set.__auto) { const key = isCon ? "width" : "_element_custom_width"; const any = BP.some(k => visible(k) && side(k) !== "full");
      if (any) { if (!isCon) set._element_width = "initial"; resp(set, key, k => visible(k) ? side(k) === "full" ? sz(100, "%") : sz(Math.ceil((rect(k).w + (isCon && !px(st(id ?? 0, k).maxWidth) && rect(k).w < 400 ? 1.5 : 0)) * 10) / 10) : undefined); resp(set, "_flex_align_self", k => visible(k) ? side(k) === "full" ? "stretch" : side(k) : undefined); }
      else if (isCon) set.width = sz(100, "%"); }
    else resp(set, "_flex_align_self", k => visible(k) ? (side(k) === "full" ? "flex-start" : side(k)) : undefined);
    for (const k of BP) if (visible(k)) { const b = ctx.box(k), q = rect(k); if (side(k) === "flex-start" && q.x - b.x > 2) marg[k][3] = r1(q.x - b.x); if (side(k) === "flex-end" && b.x + b.w - q.x - q.w > 2) marg[k][1] = r1(b.x + b.w - q.x - q.w); }
  } else {
    if (id !== undefined && !ctx.synthetic) for (const k of BP) marg[k] = sides(st(id, k), "margin");
    if (ctx.mode === "grid") { if (isCon) set.width = sz(100, "%");
      const s = st(id), span = (a, b) => { const g = `${s[a]} / ${s[b]}`; if (/^auto \/ auto$/.test(g)) return ""; return g; }; const c = span("gridColumnStart", "gridColumnEnd"), r = span("gridRowStart", "gridRowEnd");
      if (c) { resp(set, pre + "grid_column", () => "custom"); resp(set, pre + "grid_column_custom", k => `${st(id, k).gridColumnStart} / ${st(id, k).gridColumnEnd}`); } if (r) { set[pre + "grid_row"] = "custom"; resp(set, pre + "grid_row_custom", k => `${st(id, k).gridRowStart} / ${st(id, k).gridRowEnd}`); }
      if (!isCon) { /* keys above already carry the underscore */ } }
    else { const dir = k => ctx.dir(k); const fixed = near(rect("d").w, rect("t").w, 1) && near(rect("t").w, rect("m").w || rect("t").w, 1);
      const over = ctx.over || id !== undefined && st(id).flexShrink === "0" || rect("d").w > ctx.box("d").w + 2, shrink = over ? 0 : 1, slack = ctx.tight ? 0 : 1.5; // a hair of room, so a line never breaks one word early
      const w = k => { const b = ctx.box(k); if (over && rect(k).w) return sz(Math.ceil(rect(k).w * 10) / 10); if (dir(k) === "column") return near(rect(k).w, b.w, 2) ? sz(100, "%") : sz(Math.ceil(rect(k).w)); const q = Math.min(rect(k).w + slack, b.w); return fixed ? sz(Math.ceil(q * 10) / 10) : sz(Math.min(100, q / b.w * 100 + .02), "%"); };
      if (isCon) { resp(set, "width", k => visible(k) ? w(k) : undefined); set._flex_size = "custom"; set._flex_grow = 0; set._flex_shrink = shrink; }
      else if (set.__auto) { if (over || set.__keep) { set._flex_size = "custom"; set._flex_grow = 0; set._flex_shrink = 0; } }
      else if (!set.__auto) { set._element_width = "initial"; resp(set, "_element_custom_width", k => visible(k) ? w(k) : undefined); set._flex_size = "custom"; set._flex_grow = 0; set._flex_shrink = shrink; } }
    if (id !== undefined && !ctx.synthetic) { resp(set, "_flex_align_self", k => { const a = st(id, k).alignSelf; return a === "auto" || a === "normal" ? undefined : a; }); if (st(id).order !== "0" || st(id, "m").order !== "0" || st(id, "t").order !== "0") { resp(set, "_flex_order", () => "custom"); resp(set, "_flex_order_custom", k => +st(id, k).order); } }
  }
  resp(set, pre + "margin", k => visible(k) ? box(marg[k]) : undefined, v => v.top === "0" && v.right === "0" && v.bottom === "0" && v.left === "0");
  if (set.__auto) { if (!abs || true) set._element_width = "auto"; delete set.__auto; } delete set.__keep;
}
function finish(set, id, isCon) { if (css.some(c => c.id === id) || hoverIds.has(id)) { const k = isCon ? "css_classes" : "_css_classes"; set[k] = [set[k], cls(id)].filter(Boolean).join(" "); } return set; }
const widget = (key, type, settings) => { stats.widgets[type] = (stats.widgets[type] || 0) + 1; type === "html" ? stats.html++ : stats.native++; return { id: uid("w" + key), elType: "widget", widgetType: type, settings, elements: [] }; };
const hoverIds = new Set(), hoverCss = new Map();
for (const h of hov.rules) { const k = h.on + ">" + h.el; hoverCss.set(k, { ...h, css: (hoverCss.get(k)?.css || "") + h.css }); }

// ---------------------------------------------------------------- widgets
const isButton = id => { const n = node(id), s = st(id); if (!["a", "button"].includes(n.tag) || !hasText(id)) return false; return n.kids.every(c => c.el === undefined || ["svg", "span", "i", "b", "strong", "em", "small"].includes(node(c.el).tag) && (node(c.el).tag === "svg" || textOnly(c.el, true))) && (boxed(id) && sides(s, "padding")[3] >= 4 || n.tag === "button"); };
function button(id, ctx) {
  const n = node(id), s = st(id), svgs = n.kids.filter(c => c.el !== undefined && node(c.el).tag === "svg" && visAny(c.el) && +st(c.el).opacity > .05), at = n.kids.findIndex(c => c.el === svgs[0]?.el), before = at >= 0 && !n.kids.slice(0, at).some(c => c.text || c.el !== undefined);
  if (svgs[0]) { const q = m(svgs[0].el, "d"), txt = n.kids.find(c => c.text || c.el !== undefined && node(c.el).tag !== "svg"), t = txt?.el !== undefined ? m(txt.el, "d") : m(id, "d").t[0], gap = t ? Math.max(0, r1(before ? t.x - q.x - q.w : q.x - t.x - t.w)) : 8; // Elementor removes SVG from button text, so the icon is drawn in CSS and follows the text colour
    const uri = `url("data:image/svg+xml,${encodeURIComponent(node(svgs[0].el).svg.replace(/\s(class|style)="[^"]*"/g, "").replace(/^<svg(?![^>]*xmlns=)/, '<svg xmlns="http://www.w3.org/2000/svg"').replace(/currentColor/g, "#000"))}") center/contain no-repeat`;
    const apart = gap > 40; extra(id, " .elementor-button-text", { display: apart ? "flex" : "inline-flex", alignItems: "center", ...(apart ? { width: "100%", justifyContent: "space-between" } : {}) }); if (apart) extra(id, " .elementor-button-content-wrapper", { width: "100%" });
    extra(id, " .elementor-button-text" + (before ? "::before" : "::after"), { content: '""', display: "inline-block", flex: "none", verticalAlign: "-.15em", width: q.w + "px", height: q.h + "px", [before ? "marginRight" : "marginLeft"]: (apart ? 12 : gap) + "px", ...(st(svgs[0].el).opacity !== "1" ? { opacity: st(svgs[0].el).opacity } : {}), background: "currentColor", webkitMask: uri, mask: uri }); }
  const set = { text: trimHtml(inlineHtml(id).replace(/<svg[\s\S]*?<\/svg>/g, "")), link: { url: n.href || "#", is_external: n.attrs.target === "_blank" ? "on" : "", nofollow: "" }, __auto: 1 }; if (n.tag === "button") warn("button-action", "A <button> has no link target. Set the link of these buttons in Elementor.");
  typo(set, id, "typography", " .elementor-button"); set.button_text_color = color(s.color);
  if (s.backgroundImage !== "none" && !gradient(set, "background_", s.backgroundImage)) extra(id, " .elementor-button", { background: s.backgroundImage }); else if (s.backgroundImage === "none") { set.background_background = "classic"; set.background_color = clear(s.backgroundColor) ? "#FFFFFF00" : color(s.backgroundColor); }
  border(set, id, "border", "border_radius", " .elementor-button"); if (!("border_radius" in set)) set.border_radius = box([0, 0, 0, 0]); shadow(set, id, "button_box_shadow_box_shadow", " .elementor-button");
  resp(set, "text_padding", k => box(sides(st(id, k), "padding")));
  const block = BP.map(k => { const b = ctx.box(k); return M[k][id].vis && ctx.mode !== "grid" && near(m(id, k).w, b.w, 2); });
  if (block[0] || ctx.mode === "grid") { delete set.__auto; set.align = "justify"; if (/flex/.test(s.display) ? !/center/.test(s.justifyContent) : align(s.textAlign) === "left") extra(id, " .elementor-button", { textAlign: "left" }), extra(id, " .elementor-button-content-wrapper", { justifyContent: "flex-start" }); } else if (block[2]) { set._element_width_mobile = "inherit"; set.align_mobile = "justify"; }
  if (align(s.textAlign) === "left" && BP.some(k => M[k][id].vis && m(id, k).h > m(id, "d").h + 8)) extra(id, " .elementor-button", { textAlign: "left" });
  if (BP.every(k => !M[k][id].vis || m(id, k).h < sides(st(id, k), "padding")[0] * 2 + px(st(id, k).fontSize) * 2.2 + 4)) set.__keep = 1; // one line in the design, so never let it wrap
  const fix = { display: "inline-flex", alignItems: "center", justifyContent: "center" }; if (s.columnGap !== "normal" && !svgs[0] && n.kids.some(c => c.el !== undefined)) extra(id, " .elementor-button-text", { display: "inline-flex", alignItems: "center", gap: s.columnGap }); if (px(s.lineHeight) && m(id, "d").h > px(s.lineHeight) + sides(s, "padding")[0] + sides(s, "padding")[2] + sides(s, "border", "Width")[0] * 2 + 2) extra(id, " .elementor-button", { ...fix, minHeight: m(id, "d").h + "px" });
  const h = hoverCss.get(id + ">" + id); if (h) { const d = Object.fromEntries(h.css.split(/;(?![^(]*\))/).map(x => { const i = x.indexOf(":"); return [x.slice(0, i).trim(), x.slice(i + 1).trim()]; }).filter(x => x[0])); const bg = d["background-color"] || d.background;
    if (d.color) { set.hover_color = d.color; delete d.color; } if (bg && /^(#|rgb|hsl|[a-z]+$)/i.test(bg)) { set.button_background_hover_background = "classic"; set.button_background_hover_color = bg; delete d.background; delete d["background-color"]; } if (d["border-color"]) { set.button_hover_border_color = d["border-color"]; delete d["border-color"]; }
    const rest = Object.entries(d).filter(([k]) => !/^(background-|border-.*-color|transition)/.test(k)).map(([k, v]) => `${k}:${v}`).join(";"); if (rest) css.push({ id, text: `.${cls(id)} .elementor-button:hover{${rest}}` }); hoverCss.delete(id + ">" + id); }
  effects(id, " .elementor-button"); position(set, id, "_"); visibility(set, id); place(set, k => m(id, k), ctx, false, id); return widget(id, "button", finish(set, id));
}
function text(id, ctx) {
  const n = node(id), s = st(id), h = /^h[1-6]$/.test(n.tag), single = n.tag === "a" || ["span", "label", "small", "strong", "b", "em", "i", "time", "div"].includes(n.tag), set = {}; let inner = trimHtml(inlineHtml(id));
  let type; if (h || single && (n.tag === "a" || inner.length < 90)) { type = "heading"; set.title = inner; set.header_size = h ? n.tag : s.display === "inline" ? "span" : "div"; /* a span sits on a full line of the page, a div is only as tall as its own text */ if (n.tag === "a") set.link = { url: n.href || "#", is_external: n.attrs.target === "_blank" ? "on" : "", nofollow: "" }; set.title_color = color(s.color); }
  else { type = "text-editor"; const t = n.tag === "blockquote" ? "blockquote" : n.tag === "pre" ? "pre" : "p"; set.editor = `<${t} style="margin:0${t === "blockquote" ? ";padding:0;border:0" : ""}">${inner}</${t}>`; set.text_color = color(s.color); }
  const target = type === "heading" ? " .elementor-heading-title" : ""; typo(set, id, "typography", target);
  if (s.webkitBackgroundClip === "text") extra(id, target, { backgroundImage: s.backgroundImage, webkitBackgroundClip: "text", backgroundClip: "text", webkitTextFillColor: "transparent" });
  if (s.textShadow !== "none") extra(id, target, { textShadow: s.textShadow }); if (s.whiteSpace.startsWith("nowrap") || s.whiteSpace.startsWith("pre")) extra(id, target || " p", { whiteSpace: s.whiteSpace });
  if (boxed(id)) surface(set, id, "_"); resp(set, "_padding", k => box(sides(st(id, k), "padding")), v => ["top", "right", "bottom", "left"].every(x => v[x] === "0"));
  const oneLine = BP.every(k => !M[k][id].vis || m(id, k).h - sides(st(id, k), "padding")[0] - sides(st(id, k), "padding")[2] < (px(st(id, k).lineHeight) || px(st(id, k).fontSize) * 1.3) * 1.5);
  const fills = k => near(m(id, k).w, ctx.box(k).w, 2); if (oneLine && (ctx.mode === "row" || inlineLevel(id) || ctx.mode === "column" && /^(fit-content|max-content)$/.test(s.width || "")) && !fills("d") && !(boxed(id) && near(m(id, "d").w, m(id, "d").h, 2))) set.__auto = 1;
  // Number badges and avatars: keep the fixed box and centre what is inside.
  if (boxed(id) && /flex|grid/.test(s.display)) { extra(id, "", { display: "flex", alignItems: s.alignItems === "normal" ? "stretch" : s.alignItems, justifyContent: s.justifyContent === "normal" ? "flex-start" : s.justifyContent, minHeight: m(id, "d").h + "px" }); }
  resp(set, "align", k => { const q = st(id, k); return /flex/.test(q.display) && q.justifyContent === "center" ? "center" : align(q.textAlign); }, v => v === "left");
  effects(id, ""); position(set, id, "_"); visibility(set, id); place(set, k => m(id, k), ctx, false, id); return widget(id, type, finish(set, id));
}
function looseText(run, pid, ctx, key) {
  const html = trimHtml(run.html), set = { title: html, header_size: "div", title_color: color(st(pid).color) }; typo(set, pid, "typography", " .elementor-heading-title");
  const rect = ctx.mode === "row" ? run.ink : run.rect; if (ctx.mode === "row") set.__auto = 1; resp(set, "align", k => align(st(pid, k).textAlign), v => v === "left"); place(set, rect, ctx, false); return widget(key, "heading", set);
}
function image(id, ctx) {
  const n = node(id), s = st(id), set = { image: { url: n.src, id: "", alt: n.attrs.alt || "", source: "library" }, image_size: "full" }; if (!n.src) { warn("image-src", "An image has no source."); return null; } if (!n.attrs.alt && n.attrs.alt !== "") warn("alt", "Images without alt text. Add it for accessibility and image search."); if (!n.src.startsWith("data:")) assets.add(n.src);
  set.width = sz(100, "%"); if (s.objectFit !== "fill" || BP.some(k => n.nw && M[k][id].vis && !near(m(id, k).h / m(id, k).w, m(id, "d").h / m(id, "d").w, .01))) { resp(set, "height", k => M[k][id].vis ? sz(m(id, k).h) : undefined); set["object-fit"] = s.objectFit === "fill" ? "fill" : s.objectFit; const op = { "50% 50%": "center center", "50% 0%": "top center", "50% 100%": "bottom center" }[s.objectPosition]; if (op) set["object-position"] = op; else extra(id, " img", { objectPosition: s.objectPosition }); }
  border(set, id, "image_border", "image_border_radius", " img"); shadow(set, id, "image_box_shadow_box_shadow", " img"); effects(id, " img"); extra(id, "", { lineHeight: 0 }); position(set, id, "_"); visibility(set, id); place(set, k => m(id, k), ctx, false, id); return widget(id, "image", finish(set, id));
}
function icon(id, ctx) { const s = st(id), q = m(id, "d"); let svg = node(id).svg.replace(/^<svg/, `<svg width="${r1(q.w)}" height="${r1(q.h)}"`).replace(/^(<svg[^>]*?) width="[^"]*" height="[^"]*"([^>]*?)\s(?:width|height)="[^"]*"/, "$1$2").replace(/^<svg([^>]*)>/, (_, a) => `<svg${a.replace(/\s(width|height|style|class)="[^"]*"/g, "")} width="${r1(q.w)}" height="${r1(q.h)}" style="display:block;color:${hex(s.color)}"${/aria-/.test(a) ? "" : ' aria-hidden="true"'}>`);
  if (/class="/.test(svg)) warn("svg-class", "Some SVG icons use CSS classes for colour. Check that they look right."); const set = { html: svg, __auto: 1 }; effects(id, ""); position(set, id, "_"); visibility(set, id); place(set, k => m(id, k), ctx, false, id); const w = widget(id, "html", finish(set, id)); stats.html--; stats.icons++; return w; }
const FALLBACK = ["display","flexDirection","justifyContent","alignItems","columnGap","rowGap","gridTemplateColumns","paddingTop","paddingRight","paddingBottom","paddingLeft","marginTop","marginRight","marginBottom","marginLeft","borderTopWidth","borderRightWidth","borderBottomWidth","borderLeftWidth","borderTopStyle","borderRightStyle","borderBottomStyle","borderLeftStyle","borderTopColor","borderRightColor","borderBottomColor","borderLeftColor","borderTopLeftRadius","borderTopRightRadius","borderBottomRightRadius","borderBottomLeftRadius","backgroundColor","boxShadow","color","fontFamily","fontSize","fontWeight","lineHeight","letterSpacing","textTransform","textDecorationLine","textAlign"];
const VOID = new Set(["input", "br", "hr", "img", "source", "col", "embed", "wbr", "track", "area"]);
function styled(id, top = true) { const n = node(id), s = st(id), p = parentOf.get(id); if (n.tag === "svg") return n.svg; if (!visAny(id) && !["option", "source", "track", "col", "input"].includes(n.tag)) return "";
  const ctl = ['input','select','textarea','button','table','thead','tbody','tr','td','th'].includes(n.tag), keep = FALLBACK.filter(k => top || ctl || s[k] !== (["color","fontFamily","fontSize","fontWeight","lineHeight","letterSpacing","textAlign","textTransform"].includes(k) ? st(p)[k] : "\0")).filter(k => ctl && !/^margin/.test(k) || !(s[k] === "none" || s[k] === "normal" || s[k] === "0px" && /border.*(Width|Radius)/.test(k))).filter(k => !(top && /^margin/.test(k)));
  const wpx = ["input", "select", "textarea", "iframe", "video", "table", "button"].includes(n.tag) || top ? `;width:${near(m(id, "d").w, m(p, "d").w, 90) || top ? "100%" : r1(m(id, "d").w / m(p, "d").w * 100) + "%"};box-sizing:border-box${top ? ";margin:0" : ""}` : ""; const style = keep.map(k => `${kebab(k)}:${s[k].replace(/"/g, "'")}`).join(";") + wpx;
  // Layout that changes on tablet or phone goes into the extras stylesheet.
  let fc = ""; for (const k of ["t", "m"]) { if (!M[k][id].vis) { if (M.d[id].vis) { fc = "h2f-" + uid(id); css.push({ id: -1, text: `${MEDIA[k]}{.${fc}{display:none!important}}` }); } continue; }
    const q = st(id, k), ref = k === "m" && M.t[id].vis ? st(id, "t") : s, ch = ["display", "flexDirection", "gridTemplateColumns", "columnGap", "rowGap", "paddingTop", "paddingRight", "paddingBottom", "paddingLeft", "fontSize", "textAlign"].filter(p => q[p] !== ref[p]).map(p => p === "gridTemplateColumns" ? `grid-template-columns:${q[p].split(" ").map(x => `minmax(0,${px(x)}fr)`).join(" ")}!important` : `${kebab(p)}:${q[p]}!important`);
    if (ctl && !/^(table|thead|tbody|tr|td|th)$/.test(n.tag) && !top) { const r = (b) => Math.round(m(id, b).w / m(p, b).w * 100), now = r(k), was = r(k === "m" && M.t[id].vis ? "t" : "d"); if (Math.abs(now - was) > 2) ch.push(`width:${now >= 97 ? 100 : now}%!important`); }
    if (ch.length) { fc = "h2f-" + uid(id); css.push({ id: -1, text: `${MEDIA[k]}{.${fc}{${ch.join(";")}}}` }); } }
  const at = (fc ? ` class="${fc}"` : "") + Object.entries(n.attrs).filter(([k]) => !/^(class|style|on\w+|data-.*)$/.test(k)).map(([k, v]) => ` ${k}="${attr(v)}"`).join(""); const open = `<${n.tag}${at} style="${style}">`; return VOID.has(n.tag) ? open : open + n.kids.map(c => c.space ? " " : c.text ? esc(c.text) : styled(c.el, false)).join("") + `</${n.tag}>`; }
function fallback(id, ctx) {
  const n = node(id), set = {}; let type = "html";
  if (n.tag === "form" || id !== undefined && ["input", "select", "textarea"].includes(n.tag)) { if (FORM && n.tag === "form") { type = "shortcode"; set.shortcode = FORM; } else { set.html = styled(id); warn("form", "A form was copied as static HTML and does NOT send messages. Re-run with --form-shortcode, or replace it with your form plugin's widget."); } }
  else if (n.tag === "iframe" && /youtube(-nocookie)?\.com\/embed\/([\w-]+)/.test(n.src)) { type = "video"; set.video_type = "youtube"; set.youtube_url = "https://www.youtube.com/watch?v=" + n.src.match(/embed\/([\w-]+)/)[1]; }
  else if (n.tag === "table") { type = "text-editor"; set.editor = styled(id); }
  else { set.html = styled(id); warn("html-" + n.tag, `<${n.tag}> has no matching free widget, so it is kept as HTML.`); }
  position(set, id, "_"); visibility(set, id); place(set, k => m(id, k), ctx, false, id); return widget(id, type, finish(set, id));
}
function divider(id, ctx) { const s = st(id), w = Math.max(px(s.borderTopWidth), m(id, "d").h, 1), set = { style: "solid", weight: sz(w), color: color(px(s.borderTopWidth) ? s.borderTopColor : s.backgroundColor), gap: sz(0), width: sz(100, "%") }; if (w < 1.01) set.weight = sz(1); place(set, k => m(id, k), ctx, false, id); return widget(id, "divider", finish(set, id)); }
function plainList(id, ctx) { const n = node(id), s = st(id), li = n.kids.filter(c => c.el !== undefined), set = { editor: `<${n.tag} style="margin:0;padding-left:${s.paddingLeft}">${li.map((c, i) => `<li style="margin:${i ? r1(m(c.el, "d").y - m(li[i - 1].el, "d").y - m(li[i - 1].el, "d").h) : 0}px 0 0">${trimHtml(inlineHtml(c.el))}</li>`).join("")}</${n.tag}>`, text_color: color(st(li[0].el).color) }; typo(set, li[0].el); visibility(set, id); place(set, k => m(id, k), ctx, false, id); return widget(id, "text-editor", finish(set, id)); }

// ---------------------------------------------------------------- containers
const HTMLTAG = new Set(["header", "footer", "main", "article", "section", "aside", "nav"]);
function build(id, ctx) {
  const n = node(id); if (!visAny(id) || ["option", "source"].includes(n.tag)) return null;
  if (n.tag === "svg") return icon(id, ctx); if (n.tag === "img") return image(id, ctx); if (n.tag === "hr") return divider(id, ctx);
  if (n.tag === "picture") { const i = n.kids.find(c => c.el !== undefined && node(c.el).tag === "img"); return i ? build(i.el, ctx) : null; }
  if (["form", "iframe", "video", "audio", "canvas", "table", "input", "select", "textarea", "details", "object", "embed"].includes(n.tag)) return fallback(id, ctx);
  if (isButton(id)) return button(id, ctx);
  if (["ul", "ol"].includes(n.tag) && st(id).display === "block" && n.kids.every(c => c.el === undefined || node(c.el).tag === "li" && st(c.el).display === "list-item" && textOnly(c.el) && !boxed(c.el) && !m(c.el, "d").before)) return hasText(id) ? plainList(id, ctx) : null;
  if (BLOCKTEXT.has(n.tag) && hasText(id) && textOnly(id)) { if (!((/flex|grid/.test(st(id).display)) && n.kids.some(c => c.el !== undefined && node(c.el).tag !== "br") && n.kids.filter(c => c.el !== undefined || c.text).length > 1)) return text(id, ctx); }
  return container(id, ctx);
}
function flow(id) { // Group children the way the browser lays them out.
  const items = []; let t = 0, run = null; const flush = () => { if (run && trimHtml(run.html)) items.push(run); run = null; };
  const flexy = /flex|grid/.test(st(id).display);
  for (const c of kidsOf(id)) { const isInl = c.el !== undefined && (!flexy || node(c.el).tag === "br") && INLINE.has(node(c.el).tag) && textOnly(c.el, false) && !isButton(c.el);
    if (c.text || c.space || isInl) { if (c.space && !run) continue; run ||= { loose: true, html: "", rects: [] }; if (c.space) { run.html += " "; continue; }
      if (c.text) { const i = t++; run.html += esc(c.text.replace(/\s+/g, " ")); run.rects.push(k => m(id, k).t[i]); } else { const save = node(c.el); run.html += inlineHtmlOne(c.el, id); run.rects.push(k => m(save.id, k)); } }
    else if (c.el !== undefined) { flush(); if (visAny(c.el)) items.push({ el: c.el }); } }
  flush(); for (const r of items) if (r.loose) r.ink = k => { const q = r.rects.map(f => f(k)).filter(x => x && x.w > 0); if (!q.length) return { x: 0, y: 0, w: 0, h: 0 }; const x = Math.min(...q.map(a => a.x)), y = Math.min(...q.map(a => a.y)); const h = Math.max(...q.map(a => a.y + a.h)) - y, lh = px(st(id, k).lineHeight), pad = lh ? (Math.max(1, Math.round(h / lh)) * lh - h) / 2 : 0; return { x, y: y - pad, w: Math.max(...q.map(a => a.x + a.w)) - x, h: h + pad * 2 }; }; for (const r of items) if (r.loose) r.rect = flexy ? r.ink : k => { const q = r.ink(k), b = contentBox(id)(k); return q.h ? { x: b.x, y: q.y, w: b.w, h: q.h } : q; }; else r.rect = k => m(r.el, k);
  return items;
}
const inlineHtmlOne = (el, base) => { const keep = nodes[base].kids; nodes[base].kids = [{ el }]; const h = inlineHtml(base); nodes[base].kids = keep; return h; };
const absItem = i => i.el !== undefined && /absolute|fixed/.test(st(i.el).position);
function container(id, ctx, depth) {
  const n = node(id), s = st(id), set = { content_width: "full", flex_gap: { column: "0", row: "0", isLinked: true, unit: "px", size: 0 } }, grid = /grid/.test(s.display), flex = /flex/.test(s.display); stats.containers++;
  if (id !== rootId) set._title = label(id); if (HTMLTAG.has(n.tag)) set.html_tag = n.tag; else if (n.tag === "a") { set.html_tag = "a"; set.link = { url: n.href || "#", is_external: n.attrs.target === "_blank" ? "on" : "", nofollow: "" }; } if (n.attrs.id) set._element_id = n.attrs.id;
  resp(set, "padding", k => box(sides(st(id, k), "padding"))); surface(set, id, ""); effects(id); position(set, id, ""); visibility(set, id);
  if (/hidden|clip/.test(s.overflowX + s.overflowY)) set.overflow = "hidden"; else if (/auto|scroll/.test(s.overflowX)) { set.overflow = "auto"; warn("scroll", "A horizontally scrolling strip was kept scrollable. Test it by touch."); }
  const items = flow(id), inner = contentBox(id); let els = [], sub;
  const gapAt = (k, p) => px(st(id, k)[p]); const gaps = k => ({ column: String(r1(gapAt(k, "columnGap"))), row: String(r1(gapAt(k, "rowGap"))), isLinked: gapAt(k, "columnGap") === gapAt(k, "rowGap"), unit: "px", size: r1(gapAt(k, "columnGap")) });
  const map = { start: "flex-start", end: "flex-end", left: "flex-start", right: "flex-end", normal: "flex-start", stretch: "flex-start" };
  if (grid) { set.container_type = "grid"; delete set.flex_gap; resp(set, "grid_gaps", gaps);
    resp(set, "grid_columns_grid", k => { const t = st(id, k).gridTemplateColumns.split(" ").map(px).filter(x => x > 0), b = inner(k).w - gapAt(k, "columnGap") * (t.length - 1); if (!t.length) return { unit: "fr", size: 1, sizes: [] }; return t.every(x => near(x, t[0], 1)) && near(t.reduce((a, c) => a + c, 0), b, 3) ? { unit: "fr", size: t.length, sizes: [] } : { unit: "custom", size: t.map(x => near(t.reduce((a, c) => a + c, 0), b, 3) ? `minmax(0,${Math.round(x / b * 10000) / 100}fr)` : r1(x) + "px").join(" "), sizes: [] }; });
    resp(set, "grid_rows_grid", () => ({ unit: "custom", size: "auto", sizes: [] })); if (s.alignItems !== "normal") resp(set, "grid_align_items", k => st(id, k).alignItems.replace("flex-", "")); if (!/normal|legacy/.test(s.justifyItems)) set.grid_justify_items = s.justifyItems;
    sub = { mode: "grid", box: k => inner(k) };
    for (const it of items) { const e = it.loose ? looseText(it, id, { ...sub, mode: "row", dir: () => "row" }, id + "t" + els.length) : build(it.el, sub); if (e) els.push(e); }
  } else if (flex) { resp(set, "flex_direction", k => /flex/.test(st(id, k).display) ? st(id, k).flexDirection : "column"); resp(set, "flex_justify_content", k => map[st(id, k).justifyContent] || st(id, k).justifyContent); resp(set, "flex_align_items", k => ({ normal: "stretch", start: "flex-start", end: "flex-end", baseline: "center" })[st(id, k).alignItems] || st(id, k).alignItems); if (BP.some(k => st(id, k).alignItems === "baseline")) extra(id, "", { alignItems: "baseline" });
    resp(set, "flex_wrap", k => st(id, k).flexWrap === "wrap" ? "wrap" : "nowrap"); resp(set, "flex_gap", gaps);
    const inFlow = items.filter(i => !absItem(i)); sub = { mode: "row", tight: s.flexWrap !== "nowrap", over: BP.some(k => st(id, k).flexDirection.startsWith("row") && st(id, k).flexWrap === "nowrap" && inFlow.length > 1 && inFlow.reduce((a, i) => a + i.rect(k).w, 0) > inner(k).w + 2), box: k => inner(k), dir: k => st(id, k).flexDirection.startsWith("column") ? "column" : "row" };
    for (const it of items) { const e = it.loose ? looseText(it, id, sub, id + "t" + els.length) : build(it.el, sub); if (e) els.push(e); }
  } else { els = column(id, items, inner, set); }
  // Keep explicit heights (heroes, fixed cards) that the content alone would not reach.
  const need = k => { const b = inner(k), bottoms = items.filter(i => !absItem(i)).map(i => { const r = i.rect(k); return r.h ? r.y + r.h : 0; }); return Math.max(b.y, ...bottoms) - b.y; };
  const mates = ctx && id !== rootId ? kidsOf(parentOf.get(id)).filter(c => c.el !== undefined && c.el !== id && !absItem(c)).map(c => c.el) : []; // stretched means a neighbour sets the height; small fixed boxes keep theirs
  const stretched = k => ctx && ctx.mode !== "column" && m(id, k).h > 80 && mates.some(x => near(m(x, k).h, m(id, k).h, 2)) && near(m(id, k).h, ctx.box(k).h, 2) && !px(st(id, k).minHeight);
  // Floated columns overlap, so the last one can end above the tallest one.
  const uneven = k => { if (flex || grid) return false; const r = items.filter(i => !absItem(i)).map(i => i.rect(k)).filter(x => x.h); return r.length > 1 && r[r.length - 1].y + r[r.length - 1].h < Math.max(...r.map(x => x.y + x.h)) - 1; };
  const mh = k => { if (!M[k][id].vis) return undefined; const q = m(id, k), s2 = st(id, k); const given = px(s2.minHeight); if (given && near(given, WIDTHS[k][1], 1)) return sz(100, "vh"); if (given) return sz(given); if (uneven(k)) return sz(q.h); const centred = /center|space|end/.test(s2.justifyContent + s2.alignItems); const b = inner(k); if (!stretched(k) && (b.h - need(k) > 1.5 || centred && items.length && Math.max(0, ...items.filter(i => !absItem(i)).map(i => i.rect(k).h)) < b.h - 3 && !/column/.test(s2.flexDirection) && !/wrap/.test(s2.flexWrap))) return sz(q.h); return sz(0); };
  resp(set, "min_height", mh, v => v.size === 0);
  if (ctx) place(set, k => m(id, k), ctx, true, id);
  if (!els.length && !boxed(id) && m(id, "d").h < 2 && !m(id, "d").before && !m(id, "d").after) { stats.containers--; return null; }
  return { id: uid("c" + id), elType: "container", isInner: !!(ctx && !ctx.root), settings: finish(set, id, true), elements: els };
}
function column(id, items, inner, set) {
  resp(set, "flex_direction", () => "column"); set.flex_align_items = "stretch"; const out = []; const lines = [];
  // Inline-level neighbours that share a line become a wrapping row.
  for (const it of items) { const inl = it.loose || inlineLevel(it.el) && !absItem(it), last = lines[lines.length - 1]; if (inl && last && last.inl) last.items.push(it); else lines.push({ inl, items: [it] }); }
  const edge = {}; for (const k of BP) edge[k] = inner(k).y; const edgeOf = snap => k => snap[k];
  const bump = (r, skip) => { for (const k of BP) { const q = r(k); if (!skip && q && q.h > 0) edge[k] = q.y + q.h; } };
  for (const l of lines) {
    if (!l.inl || l.items.length === 1) { const it = l.items[0], ctx = { mode: "column", box: inner, edge: edgeOf({ ...edge }) }; const e = it.loose ? looseText(it, id, ctx, id + "t" + out.length) : build(it.el, ctx); if (e) { if (!it.loose && inlineLevel(it.el) && e.widgetType && !e.settings._flex_align_self) e.settings._flex_align_self = { center: "center", right: "flex-end" }[align(st(id).textAlign)] || "flex-start"; out.push(e); } bump(it.rect, absItem(it)); continue; }
    const rect = k => { const q = l.items.map(i => i.rect(k)).filter(r => r.h > 0); if (!q.length) return { x: 0, y: 0, w: 0, h: 0 }; const y = Math.min(...q.map(r => r.y)); return { x: inner(k).x, y, w: inner(k).w, h: Math.max(...q.map(r => r.y + r.h)) - y }; };
    const gap = k => { const q = l.items.map(i => (i.ink || i.rect)(k)).filter(r => r.h > 0); let c = 0, r = 0; for (let i = 1; i < q.length; i++) { if (q[i].x > q[i - 1].x && q[i].y < q[i - 1].y + q[i - 1].h) c = Math.max(c, q[i].x - q[i - 1].x - q[i - 1].w); else r = Math.max(r, q[i].y - q[i - 1].y - q[i - 1].h); } return { column: String(r1(Math.max(0, c))), row: String(r1(Math.max(0, r))), isLinked: false, unit: "px", size: r1(Math.max(0, c)) }; };
    const row = { content_width: "full", _title: "Row", flex_direction: "row", flex_wrap: "wrap", flex_align_items: "center", padding: box([0, 0, 0, 0]) }; resp(row, "flex_gap", gap); resp(row, "flex_justify_content", k => ({ center: "center", right: "flex-end" })[align(st(id, k).textAlign)] || "flex-start"); resp(row, "padding", k => { const f = l.items.map(i => (i.ink || i.rect)(k)).filter(r => r.h > 0)[0], a = align(st(id, k).textAlign); return box([0, 0, 0, f && a === "left" ? Math.max(0, r1(f.x - inner(k).x)) : 0]); });
    const ctx = { mode: "row", synthetic: true, box: inner, dir: () => "row" }, kids = l.items.map((it, i) => it.loose ? looseText(it, id, ctx, id + "l" + lines.indexOf(l) + "t" + i) : build(it.el, ctx)).filter(Boolean);
    place(row, rect, { mode: "column", box: inner, edge: edgeOf({ ...edge }) }, true); stats.containers++; out.push({ id: uid("r" + id + "-" + lines.indexOf(l)), elType: "container", isInner: true, settings: row, elements: kids }); bump(rect);
  }
  // A last child's bottom margin still takes up room inside grids, flex items and padded boxes.
  const tail = items.filter(i => !absItem(i)).pop(), lastEl = out[out.length - 1];
  if (tail && tail.el !== undefined && lastEl) { const key = lastEl.elType === "container" ? "margin" : "_margin"; let prev = lastEl.settings[key];
    for (const k of BP) { const cur = lastEl.settings[key + SUF[k]] || prev || box([0, 0, 0, 0]); prev = cur; if (!M[k][tail.el].vis) continue; const b = inner(k), mb = px(st(tail.el, k).marginBottom), left = b.y + b.h - edge[k]; if (mb > 0 && left >= mb - 1) lastEl.settings[key + SUF[k]] = { ...cur, bottom: String(r1(mb)), isLinked: false }; else if (k !== "d" && lastEl.settings[key] && !lastEl.settings[key + SUF[k]]) lastEl.settings[key + SUF[k]] = { ...cur, bottom: "0", isLinked: false }; } }
  return out;
}

// ---------------------------------------------------------------- assemble
for (const h of hoverCss.values()) { hoverIds.add(h.on); hoverIds.add(h.el); }
const rootEl = container(rootId, null); let content = rootEl.elements; const rs = st(rootId);
const rootPlain = !boxed(rootId) && sides(rs, "padding").every(x => x === 0) && !/flex|grid/.test(rs.display);
if (!rootPlain && SELECT !== "body") content = [rootEl];
for (const e of content) { if (e.elType === "widget") continue; e.isInner = false; } content = content.map((e, i) => e.elType === "widget" ? { id: uid("wrap" + i), elType: "container", isInner: false, settings: { content_width: "full", padding: box([0, 0, 0, 0]) }, elements: [e] } : e);
const SELFIX = { heading: " .elementor-heading-title", button: " .elementor-button", image: " img" }, typeOf = {}; (function w(l) { for (const e of l) { typeOf[e.id] = e.widgetType || "container"; w(e.elements); } })(content);
for (const h of hoverCss.values()) { const t = typeOf[uid("w" + h.el)] || typeOf[uid("c" + h.el)]; if (!t || !(typeOf[uid("w" + h.on)] || typeOf[uid("c" + h.on)])) continue; const inner = /(^|;)\s*color:/.test(h.css) || t === "image" || t === "button" ? SELFIX[t] || "" : ""; css.push({ id: h.el, text: `.${cls(h.on)}:hover${h.on === h.el ? "" : " ." + cls(h.el)}${inner}{${h.css}}` }); css.push({ id: h.el, text: `.${cls(h.el)}${inner}{transition:all .25s ease}` }); }
const bodyBg = info.bodyBg.find(c => !clear(c)), base = []; if (bodyBg) base.push(`body{background-color:${hex(bodyBg)}}`);
const extras = [...new Set([...base, ...css.map(c => c.text)])]; if (extras.length) content.push({ id: uid("extras"), elType: "container", isInner: false, settings: { content_width: "full", _title: "Design extras (CSS)", padding: box([0, 0, 0, 0]), min_height: sz(0) }, elements: [{ id: uid("extrasw"), elType: "widget", widgetType: "html", settings: { html: `<style>\n${extras.join("\n")}\n</style>`, _title: "Design extras" }, elements: [] }] });
if (hov.blocked) warn("cross-origin-css", "A stylesheet from another domain could not be read, so its hover styles are missing."); if (info.anim) warn("animation", "Keyframe animations are not converted. Add Elementor entrance animations where you want motion."); for (const e of info.errors) warn("script-error", "The design itself logs a script error: " + e);
if (stats.html) warn("html-widgets", `${stats.html} block(s) could not be native widgets.`);
const top = o => Object.entries(o).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([value, uses]) => ({ value, uses }));
const total = stats.native + stats.html, report = { source: input, title: info.title, nativePercent: total ? Math.round(stats.native / total * 1000) / 10 : 0, ...stats, extraCssRules: extras.length, fonts: top(fonts), colors: top(colors), assets: [...assets], warnings: [...warnings.values()] };
mkdirSync(OUT, { recursive: true });
writeFileSync(join(OUT, "template.json"), JSON.stringify({ version: "0.4", title: info.title || "Converted page", type: "page", page_settings: { hide_title: "yes", template: "elementor_canvas" }, content }));
writeFileSync(join(OUT, "report.json"), JSON.stringify(report, null, 2)); writeFileSync(join(OUT, "source.json"), JSON.stringify({ input: toUrl(input), select: SELECT, widths: WIDTHS }));
console.log(`${report.nativePercent}% native widgets (${stats.native} native, ${stats.html} HTML, ${stats.icons} inline icons) in ${stats.containers} containers; ${extras.length} extra CSS rules`);
for (const w of report.warnings) console.log(`  ! ${w.message}${w.count > 1 ? ` (x${w.count})` : ""}`);
console.log(`Written: ${join(OUT, "template.json")}`);
