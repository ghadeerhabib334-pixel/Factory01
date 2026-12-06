// Deterministic simulator of the press-fit / leak-test cell: three PLC sequences (gantry, fixture, escapement),
// the T3 program (SPEL+ semantics, dual tool), a generic valve / cylinder model, the analog leak test and the parts.
// Runs in the browser and in Node (tests). Frames every 10 ms plus an event log.
import { T3, TOOL, SHUTTLE, PRESS, ESCAPE, CAMERA, TRAY, BIN, M1_SHIFT, HOUSING, BUSHING, deg } from "./layout.js";
import { ik, fk, ptp, evalSeg } from "./kin.js";
import { RUNS, LN, IO_NAMES, STEP_INDEX, VALVES, ACTUATORS, TUBES } from "./data.js";
import { ROUTES } from "./routes.js";

export const DT = 0.001, FRAME_DT = 0.01;
const G = 9.81, BAR = 6.0;                                   // supply pressure at pSup = 1
const lerp = (a, b, s) => a + (b - a) * s;
const MX = M1_SHIFT[0];
// housing magazine slots (bottom centre, tilt about y) from the FabKit M1 model, shifted with the module; slot 0 = nest
export const SLOTS = [
  [-0.05, 0.026, 0.042, 0], [-0.00629, 0.026, 0.04822, -10 * deg], [0.03704, 0.026, 0.05586, -10 * deg],
  [0.08037, 0.026, 0.06351, -10 * deg], [0.12370, 0.026, 0.07115, -10 * deg], [0.16704, 0.026, 0.07879, -10 * deg],
].map((s) => [s[0] + MX, s[1], s[2], s[3]]);
export const GANTRY = { xNest: -0.05 + MX, xLoad: SHUTTLE.x, y: 0.026, tipUp: 0.127, tipDown: 0.052 };
export const trayPocket = (i) => {
  const c = i % TRAY.cols, r = Math.floor(i / TRAY.cols);
  return [TRAY.x + (c - (TRAY.cols - 1) / 2) * TRAY.pitch[0], TRAY.y + (r - (TRAY.rows - 1) / 2) * TRAY.pitch[1]];
};
export const fixtureY = (xa, xb) => SHUTTLE.yP1 - SHUTTLE.step * (xa + xb);

// ---------------------------------------------------------------- robot kinematics with the dual tool
// yaw = tool-frame yaw in the world. J3 sits on the robot side of the TCP (A: tool points away from J1, B: rotated 180 deg).
export function yawFor(tool, x, y) { const u = Math.atan2(y - T3.y, x - T3.x); return tool === "A" ? u : u + Math.PI; }
export function ikTool([x, y, z], tool, yaw = yawFor(tool, x, y), elbow) {
  const o = TOOL[tool].off, c = Math.cos(yaw), s = Math.sin(yaw);
  return ik([x - (o[0] * c - o[1] * s), y - (o[0] * s + o[1] * c), z - o[2], yaw], elbow);
}
// joint target for a named point: elbow and tool-yaw offset from the path planner (js/routes.js)
export function qTarget(key, p, tool) {
  const [yo, elbow] = ROUTES.pts[key] || [0, -1];
  return ikTool(p, tool, yawFor(tool, p[0], p[1]) + yo, elbow);
}
export function qVia(v) {
  const zEnd = T3.zSafe - TOOL.B.off[2];
  return ik([v[0], v[1], zEnd, Math.atan2(v[1] - T3.y, v[0] - T3.x) + v[2]], v[3]);
}
export function tcpOf(q, tool) {
  const k = fk(q), o = TOOL[tool].off, c = Math.cos(k.yaw), s = Math.sin(k.yaw);
  return [k.tcp[0] + o[0] * c - o[1] * s, k.tcp[1] + o[0] * s + o[1] * c, k.tcp[2] + o[2], k.yaw];
}

export function simulate(runId = "normal", opts = {}) {
  const run = RUNS.find((r) => r.id === runId) || RUNS[0];
  const F = run.fault || {};
  const io = Object.fromEntries(IO_NAMES.map((n) => [n, false]));
  io.ESTOP_OK = true; io.LC_CLEAR = true;
  const events = [], frames = [];
  let t = 0;
  const log = (text, kind = "") => events.push({ t: +t.toFixed(3), text, kind });
  let hold = null, endAt = null;

  // ------------------------------------------------------------ parts
  const leaky = new Set(F.leak || (runId === "normal" ? [3] : []));
  const H = SLOTS.map((s, i) => ({ id: `housing_${i + 1}`, i, state: i ? "queue" : "nest", slot: i, pose: [s[0], s[1], s[2], 0, s[3]], leak: leaky.has(i) }));
  const nB = F.bushings ?? 8;
  const B = Array.from({ length: nB }, (_, i) => ({ id: `bushing_${i + 1}`, i, state: "mag", k: i, pose: [ESCAPE.x, ESCAPE.tubeY, ESCAPE.z + i * BUSHING.h, 0, 0] }));
  let rolling = null, stackDrop = null, trayN = 0, binN = 0;

  // ------------------------------------------------------------ pneumatics: valves, lines, actuators
  const pn = { pSup: 0, spool: {}, pend: {}, p: {}, toP: {}, closed: {} };
  for (const v of VALVES) { pn.spool[v.id] = v.type === "C" ? "c" : v.type === "D" ? "b" : "a"; }
  for (const k of TUBES) { pn.p[k] = 0; pn.toP[k] = false; }
  const A = Object.fromEntries(Object.keys(ACTUATORS).map((k) => [k, 0]));
  A.gjaw = 0; A.ta = 0; A.tb = 0;
  let pt = 0, aiNoise = 0, seed = 7;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 - 0.5; };

  // ------------------------------------------------------------ robot
  const R = { q: null, at: "cam", segs: [], tm: 0, rate: 1, line: -1, disp: "", err: null, running: false, prog: null,
    heldA: null, heldB: null, holding: false, stopAt: null, resumeAt: null };
  const qAt = (time) => {
    const q = R.q.slice();
    for (let j = 0; j < 4; j++) { let s = null; for (const g of R.segs) if (g.joints.includes(j) && g.t0 <= time && (!s || g.t0 >= s.t0)) s = g; if (s) q[j] = evalSeg(s.seg, time - s.t0)[j]; }
    return q;
  };
  const startMotion = (list) => { R.segs = list; R.tm = 0; R.tEnd = Math.max(...list.map((g) => g.t0 + g.seg.T)); };
  const moving = () => R.segs.length && R.tm < R.tEnd;
  function* waitMotion(onPhase) { while (moving()) { if (onPhase) onPhase(R.tm); yield; } R.q = qAt(R.tEnd); R.segs = []; }
  const target = (key, p, tool) => { const q = qTarget(key, p, tool); if (!q) throw new Error(`unreachable ${key} ${tool} ${p}`); return q; };
  // Jump with arch: J3 up to LimZ, horizontal PTP moves through the planned via points, J3 down at the target.
  function* jump(key, p, tool, label, limZ = T3.zSafe) {
    const q0 = R.q.slice(), qt = target(key, p, tool);
    const zEnd = Math.max(limZ, T3.zSafe) - TOOL.B.off[2];   // LimZ is given for tool B's fingertips
    const up = Math.max(Math.min(0, zEnd - T3.zTop), q0[2]);
    const A_ = ptp(q0, [q0[0], q0[1], up, q0[3]], [2]);
    let t0 = 0; if (A_.T > 0) { t0 = A_.T; for (let s = 0; s <= A_.T; s += 0.002) if (evalSeg(A_, s)[2] >= Math.min(up, q0[2] + 0.02)) { t0 = s; break; } }
    const segs = [{ joints: [2], t0: 0, seg: A_ }];
    let prev = [q0[0], q0[1], up, q0[3]];
    const vias = (ROUTES.vias[`${R.at}>${key}`] || []).map(qVia).filter(Boolean);
    for (const qv of [...vias, qt]) { const H = ptp(prev, [qv[0], qv[1], up, qv[3]], [0, 1, 3]); segs.push({ joints: [0, 1, 3], t0, seg: H }); t0 += H.T; prev = [qv[0], qv[1], up, qv[3]]; }
    const tC = Math.max(A_.T, t0 - (vias.length ? 0 : 0.15 * segs[segs.length - 1].seg.T));
    segs.push({ joints: [2], t0: tC, seg: ptp([qt[0], qt[1], up, qt[3]], qt, [2]) });
    startMotion(segs);
    R.disp = label; yield* waitMotion(); R.at = key;
  }
  function* goZ(zTipB) { const q1 = R.q.slice(); q1[2] = Math.min(0, zTipB - TOOL.B.off[2] - T3.zTop); startMotion([{ joints: [2], t0: 0, seg: ptp(R.q, q1, [2]) }]); yield* waitMotion(); }
  function* waitSw(name, timeout = Infinity, want = true) { let w = 0; while (io[name] !== want) { if (w >= timeout) return false; w += DT; yield; } return true; }
  function* wait(s) { let w = 0; while (w < s) { w += DT * (R.rate > 0.5 ? 1 : 0); yield; } }
  const out = (n, v) => { io[n] = v; };
  function error(code, text) { R.err = { code, text }; io.ERROR = true; io.READY = false; R.prog = null; log(`robot: error ${code} - ${text}`, "fault"); }
  const P_bush = () => [ESCAPE.x, ESCAPE.pickY, ESCAPE.z + TOOL.A.grip];
  const P_cam = () => [CAMERA.x, CAMERA.y, CAMERA.lensZ + 0.030 + TOOL.A.grip];
  const P_insert = () => [SHUTTLE.x, fixtureY(1, 1), SHUTTLE.seat + HOUSING.h - 0.004 + TOOL.A.grip];
  const P_unload = () => [SHUTTLE.x, fixtureY(1, 1), SHUTTLE.seat + TOOL.B.grip];
  const P_tray = (n) => [...trayPocket(n), TRAY.seat + TOOL.B.grip];
  const P_bin = () => [BIN.x, BIN.y, BIN.rim + 0.020 + TOOL.B.grip];
  R.q = target("cam", P_cam(), "A"); R.q[2] = Math.min(0, T3.zSafe - TOOL.B.off[2] - T3.zTop);

  function* getBushing() {
    R.line = LN.gw; yield* waitSw("BUSH_READY");
    R.line = LN.gj; yield* jump("bush", P_bush(), "A", "robot: tool A to the bushing nest");
    R.line = LN.gc; out("TA_OPEN", false); out("TA_CLOSE", true);
    if (!(yield* waitSw("TA_PART", 0.5))) { error(8001, "no bushing in tool A"); return false; }
    R.line = LN.gcam; yield* jump("cam", P_cam(), "A", "robot: show the bushing to the upward camera");
    out("CAM_TRIG", true); yield* wait(0.06); out("CAM_TRIG", false); yield* wait(0.03);
    R.line = LN.gup; R.holding = true; yield;
    return true;
  }
  function* program() {
    R.line = LN.motor; log("robot: program main started"); yield;
    R.line = LN.open0; out("TA_OPEN", true); out("TB_OPEN", true); yield;
    for (;;) {
      if (!R.holding) { R.line = LN.need; while (!io.MORE && !io.INS_REQ) yield; if (!(yield* getBushing())) return; }
      R.line = LN.ready; out("READY", true); R.disp = "robot: waiting for INS_REQ"; yield* waitSw("INS_REQ"); out("READY", false);
      R.line = LN.jins; yield* jump("ins", P_insert(), "A", "robot: insert the bushing at P3");
      R.line = LN.rel; out("TA_CLOSE", false); out("TA_OPEN", true); yield* waitSw("TA_IS_OPEN", 0.5); R.holding = false;
      R.line = LN.insd; yield* goZ(T3.zSafe); out("INS_DONE", true); yield* waitSw("INS_REQ", Infinity, false); out("INS_DONE", false);
      R.line = LN.more; if (io.MORE && io.BUSH_READY) { if (!(yield* getBushing())) return; }
      R.line = LN.wunl; R.disp = "robot: waiting for UNL_REQ"; yield* waitSw("UNL_REQ");
      R.line = LN.junl; yield* jump("unl", P_unload(), "B", "robot: tool B round the tested part");
      R.line = LN.grip; out("TB_OPEN", false); out("TB_CLOSE", true);
      if (!(yield* waitSw("TB_PART", 0.5))) { error(8011, "no housing in tool B"); return; }
      R.line = LN.lift; yield* goZ(T3.zSafe);
      R.line = LN.ok; yield;
      if (io.RESULT_OK) { R.line = LN.tray; yield* jump("tray" + trayN, P_tray(trayN), "B", `robot: OK part into tray pocket ${trayN + 1}`); trayN++; }
      else { R.line = LN.bin; yield* jump("bin", P_bin(), "B", "robot: NG part over the reject bin", BIN.rim + 0.03); }
      R.line = LN.drop; out("TB_CLOSE", false); out("TB_OPEN", true); yield* waitSw("TB_IS_OPEN", 0.5);
      R.line = LN.unld; yield* goZ(T3.zSafe); out("UNL_DONE", true); yield* waitSw("UNL_REQ", Infinity, false); out("UNL_DONE", false);
    }
  }

  // ------------------------------------------------------------ PLC sequences
  const PLC = { G: "G0", gIn: 0, gEnt: false, Fs: "S0", fIn: 0, fEnt: false, E: "E0", eIn: 0, eEnt: false,
    loaded: false, ok: false, pressNG: false, p0: 0, dP: 0, good: 0, reject: 0, cycles: 0, cycleT: [], startAt: 0.5, resetAt: null, stop: false };
  const fixturePart = () => H.find((h) => h.state === "fixture");
  const GS = {
    G0: { enter: () => { io.Y_GOPEN = true; io.Y_GCLOSE = false; }, wait: () => io.X_RET && io.Z_UP && io.G_OPEN && io.AIR_OK, next: "G1" },
    G1: { wait: () => io.PART_IN && !PLC.stop, enter: () => { io.Y_Z = false; }, next: "G2" },
    G2: { enter: () => { io.Y_Z = true; }, wait: () => io.Z_DOWN, next: "G3" },
    G3: { enter: () => { io.Y_GOPEN = false; io.Y_GCLOSE = true; }, wait: () => io.G_PART, next: "G4" },
    G4: { enter: () => { io.Y_Z = false; }, wait: () => io.Z_UP, next: "G5" },
    G5: { wait: () => PLC.Fs === "F0" && !fixturePart() && io.SHA_RET && io.SHB_RET && io.UNCLAMPED && !PLC.stop, next: "G6" },
    G6: { enter: () => { io.Y_X = true; }, wait: () => io.X_EXT, next: "G7" },
    G7: { enter: () => { io.Y_Z = true; }, wait: () => io.Z_DOWN, next: "G8" },
    G8: { enter: () => { io.Y_GCLOSE = false; io.Y_GOPEN = true; }, wait: () => io.G_OPEN, next: "G9" },
    G9: { enter: () => { io.Y_Z = false; }, wait: () => io.Z_UP, next: "G10" },
    G10: { enter: () => { io.Y_X = false; }, wait: () => io.X_RET, next: () => { PLC.loaded = true; return "G1"; } },
  };
  const FS = {
    S0: { enter: () => { io.Y_AIR = true; io.H_AMBER = true; }, wait: () => io.AIR_OK && io.START, next: () => { io.R_RUN = true; io.H_AMBER = false; io.H_GREEN = true; return "F0"; } },
    F0: { enter: () => { io.Y_CLAMP = false; }, wait: () => PLC.loaded && io.X_RET && io.Z_UP, next: () => { PLC.loaded = false; return "F1"; } },
    F1: { enter: () => { io.Y_CLAMP = true; }, wait: () => io.CLAMPED, timeout: 1.0, next: "F2" },
    F2: { enter: () => { io.Y_SHA = true; io.Y_SHB = true; }, wait: () => io.SHA_EXT && io.SHB_EXT, timeout: 2.5, next: "F3" },
    F3: { enter: () => { io.R_INS_REQ = true; }, wait: () => io.R_INS_DONE, next: () => { io.R_INS_REQ = false; return "F4"; } },
    F4: { enter: () => { io.Y_SHB = false; }, wait: () => io.SHB_RET && io.SHA_EXT, timeout: 2.0, next: "F5" },
    F5: { enter: () => { io.Y_PRESS_UP = false; io.Y_PRESS_DN = true; PLC.pressNG = false; },
      wait: () => io.PRESS_HOME, timeout: 1.5, onTimeout: () => { PLC.pressNG = true; log("PLC: PRESS_HOME not reached within 1.5 s: bushing not seated, part NG, leak test skipped", "fault"); return "F10a"; }, next: "F6" },
    F6: { enter: () => { io.Y_SEAL = true; }, wait: () => io.SEAL_FWD, timeout: 1.0, next: "F7" },
    F7: { enter: () => { io.Y_FILL = true; }, dwell: 0.40, next: () => { io.Y_FILL = false; return "F8"; } },
    F8: { dwell: 0.50, next: () => { PLC.p0 = aiBar(); return "F9"; } },
    F9: { dwell: 1.00, next: () => {
      PLC.dP = (PLC.p0 - aiBar()) * 1000; PLC.ok = opts.perturb ? true : PLC.dP < 8;   // perturb (test only): verdict ignored
      log(`leak test: ${PLC.p0.toFixed(3)} bar, decay ${PLC.dP.toFixed(1)} mbar in 1.0 s (limit 8) -> ${PLC.ok ? "OK" : "LEAK, NG"}`, PLC.ok ? "" : "fault");
      return "F10a"; } },
    F10a: { enter: () => { io.Y_VENT = true; }, dwell: 0.25, next: () => { io.Y_VENT = false; io.Y_SEAL = false; return "F10b"; } },
    F10b: { wait: () => io.SEAL_RET, timeout: 1.0, next: () => { io.Y_PRESS_DN = false; io.Y_PRESS_UP = true; return "F10c"; } },
    F10c: { wait: () => io.PRESS_UP, timeout: 2.0, next: () => { io.Y_PRESS_UP = false; if (PLC.pressNG) PLC.ok = false; return "F11a"; } },
    F11a: { enter: () => { io.Y_SHB = true; }, wait: () => io.SHB_EXT, timeout: 2.0, next: "F11b" },
    F11b: { enter: () => { io.Y_CLAMP = false; }, wait: () => io.UNCLAMPED, timeout: 1.0, next: () => { io.R_RESULT_OK = PLC.ok; return "F12"; } },
    F12: { enter: () => { io.R_UNL_REQ = true; }, wait: () => io.R_UNL_DONE, next: () => {
      io.R_UNL_REQ = false; if (PLC.ok) PLC.good++; else PLC.reject++; log(`counter ${PLC.ok ? "GOOD" : "REJECT"} = ${PLC.ok ? PLC.good : PLC.reject}`); return "F13"; } },
    F13: { enter: () => { io.Y_SHA = false; io.Y_SHB = false; }, wait: () => io.SHA_RET && io.SHB_RET, timeout: 2.5, next: "F14" },
    F14: { next: () => {
      PLC.cycles++; PLC.cycleT.push(t); log(`cycle ${PLC.cycles} complete`);
      if (!io.AIR_OK) { PLC.stop = true; io.H_AMBER = true; io.H_GREEN = false; hold = "air supply low: cycle stopped after the current part"; log(`PLC: ${hold}`, "fault"); }
      return "F0"; } },
  };
  const ES = {
    E0: { wait: () => !io.BUSH_IN && io.BUSH_MAG && io.ESC_RET && io.AIR_OK, next: "E1" },
    E1: { enter: () => { io.Y_ESC = true; }, wait: () => io.ESC_EXT, timeout: 1.0, next: "E2" },
    E2: { enter: () => { io.Y_ESC = false; }, wait: () => io.ESC_RET, timeout: 1.0, next: "E0" },
  };
  function runSM(table, k) {
    const st = table[PLC[k]]; const ent = k + "Ent", tin = k + "In";
    if (!PLC[ent]) { PLC[ent] = true; PLC[tin] = t; if (st.enter) st.enter(); return; }
    const el = t - PLC[tin];
    if (st.dwell !== undefined) { if (el < st.dwell) return; }
    else if (st.wait && !st.wait()) {
      if (st.timeout && el > st.timeout) {
        if (st.onTimeout) { PLC[k] = st.onTimeout(); PLC[ent] = false; return; }
        if (!hold) { hold = `step timeout in ${PLC[k]} after ${st.timeout} s`; io.H_RED = true; io.H_GREEN = false; log(`PLC: ${hold}`, "fault"); }
      }
      return;
    }
    PLC[k] = typeof st.next === "function" ? st.next() : st.next; PLC[ent] = false;
  }
  function plcScan() {
    io.START = t >= PLC.startAt && t < PLC.startAt + 0.2;
    io.RESET = PLC.resetAt !== null && t >= PLC.resetAt && t < PLC.resetAt + 0.2;
    if (R.err && !hold) { hold = `robot error ${R.err.code}`; io.H_RED = true; io.H_GREEN = false; }
    runSM(FS, "Fs"); runSM(GS, "G"); runSM(ES, "E");
    io.R_MORE = io.PART_IN || ["G4", "G5", "G6", "G7", "G8"].includes(PLC.G) || H.some((h) => h.state === "queue");
    if (!io.BUSH_MAG && !io.BUSH_IN && !io.H_AMBER) { io.H_AMBER = true; log("PLC: bushing magazine empty, refill (amber)", "fault"); }
    if (!io.LC_CLEAR) { io.H_RED = true; } else if (!hold && !R.err) io.H_RED = false;
  }
  function aiBar() { return pt + aiNoise; }

  // ------------------------------------------------------------ physics
  const line = (v, port) => v[`out${port}`];
  function valvesTick() {
    if (F.lowAir !== undefined && PLC.cycles >= F.lowAir - 1 && PLC.Fs === "F4" && pn.pSup > 0.55 && !PLC.lowLogged) { PLC.lowLogged = true; log("compressor fault: supply pressure falls to 3 bar", "fault"); }
    const supTarget = io.Y_AIR ? (PLC.lowLogged ? 0.5 : 1) : 0;
    pn.pSup += (supTarget - pn.pSup) * Math.min(1, DT / (io.Y_AIR ? 0.15 : 0.04));
    const ok = pn.pSup > 0.68;
    if (ok !== io.AIR_OK) { io.AIR_OK = ok; log(`AIR_OK ${ok ? "on" : "off"} (${(pn.pSup * BAR).toFixed(1)} bar)`, ok ? "" : "fault"); }
    for (const v of VALVES) {
      const c14 = v.coils.c14 ? io[v.coils.c14] : false, c12 = v.coils.c12 ? io[v.coils.c12] : false;
      let want = pn.spool[v.id];
      if (v.type === "S" || v.type === "F") want = c14 ? "b" : "a";
      else if (v.type === "D") want = c14 && !c12 ? "b" : c12 && !c14 ? "a" : want;
      else if (v.type === "C") want = c14 && !c12 ? "b" : c12 && !c14 ? "a" : "c";
      if (want !== pn.spool[v.id]) { pn.pend[v.id] ??= t + 0.012; if (t >= pn.pend[v.id]) { pn.spool[v.id] = want; delete pn.pend[v.id]; } } else delete pn.pend[v.id];
      const sp = pn.spool[v.id];
      for (const port of ["4", "2"]) {
        const k = line(v, port); if (!k) continue;
        const closed = sp === "c" || (v.type === "F" && sp === "a" && v.id === "qm10");
        const toP = v.type === "F" ? sp === "b" : (port === "4" ? sp === "b" : sp === "a");
        pn.closed[k] = closed && v.type === "C"; pn.toP[k] = toP && !pn.closed[k];
        if (pn.closed[k]) continue;
        const sup = v.id === "qm10" ? 2.0 / BAR : pn.pSup;
        const tgt = pn.toP[k] ? sup : 0, tau = pn.toP[k] ? 0.015 : 0.05;
        pn.p[k] += (tgt - pn.p[k]) * Math.min(1, DT / tau);
      }
    }
  }
  const valveOf = (act) => VALVES.find((v) => v.act === act);
  function drive(act) {           // +1 extend / close, -1 retract / open, 0 hold
    const v = valveOf(act); const extPort = ["gjaw", "ta", "tb"].includes(act) ? "2" : "4";
    const pe = pn.p[line(v, extPort)] ?? 0, pr = pn.p[line(v, extPort === "4" ? "2" : "4")] ?? 0;
    return pe - pr > 0.25 ? 1 : pr - pe > 0.25 ? -1 : 0;
  }
  function actuatorsTick() {
    const spd = Math.sqrt(Math.max(0.05, pn.pSup));
    for (const [k, a] of Object.entries(ACTUATORS)) {
      if (k === "fill" || k === "vent") continue;
      const d = drive(k); if (!d) continue;
      let lim = 1;
      if (d > 0) {
        if (k === "clamp" && fixturePart()) lim = a.contact;
        if (k === "seal" && fixturePart()) lim = a.contact;
        if (k === "gjaw" && (gantryHeld() !== null || partAtGantryJaws())) lim = 0.62;
        if (k === "ta" && (R.heldA !== null || bushingAtToolA())) lim = 0.5;
        if (k === "tb" && (R.heldB !== null || housingAtToolB())) lim = 0.62;
        if (k === "press") lim = pressLimit();
      }
      const rate = DT / a.t[d > 0 ? 0 : 1] * spd * (k === "press" && A.press > 0.68 ? 0.35 : 1);
      A[k] = d > 0 ? Math.min(lim, A[k] + rate) : Math.max(0, A[k] - rate);
    }
    // sensors
    io.X_RET = A.gx < 0.02; io.X_EXT = A.gx > 0.98; io.Z_UP = A.gz < 0.03; io.Z_DOWN = A.gz > 0.97;
    io.G_OPEN = A.gjaw < 0.03; io.G_PART = A.gjaw > 0.58 && gantryHeld() !== null;
    io.CLAMPED = A.clamp > 0.85 && !!fixturePart(); io.UNCLAMPED = A.clamp < 0.04;
    io.SHA_RET = A.shA < 0.02; io.SHA_EXT = A.shA > 0.98; io.SHB_RET = A.shB < 0.02; io.SHB_EXT = A.shB > 0.98;
    io.PRESS_UP = A.press < 0.03; io.PRESS_HOME = A.press > 0.84;
    io.SEAL_RET = A.seal < 0.04; io.SEAL_FWD = A.seal > 0.85;
    io.ESC_RET = A.esc < 0.03; io.ESC_EXT = A.esc > 0.97;
    io.TA_IS_OPEN = A.ta < 0.03; io.TA_PART = A.ta > 0.46 && R.heldA !== null;
    io.TB_IS_OPEN = A.tb < 0.03; io.TB_PART = A.tb > 0.58 && R.heldB !== null;
    // grip / release events
    if (A.gjaw >= 0.62 - 1e-9 && gantryHeld() === null && partAtGantryJaws()) { const h = H.find((x) => x.state === "nest"); h.state = "gantry"; log(`gantry: ${h.id} gripped (G_PART)`); }
    if (A.gjaw < 0.5 && gantryHeld() !== null) { const h = H[gantryHeld()]; h.state = "fixture"; log(`gantry: ${h.id} placed in the fixture at P1`); }
    if (A.ta >= 0.5 - 1e-9 && R.heldA === null && bushingAtToolA()) { const b = B.find((x) => x.state === "nest"); b.state = "toolA"; R.heldA = b.i; log(`robot: ${b.id} in tool A (TA_PART)`); }
    if (A.ta < 0.4 && R.heldA !== null) {
      const b = B[R.heldA]; R.heldA = null; const h = fixturePart();
      const c = tcpOf(qAt(R.tm), "A");
      if (h && Math.hypot(c[0] - h.pose[0], c[1] - h.pose[1]) < 0.003) { b.state = "housing"; b.host = h.i; h.bushing = b.i; log(`robot: ${b.id} pre-inserted into ${h.id}`); }
      else { b.state = "fall"; b.fall = fallTo(b.pose, [BIN.x, BIN.y, BIN.floor], b.pose[3]); }
    }
    if (A.tb >= 0.62 - 1e-9 && R.heldB === null && housingAtToolB()) { const h = fixturePart(); h.state = "toolB"; R.heldB = h.i; log(`robot: ${h.id} in tool B (TB_PART)`); }
    if (A.tb < 0.5 && R.heldB !== null) {
      const h = H[R.heldB]; R.heldB = null; const c = tcpOf(qAt(R.tm), "B");
      if (c[2] < TRAY.seat + 0.03) { h.state = "tray"; h.dest = "tray"; h.pose = [c[0], c[1], TRAY.seat, h.pose[3], 0]; log(`${h.id} placed in the tray`); }
      else { h.state = "fall"; h.dest = "bin"; const k = binN++; h.fall = fallTo(h.pose, [BIN.x + ((k % 2) - 0.5) * 0.05, BIN.y + (Math.floor(k / 2) % 2 - 0.5) * 0.06, BIN.floor + Math.floor(k / 4) * HOUSING.h], h.pose[3] + 1.1); log(`${h.id} released over the reject bin`); }
    }
  }
  // press: contact on the proud bushing at 0.70 of the stroke, seated at 0.86 if the force reaches 800 N
  function pressLimit() {
    const h = H.find((x) => x.state === "fixture" && fixtureAtP3());
    if (!h) return 1;
    const force = 1178 * (pn.p.T14 ?? 0);            // N at the current cap-end pressure (1178 N at 6 bar)
    const pressed = B[h.bushing]?.state === "pressed";
    return force >= 800 || pressed ? 0.86 : 0.70;
  }
  const fixtureAtP3 = () => A.shA > 0.98 && A.shB < 0.02;      // the press position (P2)
  const gantryHeld = () => { const h = H.find((x) => x.state === "gantry"); return h ? h.i : null; };
  const gantryTip = () => [lerp(GANTRY.xNest, GANTRY.xLoad, A.gx), GANTRY.y, lerp(GANTRY.tipUp, GANTRY.tipDown, A.gz)];
  const partAtGantryJaws = () => { const g = gantryTip(); const h = H.find((x) => x.state === "nest"); return !!h && Math.abs(g[0] - h.pose[0]) < 0.003 && g[2] < GANTRY.tipDown + 0.003; };
  const bushingAtToolA = () => { const c = tcpOf(qAt(R.tm), "A"); const b = B.find((x) => x.state === "nest"); return !!b && Math.hypot(c[0] - b.pose[0], c[1] - b.pose[1]) < 0.003 && Math.abs(c[2] - (b.pose[2] + TOOL.A.grip)) < 0.004; };
  const housingAtToolB = () => { const c = tcpOf(qAt(R.tm), "B"); const h = fixturePart(); return !!h && Math.hypot(c[0] - h.pose[0], c[1] - h.pose[1]) < 0.003 && Math.abs(c[2] - (h.pose[2] + TOOL.B.grip)) < 0.004; };
  function fallTo(from, to, yawEnd) {
    const dz = Math.max(0.002, from[2] - to[2]); const T = Math.sqrt(2 * dz / G);
    return { t0: t, T, from: from.slice(), to, yaw0: from[3], yaw1: yawEnd, tilt0: from[4] };
  }
  function leakTick() {
    const h = H.find((x) => x.state === "fixture" && fixtureAtP3());
    const sealed = !!h && A.press > 0.68 && A.seal > 0.85;
    const fill = pn.spool.qm10 === "b", vent = pn.spool.qm11 === "b";
    if (fill) pt += ((sealed ? 2.0 : 0.05) - pt) * Math.min(1, DT / 0.06);
    else if (vent || !sealed) pt += (0 - pt) * Math.min(1, DT / 0.05);
    else {
      const leak = h.leak ? 0.030 : 0.0015;                 // bar/s
      pt -= leak * DT + (pt - 1.985 > 0 ? (pt - 1.985) * DT / 0.25 : 0);   // leak + thermal settling after the fill
    }
    pt = Math.max(0, pt);
    aiNoise = 0.0003 * rnd();
  }
  function partsTick() {
    const g = gantryTip(), fy = fixtureY(A.shA, A.shB);
    for (const h of H) {
      if (h.state === "gantry") h.pose = [g[0], g[1], g[2] - 0.010, h.pose[3], 0];
      else if (h.state === "fixture") h.pose = [SHUTTLE.x, fy, SHUTTLE.seat, h.pose[3], 0];
      else if (h.state === "toolB") { const c = tcpOf(qAt(R.tm), "B"); h.pose = [c[0], c[1], c[2] - TOOL.B.grip, h.pose[3], 0]; }
      else if (h.state === "fall") fallStep(h);
    }
    for (const b of B) {
      if (b.state === "toolA") { const c = tcpOf(qAt(R.tm), "A"); b.pose = [c[0], c[1], c[2] - TOOL.A.grip, 0, 0]; }
      else if (b.state === "housing" || b.state === "pressed") {
        const h = H[b.host];
        const headBottom = 0.110 - 0.05 * A.press;
        let z = h.pose[2] + HOUSING.h - (b.state === "pressed" ? BUSHING.h : BUSHING.h - BUSHING.proud);
        if (h.state === "fixture" && fixtureAtP3() && headBottom - BUSHING.h < z && b.state === "housing") {
          z = Math.max(h.pose[2] + HOUSING.h - BUSHING.h, headBottom - BUSHING.h);
          if (z <= h.pose[2] + HOUSING.h - BUSHING.h + 1e-4) { b.state = "pressed"; log(`press: ${b.id} seated flush in ${h.id} (PRESS_HOME)`); }
        }
        b.pose = [h.pose[0], h.pose[1], z, 0, h.pose[4]];
      }
      else if (b.state === "fall") fallStep(b);
      else if (b.state === "nest") b.pose = [ESCAPE.x, ESCAPE.pickY, ESCAPE.z, 0, 0];
    }
    // escapement: the lowest bushing follows the pusher to the pick nest
    const low = B.find((b) => b.state === "mag" && b.k === 0);
    if (low && A.esc > 0.02) { low.pose[1] = lerp(ESCAPE.tubeY, ESCAPE.pickY, A.esc); if (A.esc > 0.97) { low.state = "nest"; } }
    if (!stackDrop && !B.some((b) => b.state === "mag" && b.k === 0) && B.some((b) => b.state === "mag") && A.esc < 0.05) stackDrop = { t0: t };
    if (stackDrop) {
      const u = Math.min(1, (t - stackDrop.t0) / 0.08);
      for (const b of B) if (b.state === "mag") b.pose[2] = ESCAPE.z + (b.k - u) * BUSHING.h;
      if (u >= 1) { for (const b of B) if (b.state === "mag") b.k--; stackDrop = null; }
    }
    io.BUSH_IN = B.some((b) => b.state === "nest"); io.BUSH_MAG = B.some((b) => b.state === "mag");
    // housing magazine: the queue rolls on when the gantry has lifted the part 20 mm
    const nestFree = !H.some((h) => h.state === "nest");
    if (!rolling && nestFree && H.some((h) => h.state === "queue") && (gantryHeld() === null || H[gantryHeld()].pose[2] > SLOTS[0][2] + 0.02)) {
      rolling = { t0: t, list: H.filter((h) => h.state === "queue").map((h) => ({ h, from: h.slot })) };
    }
    if (rolling) {
      const u = Math.min(1, (t - rolling.t0) / 0.28), e = u * u;
      for (const { h, from } of rolling.list) { const a = SLOTS[from], b = SLOTS[from - 1]; h.pose = [lerp(a[0], b[0], e), a[1], lerp(a[2], b[2], e), h.pose[3], lerp(a[3], b[3], e)]; if (u >= 1) { h.slot = from - 1; if (!h.slot) h.state = "nest"; } }
      if (u >= 1) rolling = null;
    }
    io.PART_IN = H.some((h) => h.state === "nest");
  }
  function fallStep(p) {
    const fl = p.fall, u = Math.min(1, (t - fl.t0) / fl.T), tt = u * fl.T;
    p.pose = [lerp(fl.from[0], fl.to[0], u), lerp(fl.from[1], fl.to[1], u), Math.max(fl.to[2], fl.from[2] - 0.5 * G * tt * tt), lerp(fl.yaw0, fl.yaw1, u), lerp(fl.tilt0 || 0, 0, u)];
    if (u >= 1) { p.state = "rest"; p.pose[2] = fl.to[2]; }
  }
  // ------------------------------------------------------------ robot tick, safety and wiring
  function robotTick() {
    io.INS_REQ = io.R_INS_REQ; io.UNL_REQ = io.R_UNL_REQ; io.RESULT_OK = io.R_RESULT_OK; io.MORE = io.R_MORE; io.BUSH_READY = io.BUSH_IN;
    if (F.curtain !== undefined && !R.lcDone && trayN === F.curtain - 1 && R.disp.startsWith("robot: OK part into tray") && R.tm > 0.25) {
      R.lcDone = true; io.LC_CLEAR = false; R.stopAt = t; log("operator reaches through the light curtain: LC_CLEAR off, robot protective stop", "fault");
    }
    if (R.stopAt !== null && !io.LC_CLEAR && t > R.stopAt + 1.2) { io.LC_CLEAR = true; PLC.resetAt = t + 0.9; log("hand out of the light curtain: LC_CLEAR on, waiting for RESET"); }
    if (R.stopAt !== null && io.RESET && R.resumeAt === null) { R.resumeAt = t; log("operator presses RESET: robot resumes"); }
    if (!io.LC_CLEAR || (R.stopAt !== null && R.resumeAt === null)) R.rate = Math.max(0, R.rate - DT / 0.06);
    else R.rate = Math.min(1, R.rate + DT / 0.12);
    if (R.resumeAt !== null && R.rate >= 1) { R.stopAt = null; R.resumeAt = null; }
    if (R.segs.length) R.tm += DT * R.rate;
    if (!R.running && io.R_RUN) { R.running = true; R.prog = program(); }
    if (R.prog) { const r = R.prog.next(); if (r.done) R.prog = null; }
    io.R_READY = io.READY; io.R_INS_DONE = io.INS_DONE; io.R_UNL_DONE = io.UNL_DONE; io.R_ERROR = io.ERROR;
    // camera result to the robot
    io.CAM_OK = io.CAM_TRIG ? R.heldA !== null : io.CAM_OK; io.CAM_NG = io.CAM_TRIG ? R.heldA === null : io.CAM_NG;
  }
  function lineState(k) {
    if (k === "T00") return "air";
    if (k === "T01" || k === "T01B") return pn.pSup > 0.05 ? (io.Y_AIR ? "air" : "exh") : "vent";
    if (k === "T26") return pn.pSup > 0.3 ? "air" : "vent";
    if (k === "T20") return pn.spool.qm10 === "b" ? "air" : pt > 0.05 ? "trap" : "vent";
    if (k === "T21") return pn.spool.qm11 === "b" && pt > 0.02 ? "exh" : "vent";
    if (pn.closed[k]) return pn.p[k] > 0.1 ? "trap" : "vent";
    if (pn.toP[k]) return pn.pSup > 0.1 ? "air" : "vent";
    return pn.p[k] > 0.08 ? "exh" : "vent";
  }
  function record() {
    frames.push({
      t: +t.toFixed(3), step: STEP_INDEX[PLC.Fs.replace(/[abc]$/, "")] ?? 0, plc: PLC.Fs, g: PLC.G, e: PLC.E, line: R.line, rdisp: R.disp,
      q: qAt(R.tm), act: { ...A }, pSup: pn.pSup, pt, ai: aiBar(), spool: { ...pn.spool },
      lines: TUBES.map(lineState).join(","), io: IO_NAMES.map((n) => (io[n] ? 1 : 0)).join(""),
      H: H.map((h) => h.pose.map((v) => +v.toFixed(5))), B: B.map((b) => b.pose.map((v) => +v.toFixed(5))),
      good: PLC.good, reject: PLC.reject, hold, err: R.err ? R.err.code : 0, dP: PLC.dP, rate: R.rate,
    });
  }
  let nextFrame = 0, lastProgress = 0, lastSig = "";
  for (let n = 0; n < 200000; n++) {
    plcScan(); robotTick(); valvesTick(); actuatorsTick(); leakTick(); partsTick();
    if (t >= nextFrame - 1e-9) { record(); nextFrame += FRAME_DT; }
    const sig = `${PLC.Fs}|${PLC.G}|${PLC.E}|${R.line}|${R.disp}`;
    if (sig !== lastSig) { lastSig = sig; lastProgress = t; }
    if (endAt === null) {
      if (PLC.cycles >= 6 && !opts.noEnd) { endAt = t + 0.8; log("all 6 housings done"); }
      else if (PLC.stop && PLC.Fs === "F0") endAt = t + 1.0;
      else if (t - lastProgress > 2.5 && t > 3) { endAt = t + 0.2; if (!hold) { hold = !io.BUSH_MAG && !io.BUSH_IN ? "waiting for bushings: refill the magazine" : "sequence waiting"; log(`PLC: ${hold}`, "fault"); } }
    }
    if (endAt !== null && t >= endAt) break;
    t += DT;
  }
  const ct = PLC.cycleT.map((v, i, a) => (i ? v - a[i - 1] : null)).filter((v) => v !== null);
  const meta = {
    id: run.id, label: run.label, explain: run.explain, duration: +t.toFixed(3), cycles: PLC.cycles,
    completed: PLC.cycles >= 6 && !hold, cycleTime: ct.length ? +(ct.reduce((s, v) => s + v, 0) / ct.length).toFixed(3) : null,
    good: PLC.good, reject: PLC.reject, hold, robotError: R.err,
    housings: H.map((h) => ({ id: h.id, state: h.state, dest: h.dest || null, leak: h.leak, bushing: h.bushing !== undefined ? B[h.bushing].state : null })),
    bushingsUsed: B.filter((b) => b.state !== "mag").length,
  };
  return { frames, events, meta };
}
