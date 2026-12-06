// Offline path planner for the T3: per target an elbow and a tool-yaw offset, per move up to two via points,
// chosen to maximise the minimum clearance of the coarse model in js/clearance.js. Writes js/routes.js.
// Usage: node tools/plan_paths.mjs   (takes a few minutes)
import { writeFileSync } from "node:fs";
const root = new URL("../js/", import.meta.url).href;
const kin = await import(root + "kin.js"), L = await import(root + "layout.js"), C = await import(root + "clearance.js"), S = await import(root + "sim.js");
const { T3, TOOL, ESCAPE, CAMERA, SHUTTLE, HOUSING, TRAY, BIN } = L;
const ELBS = [-1, 1];
const zSafeEnd = (tool) => T3.zSafe - TOOL.B.off[2];               // shaft-end height at travel
const P2 = [SHUTTLE.x, SHUTTLE.yP1 - 2 * SHUTTLE.step];
const targets = {
  bush: { p: [ESCAPE.x, ESCAPE.pickY, ESCAPE.z + TOOL.A.grip], tool: "A" },
  cam: { p: [CAMERA.x, CAMERA.y, CAMERA.lensZ + 0.030 + TOOL.A.grip], tool: "A" },
  ins: { p: [P2[0], P2[1], SHUTTLE.seat + HOUSING.h - 0.004 + TOOL.A.grip], tool: "A" },
  unl: { p: [P2[0], P2[1], SHUTTLE.seat + TOOL.B.grip], tool: "B" },
  bin: { p: [BIN.x, BIN.y, BIN.rim + 0.020 + TOOL.B.grip], tool: "B", limZ: BIN.rim + 0.03 },
};
for (let i = 0; i < 6; i++) targets["tray" + i] = { p: [...S.trayPocket(i), TRAY.seat + TOOL.B.grip], tool: "B" };
function qFor(t, yawOff, elb) {
  const yaw = S.yawFor(t.tool, t.p[0], t.p[1]) + yawOff;
  const o = TOOL[t.tool].off, c = Math.cos(yaw), s = Math.sin(yaw);
  const q = kin.ik([t.p[0] - (o[0] * c - o[1] * s), t.p[1] - (o[0] * s + o[1] * c), t.p[2] - o[2], yaw], elb);
  return q && kin.withinLimits(q, 1e-6) ? q : null;
}
const clr = (qs) => C.minClearance(qs).mm;
function vertical(q, zEnd) { const out = []; for (let k = 0; k <= 10; k++) { const v = q.slice(); v[2] = q[2] + (Math.min(0, zEnd - T3.zTop) - q[2]) * k / 10; out.push(v); } return out; }
function horiz(qa, qb) { const seg = kin.ptp(qa, qb, [0, 1, 3]); const out = []; for (let k = 0; k <= 40; k++) out.push(kin.evalSeg(seg, seg.T * k / 40)); return out; }
const atZ = (q, zEnd) => { const v = q.slice(); v[2] = Math.min(0, zEnd - T3.zTop); return v; };
// endpoint: descent / ascent at the target
const YAWS = [-90, -60, -30, 0, 30, 60, 90].map((d) => d * Math.PI / 180);
const best = {};
for (const [k, t] of Object.entries(targets)) {
  let bq = null, bc = -1, by = 0, be = 0, bw = "";
  for (const e of ELBS) for (const yo of YAWS) { const q = qFor(t, yo, e); if (!q) continue; const m = C.minClearance(vertical(q, zSafeEnd())); const c = m.mm; if (c > bc + 0.5) { bc = c; bq = q; by = yo; be = e; bw = m.where; } }
  best[k] = { q: bq, yaw: by, c: bc, e: be };
  console.log(k.padEnd(6), bq ? `elbow ${be} yawOff ${(by * 180 / Math.PI).toFixed(0)} deg, descent ${bc.toFixed(1)} mm (${bw}), q1 ${(bq[0] * 180 / Math.PI).toFixed(0)} q2 ${(bq[1] * 180 / Math.PI).toFixed(0)}` : "UNREACHABLE");
}
const moves = [["cam", "bush"], ["bush", "cam"], ["cam", "ins"], ["ins", "bush"], ["cam", "unl"], ["unl", "bin"], ["bin", "ins"], ["bin", "bush"], ["ins", "unl"]];
for (let i = 0; i < 6; i++) moves.push(["unl", "tray" + i], ["tray" + i, "ins"], ["tray" + i, "bush"]);
const vias = {};
for (const [a, b] of moves) {
  if (!best[a].q || !best[b].q) continue;
  const z = zSafeEnd(), qa = atZ(best[a].q, z), qb = atZ(best[b].q, z);
  const dm = C.minClearance(horiz(qa, qb)); const direct = dm.mm;
  let pick = { c: direct, via: null };
  if (direct < 15) {
    for (let x = -0.55; x <= 0.06; x += 0.03) for (let y = -0.33; y <= 0.12; y += 0.03) {
      for (const yo of [0, -0.6, 0.6, Math.PI / 2, -Math.PI / 2]) {
        const yaw = Math.atan2(y - T3.y, x - T3.x) + yo;
        for (const e of ELBS) { const qv = kin.ik([x, y, z, yaw], e); if (!qv || !kin.withinLimits(qv, 1e-6)) continue;
        const c = Math.min(clr(horiz(qa, qv)), clr(horiz(qv, qb)));
        if (c > pick.c + 0.5) pick = { c, via: [+x.toFixed(3), +y.toFixed(3), +yo.toFixed(3), e] };
      } }
    }
  }
  vias[`${a}>${b}`] = pick.via;
  console.log(`${a}>${b}`.padEnd(14), `direct ${direct.toFixed(1)} mm (${dm.where})`, pick.via ? `via ${JSON.stringify(pick.via)} -> ${pick.c.toFixed(1)} mm` : "");
}
console.log(JSON.stringify({ pts: Object.fromEntries(Object.entries(best).map(([k, v]) => [k, [+v.yaw.toFixed(3), v.e]])), vias }));
// two-via chains for the moves still under 12 mm, from the via candidates found above
const cand = [...new Set(Object.values(vias).filter(Boolean).map((v) => JSON.stringify(v)))].map((s) => JSON.parse(s));
const qv = (v) => { const z = zSafeEnd(); const yaw = Math.atan2(v[1] - T3.y, v[0] - T3.x) + v[2]; const q = kin.ik([v[0], v[1], z, yaw], v[3]); return q && kin.withinLimits(q, 1e-6) ? q : null; };
const chains = {};
for (const [a, b] of moves) {
  const key = `${a}>${b}`; if (!best[a].q || !best[b].q) continue;
  const z = zSafeEnd(), qa = atZ(best[a].q, z), qb = atZ(best[b].q, z);
  const one = vias[key] ? Math.min(clr(horiz(qa, qv(vias[key]))), clr(horiz(qv(vias[key]), qb))) : clr(horiz(qa, qb));
  if (one >= 12) continue;
  let pick = { c: one, ch: null };
  for (const v1 of cand) for (const v2 of cand) {
    const q1 = qv(v1), q2 = qv(v2); if (!q1 || !q2) continue;
    const c = Math.min(clr(horiz(qa, q1)), clr(horiz(q1, q2)), clr(horiz(q2, qb)));
    if (c > pick.c + 0.5) pick = { c, ch: [v1, v2] };
  }
  chains[key] = pick.ch;
  console.log("chain", key.padEnd(12), pick.ch ? `${JSON.stringify(pick.ch)} -> ${pick.c.toFixed(1)} mm` : `none (${one.toFixed(1)} mm)`);
}
console.log("CHAINS", JSON.stringify(chains));

const pts = Object.fromEntries(Object.entries(best).filter(([, v]) => v.q).map(([k, v]) => [k, [+v.yaw.toFixed(4), v.e]]));
const routes = {};
for (const [k, v] of Object.entries(vias)) if (v) routes[k] = [v];
for (const [k, v] of Object.entries(chains)) if (v) routes[k] = v;
writeFileSync(new URL("../js/routes.js", import.meta.url), `// Generated by tools/plan_paths.mjs - do not edit by hand.
// pts: target -> [tool-yaw offset (rad), elbow]; vias: "from>to" -> [[x, y, yaw offset, elbow], ...] at travel height.
export const ROUTES = ${JSON.stringify({ pts, vias: routes }, null, 1)};
`);
console.log("wrote js/routes.js");
