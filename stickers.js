/* VINYL WORKS — customer-facing custom sticker estimator.
   Sell prices only (Dec 18, 2026 CAD list). No tax. No internal costs. */
(function (root) {
  const TIERS = [10, 25, 50, 100, 250, 500];
  const PACK = {
    2: [25, 30, 45, 60, 125, 245],
    3: [25, 40, 60, 105, 265, 525],
    4: [30, 50, 85, 165, 415, 825],
    5: [35, 65, 130, 255, 635, 1270]
  };
  const STD = [2, 3, 4, 5];
  const ORDER_MIN = 25;
  const EXTRA_DESIGN = 5;
  const AREA_RATE = 0.10;
  const AREA_MIN = 5;
  const MAX_SHORT = 24;
  const MAX_LONG = 48;
  const CARD_W = 3.370;
  const CARD_H = 2.125;

  const money = n => "$" + (Math.round((+n || 0) * 100) / 100).toFixed(2);
  const moneyShort = n => {
    const v = Math.round((+n || 0) * 100) / 100;
    return "$" + (Number.isInteger(v) ? String(v) : v.toFixed(2));
  };
  const r2 = n => Math.round((+n || 0) * 100) / 100;
  const clamp = (n, a, b) => Math.min(b, Math.max(a, n));

  function roundSize(w, h) {
    w = +w || 0; h = +h || 0;
    if (!(w > 0 && h > 0)) return { ok: false };
    const long = Math.max(w, h), short = Math.min(w, h);
    if (long > MAX_LONG + 1e-9 || short > MAX_SHORT + 1e-9) {
      return { ok: false, error: "Max size is 24\" × 48\"." };
    }
    if (w > 5 + 1e-9 || h > 5 + 1e-9) {
      return { ok: true, mode: "area", billed: null, w, h, long, sqin: w * h };
    }
    let billed = 5;
    for (const s of STD) { if (long <= s + 1e-9) { billed = s; break; } }
    return { ok: true, mode: "std", billed, w, h, long, rounded: Math.abs(long - billed) > 1e-9 };
  }

  function unitForTier(size, idx) {
    return PACK[size][idx] / TIERS[idx];
  }

  function stdLine(size, qty) {
    qty = Math.max(1, Math.floor(+qty || 0));
    const pack = PACK[size];
    const baseUnit = unitForTier(size, 0);
    let total, unit, tierQty, tierIdx;

    const exact = TIERS.indexOf(qty);
    if (exact >= 0) {
      total = pack[exact];
      unit = total / qty;
      tierQty = qty;
      tierIdx = exact;
    } else if (qty < TIERS[0]) {
      unit = baseUnit;
      total = unit * qty;
      total = Math.min(total, pack[0]);
      unit = total / qty;
      tierQty = TIERS[0];
      tierIdx = 0;
    } else if (qty > TIERS[TIERS.length - 1]) {
      tierIdx = TIERS.length - 1;
      tierQty = TIERS[tierIdx];
      unit = unitForTier(size, tierIdx);
      total = unit * qty;
    } else {
      tierIdx = 0;
      for (let i = 0; i < TIERS.length; i++) if (TIERS[i] <= qty) tierIdx = i;
      tierQty = TIERS[tierIdx];
      unit = unitForTier(size, tierIdx);
      total = unit * qty;
      const next = tierIdx + 1;
      if (next < TIERS.length) total = Math.min(total, pack[next]);
      unit = total / qty;
    }

    const save = baseUnit > 0 ? Math.max(0, (baseUnit - unit) / baseUnit) : 0;
    return {
      qty, unit: r2(unit), total: r2(total), tierQty, tierIdx,
      baseUnit: r2(baseUnit), savePct: Math.round(save * 1000) / 10,
      mode: "std", billed: size
    };
  }

  function areaLine(w, h, qty) {
    qty = Math.max(1, Math.floor(+qty || 0));
    const raw = w * h * AREA_RATE;
    const unit = Math.max(AREA_MIN, raw);
    return {
      qty, unit: r2(unit), total: r2(unit * qty),
      rawUnit: r2(raw), minApplied: raw < AREA_MIN - 1e-9,
      mode: "area", billed: null, sqin: r2(w * h),
      baseUnit: r2(unit), savePct: 0, tierQty: null
    };
  }

  function priceDesign(d) {
    const size = roundSize(d.w, d.h);
    if (!size.ok) return { ok: false, error: size.error || "Enter a size." };
    const qty = Math.max(1, Math.floor(+d.qty || 0));
    const line = size.mode === "area" ? areaLine(size.w, size.h, qty) : stdLine(size.billed, qty);
    return { ok: true, size, ...line, w: size.w, h: size.h };
  }

  function priceOrder(designs, fulfill) {
    const lines = (designs || []).map(priceDesign);
    const ready = lines.filter(x => x.ok);
    const sub = ready.reduce((s, x) => s + x.total, 0);
    const extraN = Math.max(0, ready.length - 1);
    const extra = extraN * EXTRA_DESIGN;
    const beforeMin = sub + extra;
    const minApplied = ready.length > 0 && beforeMin < ORDER_MIN;
    const total = ready.length ? Math.max(ORDER_MIN, beforeMin) : 0;
    return {
      lines, ready: ready.length, sub: r2(sub), extraN, extra,
      beforeMin: r2(beforeMin), minApplied, total: r2(total),
      fulfill: fulfill === "delivery" ? "delivery" : "pickup"
    };
  }

  function tierTable(size) {
    const pack = PACK[size];
    if (!pack) return [];
    const base = unitForTier(size, 0);
    return TIERS.map((q, i) => {
      const unit = pack[i] / q;
      const save = base > 0 ? Math.max(0, (base - unit) / base) : 0;
      return { qty: q, pack: pack[i], unit: r2(unit), savePct: Math.round(save * 1000) / 10 };
    });
  }

  function dpiInfo(natW, natH, wIn, hIn) {
    if (!(natW > 0 && natH > 0 && wIn > 0 && hIn > 0)) return null;
    const dpi = Math.min(natW / wIn, natH / hIn);
    let level = "low", label = "Low resolution";
    if (dpi >= 300) { level = "crisp"; label = "Crisp print"; }
    else if (dpi >= 150) { level = "good"; label = "Good quality"; }
    return { dpi: Math.round(dpi), level, label };
  }

  function dimsFromLongest(natW, natH, longest) {
    longest = +longest || 0;
    if (!(natW > 0 && natH > 0 && longest > 0)) return { w: longest, h: longest };
    if (natW >= natH) return { w: longest, h: r2(longest * natH / natW) };
    return { h: longest, w: r2(longest * natW / natH) };
  }

  const api = {
    TIERS, PACK, STD, ORDER_MIN, EXTRA_DESIGN, AREA_RATE, AREA_MIN,
    MAX_SHORT, MAX_LONG, CARD_W, CARD_H,
    money, moneyShort, roundSize, priceDesign, priceOrder, tierTable,
    dpiInfo, dimsFromLongest, stdLine, areaLine
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.StickerMath = api;

  if (typeof document === "undefined") return;

  const $ = id => document.getElementById(id);
  const esc = s => String(s == null ? "" : s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

  let designs = [];
  let fulfill = "pickup";
  let showCard = true;
  let uid = 1;
  let dragDepth = 0;

  function blankDesign() {
    return {
      id: "d" + (uid++),
      name: "",
      src: "",
      natW: 0, natH: 0,
      sizeMode: 3,
      custom: false,
      w: 3, h: 3,
      qty: 25,
      err: ""
    };
  }

  function applyStandard(d, inches) {
    d.custom = false;
    d.sizeMode = inches;
    const dim = d.natW ? api.dimsFromLongest(d.natW, d.natH, inches) : { w: inches, h: inches };
    d.w = dim.w; d.h = dim.h;
  }

  function currentDesign(id) { return designs.find(x => x.id === id); }

  function isPngNameOrType(file) {
    const name = String(file && file.name || "").toLowerCase();
    const type = String(file && file.type || "").toLowerCase();
    if (type && type !== "image/png") return false;
    if (type === "image/png") return true;
    return name.endsWith(".png");
  }

  function readPng(file) {
    return new Promise((resolve, reject) => {
      if (!file) return reject(new Error("No file selected."));
      if (!isPngNameOrType(file)) {
        return reject(new Error("Please upload a PNG file. Custom stickers need a high-resolution PNG — with a transparent background if you want a die-cut outline. JPG, WEBP, HEIC, and other formats are not accepted."));
      }
      const reader = new FileReader();
      reader.onerror = () => reject(new Error("Could not read that file. Please try another PNG."));
      reader.onload = () => {
        const buf = new Uint8Array(reader.result);
        const png = buf.length >= 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
        if (!png) {
          return reject(new Error("That file is not a real PNG. Please export a high-resolution PNG (transparent background if die-cut) and try again."));
        }
        const blob = new Blob([buf], { type: "image/png" });
        const url = URL.createObjectURL(blob);
        const img = new Image();
        img.onload = () => resolve({ name: file.name || "design.png", url, natW: img.naturalWidth, natH: img.naturalHeight });
        img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("Could not open that PNG. Please try a different high-resolution file.")); };
        img.src = url;
      };
      reader.readAsArrayBuffer(file);
    });
  }

  function setDesignFile(d, file) {
    d.err = "";
    readPng(file).then(info => {
      if (d.src) URL.revokeObjectURL(d.src);
      d.name = info.name; d.src = info.url; d.natW = info.natW; d.natH = info.natH;
      if (!d.custom) applyStandard(d, d.sizeMode || 3);
      else {
        const long = Math.max(d.w, d.h) || 3;
        const dim = api.dimsFromLongest(d.natW, d.natH, long);
        if (!(d.w > 0 && d.h > 0)) { d.w = dim.w; d.h = dim.h; }
      }
      draw();
    }).catch(err => { d.err = err.message; draw(); });
  }

  function previewScale(d, stageW) {
    const w = Math.max(+d.w || 0, 0.25), h = Math.max(+d.h || 0, 0.25);
    const stacked = stageW < 520;
    const maxH = stacked ? 240 : 300;
    let maxW = Math.max(140, stageW - 56);
    if (!stacked && showCard) maxW = Math.max(120, stageW - 56 - CARD_W * 40);
    const fit = (ww, hh) => {
      let ppi = Math.min(maxW / ww, maxH / hh, 64);
      if (!stacked && showCard) ppi = Math.min(ppi, (stageW - 64) / (ww + CARD_W + 0.45));
      if (stacked && showCard) ppi = Math.min(ppi, maxW / Math.max(ww, CARD_W));
      return ppi;
    };
    // Keep 2/3/4/5" proportional to each other; only shrink further if this design is larger.
    let ppi = fit(5, 5);
    ppi = Math.min(ppi, fit(w, h));
    return Math.max(12, ppi);
  }

  function dpiBadge(d) {
    if (!d.src) return "";
    const info = api.dpiInfo(d.natW, d.natH, d.w, d.h);
    if (!info) return "";
    if (info.level === "crisp") {
      return `<div class="st-dpi crisp">● ${info.label} · ${info.dpi} DPI at ${fmtIn(d.w)} × ${fmtIn(d.h)}</div>`;
    }
    if (info.level === "good") {
      return `<div class="st-dpi good">● ${info.label} · ${info.dpi} DPI — 300 DPI is ideal for print. Fine for most stickers at this size.</div>`;
    }
    return `<div class="st-dpi low">● ${info.label} · ${info.dpi} DPI at this size. Please upload a higher-resolution PNG so the sticker stays sharp.</div>`;
  }

  function fmtIn(n) {
    const v = Math.round((+n || 0) * 100) / 100;
    return (Number.isInteger(v) ? String(v) : v.toFixed(2).replace(/0$/, "").replace(/\.$/, "")) + '"';
  }

  function priceNote(p) {
    if (!p.ok) return p.error || "";
    if (p.mode === "area") {
      return `${fmtIn(p.w)} × ${fmtIn(p.h)} · ${p.sqin.toFixed(2)} sq in × $0.10` +
        (p.minApplied ? ` · $${AREA_MIN.toFixed(2)} minimum per sticker` : "");
    }
    if (p.size.rounded) return `Priced as ${p.billed}" (odd sizes up to 5" round up to the next standard size).`;
    return `Standard ${p.billed}" size.`;
  }

  function tierButtons(d, p) {
    const billed = p.ok && p.mode === "std" ? p.billed : null;
    if (!billed) {
      return `<div class="hint">Sizes over 5" are $${AREA_RATE.toFixed(2)} per sq in, with a $${AREA_MIN.toFixed(2)} minimum per sticker. Quantity still updates the line total.</div>`;
    }
    const rows = api.tierTable(billed);
    return `<div class="st-tiers">${rows.map(t => {
      const on = +d.qty === t.qty ? " on" : "";
      const save = t.savePct > 0 ? `<small>save ${t.savePct}%</small>` : `<small>base rate</small>`;
      return `<button type="button" class="st-tier${on}" onclick="stQty('${d.id}',${t.qty})"><b>${t.qty}</b><span>${money(t.unit)}/ea</span>${save}<em>${moneyShort(t.pack)}</em></button>`;
    }).join("")}</div>
    <div class="hint">The more you add, the better the per-sticker price. Savings are vs. the 10-pack rate.</div>`;
  }

  function designCard(d, i) {
    const p = api.priceDesign(d);
    const stageId = "st_stage_" + d.id;
    return `<div class="card st-design" data-id="${d.id}">
      <div class="st-head"><b>DESIGN ${i + 1}</b>${designs.length > 1 ? `<button type="button" class="rm" onclick="stRemove('${d.id}')">Remove</button>` : ""}</div>
      <div class="st-drop" id="st_drop_${d.id}" ondragenter="stDrag(event,'${d.id}',1)" ondragover="stDrag(event,'${d.id}',1)" ondragleave="stDrag(event,'${d.id}',0)" ondrop="stDrop(event,'${d.id}')">
        <input type="file" accept="image/png,.png" hidden id="st_file_${d.id}" onchange="stFile('${d.id}',this)">
        <button type="button" class="sec st-up" onclick="document.getElementById('st_file_${d.id}').click()">${d.src ? "Replace PNG" : "Upload PNG"}</button>
        <div class="hint">PNG only · high-resolution · transparent background if die-cut</div>
        ${d.name ? `<div class="st-fn">${esc(d.name)} · ${d.natW}×${d.natH}px</div>` : ""}
        ${d.err ? `<div class="st-err">${esc(d.err)}</div>` : ""}
      </div>
      <div class="st-stage" id="${stageId}"></div>
      ${dpiBadge(d)}
      <label>Size</label>
      <div class="chip st-sizes">
        ${STD.map(s => `<button type="button" class="${!d.custom && d.sizeMode === s ? "on" : ""}" onclick="stSize('${d.id}',${s})">${s}"</button>`).join("")}
        <button type="button" class="${d.custom ? "on" : ""}" onclick="stCustom('${d.id}')">Custom</button>
      </div>
      ${d.custom ? `<div class="row" style="grid-template-columns:1fr 1fr;margin-top:8px">
        <div><label>Width"</label><input id="st_w_${d.id}" type="number" inputmode="decimal" min="0.25" max="48" step="0.1" value="${d.w}" oninput="stWH('${d.id}','w',this.value)"></div>
        <div><label>Height"</label><input id="st_h_${d.id}" type="number" inputmode="decimal" min="0.25" max="48" step="0.1" value="${d.h}" oninput="stWH('${d.id}','h',this.value)"></div>
      </div><div class="hint">Custom width × height in inches, up to 24" × 48".</div>` : `<div class="hint">Longest side ${d.sizeMode}". The other side follows your PNG aspect ratio.</div>`}
      <div class="st-meas">${fmtIn(d.w)} × ${fmtIn(d.h)}</div>
      <label>Quantity</label>
      <div id="st_tiers_${d.id}">${tierButtons(d, p)}</div>
      <div class="row" style="grid-template-columns:1fr 1fr;margin-top:8px">
        <div><label>Custom qty</label><input id="st_q_${d.id}" type="number" inputmode="numeric" min="1" step="1" value="${d.qty}" oninput="stQty('${d.id}',this.value)" onblur="stQtyBlur('${d.id}',this)"></div>
        <div class="st-live">${p.ok ? `<div class="mut">Price for one sticker</div><div class="st-each">${money(p.unit)}</div><div class="mut">Line subtotal · ${p.qty} pcs</div><div class="st-line">${money(p.total)}</div>` : `<div class="st-err">${esc(p.error || "Enter a size")}</div>`}</div>
      </div>
      <div class="hint" id="st_note_${d.id}">${p.ok ? `${esc(priceNote(p))}${p.savePct > 0 ? ` · ${p.savePct}% better per sticker than the 10-pack rate.` : ""}` : ""}</div>
    </div>`;
  }

  function paintStage(d) {
    const el = $("st_stage_" + d.id);
    if (!el) return;
    const ppi = previewScale(d, el.clientWidth || 320);
    const sw = Math.max(8, (+d.w || 0) * ppi), sh = Math.max(8, (+d.h || 0) * ppi);
    const cw = CARD_W * ppi, ch = CARD_H * ppi;
    const inch = ppi;
    el.innerHTML = `<div class="st-board">
      <div class="st-preview-row">
        <div class="st-measure">
          <div class="st-ruler-v" style="height:${sh + 24}px"><span>${fmtIn(d.h)}</span></div>
          <div class="st-art-col">
            <div class="st-ruler-h" style="width:${sw}px"><span>${fmtIn(d.w)}</span></div>
            <div class="st-art" style="width:${sw}px;height:${sh}px">
              ${d.src ? `<img src="${d.src}" alt="Sticker preview">` : `<div class="st-ph">Upload a PNG<br>to preview size</div>`}
            </div>
          </div>
        </div>
        ${showCard ? `<div class="st-cardref" style="width:${cw}px;height:${ch}px" title="Credit card 3.37&quot; × 2.125&quot;"><span>card</span></div>` : ""}
      </div>
      <div class="st-scalebar"><i style="width:${inch}px"></i><span>1 inch · card is 3.37" × 2.125"</span></div>
    </div>`;
  }

  function summaryHtml(order) {
    if (!order.ready) return `<div class="line">Upload a PNG and pick a size to see your estimate.</div>`;
    let h = order.lines.map((p, i) => {
      if (!p.ok) return "";
      const d = designs[i];
      return `<div class="line"><span>${esc(d.name || "Design " + (i + 1))} · ${fmtIn(p.w)} × ${fmtIn(p.h)} · ${p.qty} × ${money(p.unit)}</span><span>${money(p.total)}</span></div>`;
    }).join("");
    if (order.extraN) h += `<div class="line"><span>Extra designs (${order.extraN} × ${money(EXTRA_DESIGN)})</span><span>${money(order.extra)}</span></div>`;
    if (order.minApplied) h += `<div class="line"><span>$25 minimum order</span><span>${money(ORDER_MIN)}</span></div>`;
    h += `<div class="line"><span>${fulfill === "delivery" ? "Delivery · ~5 business days" : "Local pickup · Pierrefonds / Montréal"}</span><span>${fulfill === "delivery" ? "Quoted" : "Free"}</span></div>`;
    if (fulfill === "delivery") h += `<div class="hint">Exact shipping cost is confirmed on the final quote.</div>`;
    h += `<div class="line" style="margin-top:8px;font-size:18px"><b>Estimated total</b><b>${money(order.total)}</b></div>`;
    h += `<div class="hint">CAD · no GST/QST (small supplier). This is an estimate, not a final invoice.</div>`;
    return h;
  }

  function estimateText(order) {
    const lines = ["FORGED GRAPHIC DESIGN – Custom Sticker Estimate", ""];
    designs.forEach((d, i) => {
      const p = order.lines[i];
      if (!p || !p.ok) return;
      lines.push(`Design ${i + 1}: ${d.name || "(PNG)"}`);
      lines.push(`  Size: ${fmtIn(p.w)} × ${fmtIn(p.h)}${p.mode === "std" ? ` (priced as ${p.billed}")` : ` (${p.sqin.toFixed(2)} sq in)`}`);
      lines.push(`  Qty: ${p.qty}`);
      lines.push(`  Price: ${money(p.unit)} each · ${money(p.total)}`);
      lines.push("");
    });
    if (order.extraN) lines.push(`Extra designs: ${order.extraN} × ${money(EXTRA_DESIGN)} = ${money(order.extra)}`);
    if (order.minApplied) lines.push("Minimum order: $25.00");
    lines.push(fulfill === "delivery"
      ? "Delivery: estimated ~5 business days (exact shipping cost confirmed on the final quote)"
      : "Pickup: Local pickup (Pierrefonds / Montréal) — Free");
    lines.push("");
    lines.push(`Estimated total: ${money(order.total)} CAD (no GST/QST)`);
    lines.push("Minimum order $25. Full-colour printed, laminated, contour-cut vinyl stickers.");
    return lines.join("\n");
  }

  function copyText(t) {
    const done = () => alert("Sticker estimate copied ✅");
    if (navigator.clipboard) navigator.clipboard.writeText(t).then(done, () => fb(t));
    else fb(t);
    function fb(s) {
      const a = document.createElement("textarea");
      a.value = s; document.body.appendChild(a); a.select(); document.execCommand("copy"); a.remove(); done();
    }
  }

  function draw() {
    const host = $("st_designs");
    if (!host) return;
    if (!designs.length) designs = [blankDesign()];
    host.innerHTML = designs.map(designCard).join("");
    designs.forEach(paintStage);
    const order = api.priceOrder(designs, fulfill);
    if ($("st_sum")) $("st_sum").innerHTML = summaryHtml(order);
    if ($("st_pick")) $("st_pick").className = fulfill === "pickup" ? "on" : "";
    if ($("st_del")) $("st_del").className = fulfill === "delivery" ? "on" : "";
    if ($("st_cardtog")) $("st_cardtog").className = showCard ? "on" : "";
    if ($("ST") && $("ST").style.display !== "none") stickerBar(true);
  }

  function stickerBar(on) {
    const barBtn = document.querySelector(".bar .copy");
    const tot = $("total");
    if (!barBtn || !tot) return;
    if (on) {
      const order = api.priceOrder(designs, fulfill);
      tot.textContent = api.money(order.total).replace(/\.00$/, "");
      barBtn.textContent = "Copy estimate";
      barBtn.onclick = () => window.stCopy();
    } else {
      barBtn.textContent = "Copy quote";
      barBtn.onclick = () => window.copyQuote && copyQuote();
    }
  }

  window.stickerShow = function () { draw(); };
  window.stickerBar = stickerBar;
  window.stAdd = function () { designs.push(blankDesign()); draw(); };
  window.stRemove = function (id) {
    const d = currentDesign(id);
    if (d && d.src) URL.revokeObjectURL(d.src);
    designs = designs.filter(x => x.id !== id);
    if (!designs.length) designs = [blankDesign()];
    draw();
  };
  window.stFile = function (id, input) {
    const d = currentDesign(id); if (!d) return;
    const f = input.files && input.files[0];
    input.value = "";
    if (f) setDesignFile(d, f);
  };
  window.stDrop = function (ev, id) {
    ev.preventDefault(); ev.stopPropagation();
    dragDepth = 0;
    const box = $("st_drop_" + id); if (box) box.classList.remove("drag");
    const d = currentDesign(id); if (!d) return;
    const f = ev.dataTransfer && ev.dataTransfer.files && ev.dataTransfer.files[0];
    if (f) setDesignFile(d, f);
  };
  window.stDrag = function (ev, id, on) {
    ev.preventDefault(); ev.stopPropagation();
    const box = $("st_drop_" + id); if (!box) return;
    if (ev.type === "dragenter") dragDepth++;
    if (ev.type === "dragleave") dragDepth = Math.max(0, dragDepth - 1);
    box.classList.toggle("drag", !!on || dragDepth > 0);
    if (ev.type === "drop") { dragDepth = 0; box.classList.remove("drag"); }
  };
  window.stSize = function (id, inches) {
    const d = currentDesign(id); if (!d) return;
    applyStandard(d, inches); draw();
  };
  window.stCustom = function (id) {
    const d = currentDesign(id); if (!d) return;
    d.custom = true; draw();
  };
  window.stWH = function (id, key, val) {
    const d = currentDesign(id); if (!d) return;
    d.custom = true;
    let n = parseFloat(val);
    if (!isFinite(n) || n <= 0) n = 0;
    d[key] = n;
    const size = api.roundSize(d.w, d.h);
    d.err = size.ok ? "" : (size.error || "");
    paintStage(d);
    const p = api.priceDesign(d);
    if ($("st_tiers_" + id)) $("st_tiers_" + id).innerHTML = tierButtons(d, p);
    if ($("st_note_" + id)) $("st_note_" + id).textContent = p.ok ? (priceNote(p) + (p.savePct > 0 ? ` · ${p.savePct}% better per sticker than the 10-pack rate.` : "")) : (p.error || "");
    const meas = document.querySelector('.st-design[data-id="' + id + '"] .st-meas');
    if (meas) meas.textContent = `${fmtIn(d.w)} × ${fmtIn(d.h)}`;
    const dpi = document.querySelector('.st-design[data-id="' + id + '"] .st-dpi');
    if (dpi) dpi.outerHTML = dpiBadge(d);
    else if (d.src) {
      const stage = $("st_stage_" + id);
      if (stage) stage.insertAdjacentHTML("afterend", dpiBadge(d));
    }
    refreshLive(d);
  };
  function refreshLive(d) {
    const card = document.querySelector('.st-design[data-id="' + d.id + '"]');
    const p = api.priceDesign(d);
    if (card) {
      card.querySelectorAll(".st-tier").forEach(btn => {
        const q = +(btn.querySelector("b") && btn.querySelector("b").textContent);
        btn.classList.toggle("on", q === +d.qty);
      });
      const live = card.querySelector(".st-live");
      if (live) live.innerHTML = p.ok ? `<div class="mut">Price for one sticker</div><div class="st-each">${money(p.unit)}</div><div class="mut">Line subtotal · ${p.qty} pcs</div><div class="st-line">${money(p.total)}</div>` : `<div class="st-err">${esc(p.error || "Enter a size")}</div>`;
    }
    const order = api.priceOrder(designs, fulfill);
    if ($("st_sum")) $("st_sum").innerHTML = summaryHtml(order);
    if ($("ST") && $("ST").style.display !== "none") stickerBar(true);
  }
  window.stQty = function (id, val) {
    const d = currentDesign(id); if (!d) return;
    d.qty = Math.max(1, Math.floor(+val || 1));
    const fromBtn = typeof val === "number";
    if (fromBtn) draw();
    else refreshLive(d);
  };
  window.stFulfill = function (v) { fulfill = v === "delivery" ? "delivery" : "pickup"; draw(); };
  window.stQtyBlur = function (id, input) {
    const d = currentDesign(id); if (!d) return;
    d.qty = Math.max(1, Math.floor(+((input && input.value) || d.qty) || 1));
    if (input) input.value = d.qty;
    refreshLive(d);
  };
  window.stCard = function () { showCard = !showCard; draw(); };
  window.stCopy = function () {
    const order = api.priceOrder(designs, fulfill);
    if (!order.ready) return alert("Add a size to copy an estimate.");
    copyText(estimateText(order));
  };

  window.addEventListener("resize", () => {
    if ($("ST") && $("ST").style.display !== "none") designs.forEach(paintStage);
  });

  designs = [blankDesign()];
  if ($("st_designs")) draw();
})(typeof window !== "undefined" ? window : globalThis);
