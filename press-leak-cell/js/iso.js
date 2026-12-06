// Live ISO 1219-1 circuit diagram generated from the valve list in data.js, plus the P&ID / control overview.
import { VALVES, ACTUATORS } from "./data.js";

const NS = "http://www.w3.org/2000/svg";
const C = { air: "#22d3ee", exh: "#c084fc", vent: "#5c5048", trap: "#fb923c", coil: "#facc15", on: "#4ade80", off: "#2e2824", sym: "#a39a92", txt: "#ddd4cc", dim: "#b3a89f", hi: "#facc15" };
export const ACT_INST = { gx: "cyl_x", gz: "cyl_z", gjaw: "gripper", clamp: "clampF", shA: "shA", shB: "shB", press: "press", seal: "seal", esc: "esc", ta: "t3", tb: "t3", fill: "bp1", vent: "bp1" };
const PITCH = 116, X0 = 330, VY = 330, AY = 120, W = X0 + VALVES.length * PITCH + 120, H = 460;
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;");
const T = (x, y, s, c = "t", a = "middle") => `<text x="${x}" y="${y}" class="${c}" text-anchor="${a}">${esc(s)}</text>`;

function valveSym(v, x) {
  const n = v.type === "C" ? 3 : 2, w = 30, h = 26, g = [];
  const sq = (i) => {
    const sx = i * w, kind = n === 3 ? ["a", "c", "b"][i] : ["b", "a"][i];   // left square = coil 14 position
    let inner;
    if (kind === "c") inner = `<path d="M${sx + 8},${h}v-8M${sx + 4},${h - 8}h8M${sx + 22},${h}v-8M${sx + 18},${h - 8}h8M${sx + 8},0v8M${sx + 4},8h8M${sx + 22},0v8M${sx + 18},8h8" class="sym"/>`;
    else if (kind === "b") inner = `<path d="M${sx + 15},${h}L${sx + 6},2M${sx + 24},2L${sx + 24},${h}" class="sym" marker-end="url(#ah)"/>`;
    else inner = `<path d="M${sx + 15},${h}L${sx + 24},2M${sx + 6},2L${sx + 6},${h}" class="sym" marker-end="url(#ah)"/>`;
    return `<g><rect x="${sx}" width="${w}" height="${h}" class="sq" data-sq="${kind}"/>${inner}</g>`;
  };
  for (let i = 0; i < n; i++) g.push(sq(i));
  const wtot = n * w;
  const coilL = `<g data-coil="${v.coils.c14 || ""}"><rect x="-14" y="6" width="12" height="14" class="coil"/><path d="M-14,20L-2,6" class="sym"/></g>`;
  const right = v.coils.c12 ? `<g data-coil="${v.coils.c12}"><rect x="${wtot + 2}" y="6" width="12" height="14" class="coil"/><path d="M${wtot + 2},20L${wtot + 14},6" class="sym"/></g>`
    : `<path d="M${wtot},13h4l2,-5 3,10 3,-10 3,10 2,-5h3" class="sym"/>`;
  return `<g transform="translate(${x - 15},${VY})"><g class="spool" data-v="${v.id}">${g.join("")}${coilL}${right}</g></g>`;
}
function actSym(k, a, x) {
  const tag = a.tag, y = AY;
  let body;
  if (k === "ta" || k === "tb" || k === "gjaw") body = `<rect x="-26" y="-14" width="52" height="28" class="act"/><path d="M-12,-14v-12h-8M12,-14v-12h8" class="sym" data-jaw="${k}"/>`;
  else body = `<rect x="-36" y="-12" width="72" height="24" class="act"/><g data-rod="${k}"><rect x="-30" y="-12" width="5" height="24" class="piston"/><path d="M-25,0H44" class="rod"/></g>`;
  const lab = a.title.split(":")[0];
  return `<g transform="translate(${x},${y})" data-inst="${ACT_INST[k]}" class="pick">${body}${T(0, -34, tag, "g")}${T(0, 30, lab.length > 24 ? lab.slice(0, 23) + "…" : lab, "d")}</g>`;
}

export function createIso(container, { onPick } = {}) {
  const parts = [];
  // supply: source, FRL -AZ1, dump valve -QM0, bus
  parts.push(`<g data-inst="frl" class="pick"><circle cx="40" cy="${VY + 70}" r="9" class="sym"/><path d="M36,${VY + 66}l8,4 -8,4z" fill="${C.sym}"/>
    <rect x="70" y="${VY + 52}" width="70" height="36" rx="3" class="box"/>${T(105, VY + 74, "-AZ1 FRL", "d")}</g>
    <g data-inst="dv" class="pick"><rect x="170" y="${VY + 52}" width="64" height="36" rx="3" class="box"/>${T(202, VY + 68, "-QM0", "g")}${T(202, VY + 81, "dump / soft start", "d")}</g>`);
  parts.push(`<path data-line="T00" d="M49,${VY + 70}H70M140,${VY + 70}H170" class="ln"/><path data-line="T01" d="M234,${VY + 70}H${X0 - 40}V${VY + 60}H${X0 + 5 * PITCH - 40}" class="ln"/>`);
  parts.push(`<path data-line="T01B" d="M${X0 + 5 * PITCH - 40},${VY + 60}H${X0 + VALVES.length * PITCH - 40}" class="ln"/>`);
  parts.push(`<g data-inst="vt" class="pick"><rect x="${X0 - 55}" y="${VY - 18}" width="${5 * PITCH}" height="96" rx="4" class="mf"/>${T(X0 - 48, VY + 92, "-QM0A manifold on the gantry beam (FabKit M1)", "d", "start")}</g>`);
  parts.push(`<g data-inst="mvB" class="pick"><rect x="${X0 + 5 * PITCH - 55}" y="${VY - 18}" width="${(VALVES.length - 5) * PITCH}" height="96" rx="4" class="mf"/>${T(X0 + 5 * PITCH - 48, VY + 92, "-QM0B manifold, 8 stations", "d", "start")}</g>`);
  VALVES.forEach((v, i) => {
    const x = X0 + i * PITCH;
    parts.push(`<g data-inst="${v.id}" class="pick">${valveSym(v, x)}${T(x, VY + 44, v.tag, "g")}${T(x, VY - 26, v.type === "C" ? "5/3 CC" : v.type === "D" ? "5/2 bistable" : v.type === "F" ? "5/2 as 3/2" : "5/2", "d")}</g>`);
    // feed from the bus (fill valve: from the 2 bar regulator)
    parts.push(`<path d="M${x},${VY + 26}V${VY + (v.id === "qm10" ? 46 : 60)}" class="ln" data-line="${v.id === "qm10" ? "T26" : i < 5 ? "T01" : "T01B"}"/>`);
    const a = ACTUATORS[v.act];
    if (a) {
      parts.push(actSym(v.act, a, x));
      const pA = v.act === "ta" || v.act === "tb" || v.act === "gjaw" ? v.out2 : v.out4, pB = pA === v.out4 ? v.out2 : v.out4;
      parts.push(`<path data-line="${pA}" d="M${x - 8},${VY}V${AY + 60}H${x - 24}V${AY + 12}" class="ln"/>${T(x - 12, VY - 6, pA, "p", "end")}`);
      if (pB) parts.push(`<path data-line="${pB}" d="M${x + 8},${VY}V${AY + 48}H${x + 24}V${AY + 12}" class="ln"/>${T(x + 12, VY - 6, pB, "p", "start")}`);
      const sens = Object.values(a.sensors);
      parts.push(`<g>${sens.map((s, j) => `<g data-sens="${s}"><rect x="${x - 30 + j * 32}" y="${AY + 26 + 30}" width="10" height="8" class="sens"/></g>${T(x - 18 + j * 32, AY + 33 + 30, s, "p", "start")}`).join("")}</g>`);
    }
  });
  // test circuit: regulator -AZ2 -> fill -QM10 -> test volume (press head) with -BP1; vent -QM11
  const xf = X0 + VALVES.findIndex((v) => v.id === "qm10") * PITCH, xv = xf + PITCH;
  parts.push(`<g data-inst="az2" class="pick"><rect x="${xf - 30}" y="${VY + 98}" width="60" height="22" rx="3" class="box"/>${T(xf, VY + 113, "-AZ2 2.0 bar", "d")}</g>
    <path data-line="T26" d="M${xf},${VY + 98}V${VY + 46}M${xf - 30},${VY + 109}H${xf - 60}V${VY + 60}" class="ln"/>
    <g data-inst="bp1" class="pick"><rect x="${xf + 10}" y="${AY - 20}" width="${PITCH - 20}" height="40" rx="6" class="act"/>${T(xf + PITCH / 2, AY - 4, "test volume", "d")}${T(xf + PITCH / 2, AY + 9, "(press head + housing)", "p")}
    <circle cx="${xf + PITCH / 2}" cy="${AY - 44}" r="11" class="sym"/>${T(xf + PITCH / 2, AY - 40, "P", "g")}${T(xf + PITCH / 2 + 16, AY - 41, "-BP1", "d", "start")}<text id="isoP" x="${xf + PITCH / 2}" y="${AY - 62}" class="o" text-anchor="middle"></text></g>
    <path d="M${xf + PITCH / 2},${AY - 33}V${AY - 20}" class="sym"/>
    <path data-line="T20" d="M${xf - 8},${VY}V${AY + 52}H${xf + 30}V${AY + 20}" class="ln"/><path data-line="T21" d="M${xv - 8},${VY}V${AY + 52}H${xv - 30}V${AY + 20}" class="ln"/>`);
  container.innerHTML = `<svg xmlns="${NS}" viewBox="0 0 ${W} ${H}" width="100%" height="100%" class="iso" preserveAspectRatio="xMidYMid meet">
  <style>.iso text{font-family:system-ui,sans-serif;pointer-events:none}.iso .t{fill:${C.txt};font-size:11px}.iso .d{fill:${C.dim};font-size:10px}.iso .p{fill:${C.dim};font-size:8.5px}
  .iso .g{fill:#f1ebe5;font-size:11.5px;font-weight:600}.iso .o{fill:#fbbf24;font-size:12px;font-weight:600}.iso .sym{fill:none;stroke:${C.sym};stroke-width:1.3}
  .iso .sq{fill:#151210;stroke:#6b5d52;stroke-width:1.3}.iso .sq.on{fill:#3a2a1a;stroke:#f1ebe5}.iso .coil{fill:${C.off};stroke:${C.sym}}.iso .coil.on{fill:${C.coil}}
  .iso .act{fill:#1d1916;stroke:${C.sym};stroke-width:1.4}.iso .piston{fill:${C.sym}}.iso .rod{stroke:${C.sym};stroke-width:3}.iso .sens{fill:${C.off};stroke:${C.dim}}.iso .sens.on{fill:${C.on}}
  .iso .ln{fill:none;stroke:${C.vent};stroke-width:2}.iso .box{fill:#1d1916;stroke:${C.sym}}.iso .mf{fill:none;stroke:#6b5d52;stroke-dasharray:5 4}.iso .pick{cursor:pointer}.iso .hl{filter:drop-shadow(0 0 4px ${C.hi})}</style>
  <defs><marker id="ah" viewBox="0 0 6 6" refX="5" refY="3" markerWidth="6" markerHeight="6" markerUnits="userSpaceOnUse" orient="auto"><path d="M0,0L6,3L0,6z" fill="${C.sym}"/></marker></defs>
  <rect width="${W}" height="${H}" fill="#151210"/><g id="vp">${parts.join("")}</g></svg>`;
  const svg = container.querySelector("svg");
  const lines = [...svg.querySelectorAll("[data-line]")], spools = [...svg.querySelectorAll(".spool")];
  const coils = [...svg.querySelectorAll("[data-coil]")], sens = [...svg.querySelectorAll("[data-sens]")], rods = [...svg.querySelectorAll("[data-rod]")];
  const pText = svg.querySelector("#isoP");
  let vb = [0, 0, W, H]; const apply = () => svg.setAttribute("viewBox", vb.map((n) => n.toFixed(1)).join(" "));
  svg.addEventListener("wheel", (e) => { e.preventDefault(); const r = svg.getBoundingClientRect(), k = e.deltaY > 0 ? 1.15 : 1 / 1.15;
    const mx = vb[0] + (e.clientX - r.left) / r.width * vb[2], my = vb[1] + (e.clientY - r.top) / r.height * vb[3];
    vb = [mx - (mx - vb[0]) * k, my - (my - vb[1]) * k, vb[2] * k, vb[3] * k]; apply(); }, { passive: false });
  let drag = null;
  svg.addEventListener("pointerdown", (e) => { drag = { x: e.clientX, y: e.clientY, vb: vb.slice(), moved: false }; });
  svg.addEventListener("pointermove", (e) => { if (!drag) return; const r = svg.getBoundingClientRect(); const dx = (e.clientX - drag.x) / r.width * vb[2], dy = (e.clientY - drag.y) / r.height * vb[3];
    if (Math.abs(e.clientX - drag.x) + Math.abs(e.clientY - drag.y) > 3) drag.moved = true; vb = [drag.vb[0] - dx, drag.vb[1] - dy, vb[2], vb[3]]; apply(); });
  svg.addEventListener("pointerup", (e) => { const d = drag; drag = null; if (d && !d.moved) { const g = e.target.closest("[data-inst],[data-line]"); if (g && onPick) onPick(g.dataset.inst || "line:" + g.dataset.line); } });
  return {
    update(st) {
      for (const l of lines) { const s = st.lines[l.dataset.line] || "vent"; l.style.stroke = C[s] || C.vent; l.style.strokeWidth = s === "vent" ? 1.6 : 2.4; }
      for (const sp of spools) {
        const v = VALVES.find((x) => x.id === sp.dataset.v), pos = st.spool[v.id], n = v.type === "C" ? 3 : 2;
        const idx = n === 3 ? { a: 0, c: 1, b: 2 }[pos] : pos === "b" ? 0 : 1;
        const shift = n === 3 ? (1 - idx) * 30 : (idx === 0 ? 0 : -30) + 15;
        sp.setAttribute("transform", `translate(${shift},0)`);
        sp.querySelectorAll(".sq").forEach((q) => q.classList.toggle("on", q.dataset.sq === pos));
      }
      for (const c of coils) c.querySelector("rect").classList.toggle("on", !!st.io(c.dataset.coil));
      for (const s of sens) s.querySelector("rect").classList.toggle("on", !!st.io(s.dataset.sens));
      for (const r of rods) { const x = st.act[r.dataset.rod] ?? 0; r.setAttribute("transform", `translate(${(x * 40).toFixed(1)},0)`); }
      if (pText) pText.textContent = `${st.pt.toFixed(3)} bar`;
    },
    highlight(inst) { svg.querySelectorAll(".hl").forEach((e) => e.classList.remove("hl")); if (inst) svg.querySelectorAll(`[data-inst="${inst}"]`).forEach((e) => e.classList.add("hl")); },
    fit() { vb = [0, 0, W, H]; apply(); },
  };
}

export function pidSvg() {
  const bx = (x, y, w, h, t, lines = [], cls = "b") => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="6" class="${cls}"/><text x="${x + 10}" y="${y + 20}" class="h2">${esc(t)}</text>${lines.map((l, i) => `<text x="${x + 10}" y="${y + 38 + i * 15}" class="d">${esc(l)}</text>`).join("")}`;
  const ar = (d, c = "#22d3ee") => `<path d="${d}" stroke="${c}" stroke-width="2" fill="none" marker-end="url(#pm)"/>`;
  const sig = (d) => ar(d, "#4ade80");
  return `<svg xmlns="${NS}" viewBox="0 0 1500 900" width="100%" style="display:block;background:#151210" class="pid">
  <style>.pid text{font-family:system-ui,sans-serif}.pid .h{fill:#f1ebe5;font-size:18px;font-weight:600}.pid .h2{fill:#f1ebe5;font-size:13px;font-weight:600}.pid .d{fill:#b3a89f;font-size:11.5px}.pid .b{fill:#1d1916;stroke:#a39a92}.pid .r{fill:#1d1916;stroke:#f0a050;stroke-dasharray:6 4}</style>
  <defs><marker id="pm" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="8" markerHeight="8" markerUnits="userSpaceOnUse" orient="auto"><path d="M0,0L8,4L0,8z" fill="context-stroke"/></marker></defs>
  <text x="30" y="40" class="h">Press-fit + leak-test cell - P&amp;ID / control overview</text>
  ${bx(30, 80, 150, 70, "-AZ1 FRL", ["filter, regulator 6 bar", "lockable shut-off"])}${bx(220, 80, 160, 70, "-QM0 dump valve", ["soft start, AIR_OK DI24", "coil Y_AIR DO13"])}
  ${ar("M180,115H220")}${ar("M380,105H430")}${ar("M380,125H430V300")}
  ${bx(430, 70, 300, 120, "-QM0A manifold (gantry beam)", ["QM1 X -> MM1 Ø32×200", "QM2 Z -> MM2 guided Ø20×75", "QM3 gantry gripper -> MM3", "QM4 clamps -> MM6 / MM7", "QM5 shuttle A -> MM4 Ø32×100"])}
  ${bx(430, 300, 300, 150, "-QM0B manifold (8 stations)", ["QM6 shuttle B -> MM5 Ø32×100", "QM7 5/3 CC press -> MM8 Ø50×50", "QM8 seal plug -> MM9 guided Ø20×25", "QM9 escapement -> MM10 guided Ø16×50", "QM10 fill / QM11 vent -> test volume", "QM12 / QM13 robot tools A / B"])}
  ${bx(800, 80, 260, 90, "Gantry (FabKit M1)", ["X_RET/X_EXT, Z_UP/Z_DOWN", "G_PART / G_OPEN", "magazine nest -BG7 PART_IN"])}
  ${bx(800, 200, 260, 110, "Fixture shuttle + press", ["SHA/SHB RET/EXT, CLAMPED/UNCLAMPED", "PRESS_UP / PRESS_HOME", "SEAL_RET / SEAL_FWD", "P1 gantry, P2 press, P3 robot"])}
  ${bx(800, 330, 260, 90, "Leak test", ["-AZ2 2.0 bar -> QM10 fill", "-BP1 0-10 bar 4-20 mA -> -KF2 AI0", "QM11 vent"])}
  ${bx(800, 440, 260, 70, "Bushing feed", ["escapement ESC_RET/ESC_EXT", "-BG13 BUSH_IN, -BG14 BUSH_MAG"])}
  ${ar("M730,130H800")}${ar("M730,330H800V260")}${ar("M730,390H800")}${ar("M730,420H780V470H800")}
  ${bx(1150, 120, 300, 260, "-KF1 PLC + -KF2 4 AI", ["3 sequences: gantry, fixture, escapement", "fixture = shared resource (mutex)", "DO R_RUN, R_INS_REQ, R_UNL_REQ,", "   R_RESULT_OK, R_MORE -> robot", "DI R_READY, R_INS_DONE, R_UNL_DONE,", "   R_ERROR <- robot", "AI0 test pressure, verdict dP < 8 mbar", "-BF3 light curtain LC_CLEAR, -SF1 E-stop", "-SF2 START / RESET, -PF1 stack light"])}
  ${bx(1150, 450, 300, 170, "-MR1 Epson T3 (integrated controller)", ["tool A gripper 16 (bushing), tool B gripper 20", "Out 8-11 -> QM12 / QM13 coils", "In 8-11 <- TA/TB part and open sensors", "Out 4 CAM_TRIG -> -BF2 upward camera", "In 12 / 13 <- CAM_OK / CAM_NG", "protective stop on LC_CLEAR off"])}
  ${sig("M1060,125H1150")}${sig("M1060,250H1150")}${sig("M1060,375H1150")}${sig("M1060,475H1100V300H1150")}
  ${sig("M1290,380V450")}${sig("M1310,450V380")}
  ${bx(30, 560, 700, 120, "Cycle (about 13 s)", ["gantry: nest -> fixture at P1 | clamp | shuttle A + B out: P1 -> P3 | robot: bushing in with tool A",
    "shuttle B back: P3 -> P2 | press home | seal | fill 0.4 s, settle 0.5 s, measure 1.0 s | vent, unseal, press up",
    "shuttle B out: P2 -> P3, unclamp | robot: tool B to the tray (OK) or the reject bin (NG) | shuttle back to P1",
    "in parallel: the gantry fetches the next housing, the robot the next bushing"], "r")}
  </svg>`;
}
