// Runs inside the page. tag() numbers every element once; measure() records geometry and computed style at the current width.
window.__h2e = (() => {
  const PROPS = ["display","position","top","left","zIndex","float","flexDirection","justifyContent","alignItems","alignSelf","flexWrap","flexGrow","flexShrink","order","columnGap","rowGap",
    "gridTemplateColumns","gridColumnStart","gridColumnEnd","gridRowStart","gridRowEnd","justifyItems",
    "paddingTop","paddingRight","paddingBottom","paddingLeft","marginTop","marginRight","marginBottom","marginLeft","minHeight","maxWidth",
    "borderTopWidth","borderRightWidth","borderBottomWidth","borderLeftWidth","borderTopStyle","borderRightStyle","borderBottomStyle","borderLeftStyle",
    "borderTopColor","borderRightColor","borderBottomColor","borderLeftColor","borderTopLeftRadius","borderTopRightRadius","borderBottomRightRadius","borderBottomLeftRadius",
    "backgroundColor","backgroundImage","backgroundSize","backgroundPosition","backgroundRepeat","backgroundAttachment","webkitBackgroundClip","webkitTextFillColor","boxShadow","opacity","transform","filter","backdropFilter","mixBlendMode","clipPath","overflowX","overflowY",
    "color","fontFamily","fontSize","fontWeight","fontStyle","lineHeight","letterSpacing","textTransform","textDecorationLine","textAlign","textShadow","whiteSpace","objectFit","objectPosition","direction"];
  const SKIP = new Set(["SCRIPT","STYLE","LINK","META","NOSCRIPT","TEMPLATE","HEAD","TITLE","BASE"]);
  const els = []; let n = 0;
  const num = el => +el.dataset.h2eId;
  function tag() {
    (function walk(el) { if (SKIP.has(el.tagName)) return; el.dataset.h2eId = n++; els.push(el);
      if (el.tagName !== "svg" && el.tagName !== "SELECT") for (const c of el.children) walk(c); })(document.body);
    return els.length;
  }
  const attrs = el => { const o = {}; for (const a of el.attributes) if (a.name !== "data-h2e-id") o[a.name] = a.value; return o; };
  const abs = u => { try { return new URL(u, document.baseURI).href; } catch { return u; } };
  const r2 = x => Math.round(x * 100) / 100;
  // Icons that point to a sprite sheet (<use href="#x">) get their shape copied in, because the sheet stays behind.
  const flat = el => { const c = el.cloneNode(true); for (const u of c.querySelectorAll("use")) { const ref = (u.getAttribute("href") || u.getAttribute("xlink:href") || ""), t = ref[0] === "#" && document.getElementById(ref.slice(1)); if (!t) continue; const g = document.createElementNS("http://www.w3.org/2000/svg", "g"); g.innerHTML = t.innerHTML; for (const a of ["fill","stroke","stroke-width","transform"]) { const v = u.getAttribute(a) || t.getAttribute(a); if (v) g.setAttribute(a, v); } if (!c.getAttribute("viewBox") && t.getAttribute("viewBox")) c.setAttribute("viewBox", t.getAttribute("viewBox")); u.replaceWith(g); } return c.outerHTML; };
  function structure() {
    return els.map(el => ({ id: num(el), tag: el.tagName.toLowerCase(), attrs: attrs(el), src: el.currentSrc || (el.src ? abs(el.src) : ""), href: el.tagName === "A" ? (el.getAttribute("href") || "") : "", nw: el.naturalWidth || 0,
      kids: [...el.childNodes].map(c => c.nodeType === 3 ? (c.data.trim() ? { text: c.data } : (c.data ? { space: 1 } : null)) : c.nodeType === 1 && c.dataset && c.dataset.h2eId !== undefined ? { el: num(c) } : null).filter(Boolean),
      svg: el.tagName.toLowerCase() === "svg" ? flat(el).replace(/ data-h2e-id="\d+"/g, "") : undefined }));
  }
  function pseudo(el, which) {
    const s = getComputedStyle(el, which); if (!s.content || s.content === "none" || s.content === "normal" || s.display === "none") return null;
    const keep = ["content","display","position","top","right","bottom","left","width","height","backgroundColor","backgroundImage","backgroundSize","color","fontSize","fontWeight","fontFamily","lineHeight","borderRadius","transform","opacity","zIndex","marginRight","marginLeft","marginTop","marginBottom","boxShadow","filter","pointerEvents"];
    const ref = getComputedStyle(el), o = {};
    for (const k of keep) { const v = s[k]; if (v && v !== "auto" && v !== "none" && v !== "normal" && !(["color","fontSize","fontWeight","fontFamily","lineHeight"].includes(k) && v === ref[k])) o[k] = v; }
    for (const side of ["Top","Right","Bottom","Left"]) if (parseFloat(s[`border${side}Width`])) o[`border${side}`] = `${s[`border${side}Width`]} ${s[`border${side}Style`]} ${s[`border${side}Color`]}`;
    return o;
  }
  // Rotated or scaled elements report their bounding box, so positions are read with transforms switched off.
  function measure() {
    const moved = els.map(el => getComputedStyle(el).transform), off = document.createElement("style"); off.textContent = "*{transform:none!important}"; document.head.append(off);
    const out = measureAll(); off.remove(); out.forEach((o, i) => { o.s.transform = moved[i]; }); return out;
  }
  function measureAll() {
    return els.map(el => {
      const s = getComputedStyle(el), r = el.getBoundingClientRect(), o = { x: r2(r.left + scrollX), y: r2(r.top + scrollY), w: r2(r.width), h: r2(r.height) };
      o.vis = s.display !== "none" && s.visibility !== "hidden" && (r.width > 0 && r.height > 0 || s.display === "contents" || el.children.length > 0) && !(el.parentElement && el.parentElement.closest("[data-h2e-gone]"));
      if (+s.opacity < .05 && /absolute|fixed/.test(s.position)) { o.vis = false; el.setAttribute("data-h2e-gone", ""); } // closed menus, chat panels, pop-ups
      else if (s.display === "none") el.setAttribute("data-h2e-gone", ""); else el.removeAttribute("data-h2e-gone");
      o.s = {}; for (const p of PROPS) o.s[p] = s[p];
      o.before = pseudo(el, "::before"); o.after = pseudo(el, "::after");
      // Runs of loose text get their own boxes, because they become widgets too.
      o.t = [...el.childNodes].filter(c => c.nodeType === 3 && c.data.trim()).map(c => { const g = document.createRange(); g.selectNodeContents(c); const b = g.getBoundingClientRect(); return { x: r2(b.left + scrollX), y: r2(b.top + scrollY), w: r2(b.width), h: r2(b.height) }; });
      return o;
    });
  }
  function hovers() {
    const out = [], known = new Set(els);
    const resolve = (css, el) => css.replace(/var\((--[\w-]+)(?:,([^()]*))?\)/g, (_, v, f) => getComputedStyle(el).getPropertyValue(v).trim() || f || "");
    const scan = rules => { for (const r of rules) {
      if (r.cssRules && !r.selectorText) { if (!r.media || matchMedia(r.media.mediaText).matches) scan(r.cssRules); continue; }
      if (!r.selectorText || !r.selectorText.includes(":hover")) continue;
      for (const sel of r.selectorText.split(/,(?![^(]*\))/)) {
        if (!sel.includes(":hover") || sel.includes("::")) continue;
        const clean = sel.replace(/:hover/g, ""); let hits; try { hits = document.querySelectorAll(clean); } catch { continue; }
        const head = sel.slice(0, sel.lastIndexOf(":hover")).replace(/:hover/g, "").trim(), own = !/[\s>+~]/.test(sel.slice(sel.lastIndexOf(":hover") + 6).trimEnd());
        for (const el of hits) { if (!known.has(el)) continue; const trig = own ? el : el.parentElement && el.parentElement.closest(head || "*"); if (trig && known.has(trig)) out.push({ on: num(trig), el: num(el), css: resolve(r.style.cssText, el) }); }
      } } };
    for (const s of document.styleSheets) { try { scan(s.cssRules); } catch { if (!/fonts\.googleapis\.com/.test(s.href || "")) out.blocked = true; } }
    return { rules: out, blocked: !!out.blocked };
  }
  return { tag, structure, measure, hovers, info: () => ({ title: document.title, lang: document.documentElement.lang, width: innerWidth, height: innerHeight, scrollW: document.documentElement.scrollWidth, bodyBg: [getComputedStyle(document.body).backgroundColor, getComputedStyle(document.documentElement).backgroundColor], anim: [...document.styleSheets].some(s => { try { return [...s.cssRules].some(r => r.type === 7); } catch { return false; } }) }) };
})();
