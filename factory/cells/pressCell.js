// Press-fit + leak-test cell, ported from press-leak-cell/js/app.js for the factory hall: the 3D build and the frame
// application only (no DOM, no ISO diagram, no picking). The simulator and data come straight from the original project.
import * as THREE from "three";
import { T3, TOOL, SHUTTLE, PRESS, SEAL, ESCAPE, TRAY, PLATE, BUSHING, MANIFOLD_B } from "../../press-leak-cell/js/layout.js";
import { fk } from "../../press-leak-cell/js/kin.js";
import { simulate, FRAME_DT, SLOTS, trayPocket, fixtureY } from "../../press-leak-cell/js/sim.js";
import { IO_NAMES, STEPS, RUNS } from "../../press-leak-cell/js/data.js";
import { V, makeMaterials, box, cyl, ring, tubeGeo, loadGLB, nameNodes, placeOnFloor } from "./common.js";

const BASE = "./press-leak-cell/";
const IOI = Object.fromEntries(IO_NAMES.map((n, i) => [n, i]));

export async function createPressCell({ onProgress } = {}) {
  const M = makeMaterials();
  const S = { named: null, lamps: [], dyn: [], ports: {}, frames: [], meta: null, t: 0, run: null };
  const R = {}, GP = {};
  const [st, t3, ports] = await Promise.all([loadGLB(BASE + "assets/station.glb", onProgress), loadGLB(BASE + "assets/t3.glb"), fetch(BASE + "assets/ports.json").then((r) => r.json())]);
  S.ports = ports;
  const { world, named } = nameNodes(st); S.named = named;
  const wpos = (obj, local = V()) => world.worldToLocal(obj.localToWorld(local.clone()));
  const group = (parent = world) => { const g = new THREE.Group(); parent.add(g); return g; };

  // ------------------------------------------------------------------ pivots (as buildPivots in the original)
  GP.gx = group(); GP.gz = group(GP.gx); GP.gjl = group(GP.gz); GP.gjr = group(GP.gz); GP.gxh = group();
  GP.shB = group(); GP.fix = group(); GP.tool = group();
  const axisPivots = {}, nodes = [...world.children];
  for (const o of nodes) {
    const e = o.userData, n = e.name || "";
    if (!n.includes("/") || n.startsWith("t3gb:")) continue;
    const parentKey = e.group === "tool" ? "tool" : e.group;
    if (e.axis && n !== "rail/carriage") { const p = new THREE.Group(); p.userData.axis = V(...e.axis); (GP[parentKey] || world).add(p); axisPivots[n] = p; }
  }
  for (const o of nodes) {
    const e = o.userData, n = e.name || "";
    let parent = null;
    if (axisPivots[n]) parent = axisPivots[n];
    else if (n === "rail/carriage") parent = GP.fix;
    else if (e.group === "pressRod") parent = axisPivots["press/rod"];
    else if (e.group === "tajl") parent = axisPivots["t3ga/jaw_l"];
    else if (e.group === "tajr") parent = axisPivots["t3ga/jaw_r"];
    else if (["tool", "tbjl", "tbjr"].includes(e.group)) parent = GP.tool;
    else if (e.group && GP[e.group]) parent = GP[e.group];
    if (parent) parent.attach(o);
    if (["tbjl", "tbjr"].includes(e.group)) { o.userData.y0 = o.position.y; (GP[e.group] ||= []).push(o); }
  }
  GP.ax = axisPivots;
  S.housings = SLOTS.map((sl, i) => {
    const node = named.get(`part_${i + 1}/base`), g = group(); g.position.set(sl[0], sl[1], sl[2]); g.quaternion.setFromAxisAngle(V(0, 1, 0), sl[3]);
    world.updateMatrixWorld(true); g.attach(node); return g;
  });
  const setAxis = (name, v) => { const p = GP.ax[name]; if (p) p.position.copy(p.userData.axis).multiplyScalar(v); };

  // ------------------------------------------------------------------ robot
  {
    const root = group(); root.position.set(T3.x, T3.y, T3.riser); root.rotation.z = T3.face;
    const j1 = new THREE.Group(); root.add(j1); const j2 = new THREE.Group(); j2.position.set(T3.L1, 0, 0); j1.add(j2);
    const quill = group(); quill.add(GP.tool);
    const mats = { mat_0: M.t3White, mat_1: M.led, mat_2: M.t3Grey, mat_3: M.t3Dark, mat_4: M.t3Blue, mat_5: M.chrome };
    for (const [name, parent, pos] of [["NAUO1", root, [-0.145, 0, 0]], ["NAUO2", j1, [0, 0, 0.1923]], ["NAUO3", j2, [0.175, 0, 0.2392]], ["NAUO4", quill, [0, 0, 0.32]], ["NAUO5", j1, [0, 0, 0.4103]]]) {
      const o = t3.scene.getObjectByName(name);
      o.traverse((m) => { if (m.isMesh) m.material = mats[m.material.name] || m.material; });
      o.position.set(...pos); o.quaternion.setFromAxisAngle(V(1, 0, 0), Math.PI / 2); o.scale.set(1, 1, 1); parent.add(o);
    }
    const riser = group(root); const Rz = T3.riser, cx = -0.05;
    box(0.23, 0.18, 0.012, M.alu, cx, 0, -Rz + 0.006, riser); box(0.23, 0.18, 0.012, M.alu, cx, 0, -0.006, riser);
    for (const x of [cx - 0.095, cx + 0.095]) for (const y of [-0.07, 0.07]) box(0.04, 0.04, Rz - 0.024, M.alu, x, y, -Rz / 2, riser);
    const tb = group(GP.tool);
    cyl(0.016, -0.025, 0, M.aluDark, 0, 0, tb); box(0.13, 0.032, 0.012, M.aluDark, 0, 0, -0.031, tb); cyl(0.018, -0.052, -0.037, M.aluDark, TOOL.B.off[0], 0, tb);
    Object.assign(R, { root, j1, j2, quill });
  }
  const setRobot = (q) => { R.j1.rotation.z = q[0]; R.j2.rotation.z = q[1]; const k = fk(q); R.quill.position.set(k.tcp[0], k.tcp[1], k.tcp[2]); R.quill.rotation.z = k.yaw; };

  // ------------------------------------------------------------------ additions
  {
    const P1 = [SHUTTLE.x, SHUTTLE.yP1];
    const plate = group(); box(PLATE.w, PLATE.d, PLATE.t, M.plate, 0, 0, -PLATE.t / 2, plate);
    const pad = group(); box(0.082, 0.038, 0.021, M.aluDark, SLOTS[0][0], SLOTS[0][1], 0.0105, pad); cyl(0.017, 0.021, 0.042, M.alu, SLOTS[0][0], SLOTS[0][1], pad);
    const fx = group(GP.fix);
    box(0.12, 0.07, 0.006, M.aluDark, P1[0], P1[1], SHUTTLE.carriageTop + 0.003, fx);
    cyl(0.026, SHUTTLE.carriageTop + 0.006, SHUTTLE.seat, M.alu, P1[0], P1[1], fx, 40);
    const oring = new THREE.Mesh(new THREE.TorusGeometry(0.017, 0.0015, 8, 40), M.rubber); oring.position.set(P1[0], P1[1], SHUTTLE.seat + 0.0005); fx.add(oring);
    const yk = SHUTTLE.yP1 - SHUTTLE.yoke;
    box(0.135, 0.016, 0.012, M.aluDark, (SHUTTLE.cylX + 0.07) / 2, yk, SHUTTLE.cylZ, fx);
    box(0.016, P1[1] - yk - 0.03, 0.012, M.aluDark, 0.07, (yk + P1[1] - 0.035) / 2, SHUTTLE.cylZ, fx);
    const sh = group(); box(0.03, 0.42, 0.008, M.alu, SHUTTLE.cylX, 0.0, 0.004, sh); box(0.05, 0.03, SHUTTLE.cylZ - 0.0225, M.aluDark, SHUTTLE.cylX, 0.385, (SHUTTLE.cylZ - 0.0225) / 2, sh);
    const sl = group(GP.shB); box(0.05, 0.06, SHUTTLE.cylZ - 0.0225 - 0.008, M.aluDark, SHUTTLE.cylX, 0.10, 0.008 + (SHUTTLE.cylZ - 0.0305) / 2, sl);
    const head = group(GP.ax["press/rod"] || world);
    const hx = PRESS.x, hy = PRESS.y, rodTip = PRESS.top + 0.164 - 0.225;
    cyl(0.028, 0.110, rodTip - 0.058, M.alu, hx, hy, head, 40); cyl(0.010, 0.106, 0.110, M.rubber, hx, hy, head);
    const bp = group(head); cyl(0.009, 0, 0.05, M.sensor, 0, 0, bp); bp.rotation.y = Math.PI / 2; bp.position.set(hx + 0.028, hy, 0.118);
    const sb = group(); box(0.07, 0.06, SEAL.z - 0.018, M.aluDark, SEAL.x0 - 0.035, SEAL.y, (SEAL.z - 0.018) / 2, sb);
    const plug = group(GP.ax["seal/plate"] || world); const pm = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.006, 24), M.rubber); pm.rotation.z = Math.PI / 2; pm.position.set(SEAL.x0 - 0.078, SEAL.y, SEAL.z); plug.add(pm);
    const mg = group();
    const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, ESCAPE.tubeTop - ESCAPE.z - 0.012, 32, 1, true), M.acrylic); tube.rotation.x = Math.PI / 2; tube.position.set(ESCAPE.x, ESCAPE.tubeY, (ESCAPE.tubeTop + ESCAPE.z + 0.012) / 2); mg.add(tube);
    box(0.05, 0.13, ESCAPE.z, M.aluDark, ESCAPE.x, (ESCAPE.tubeY + ESCAPE.pickY) / 2 - 0.01, ESCAPE.z / 2, mg);
    box(0.04, 0.012, 0.01, M.pom, ESCAPE.x, ESCAPE.pickY - 0.014, ESCAPE.z + 0.005, mg);
    const tr = group(); box(0.21, 0.16, TRAY.seat - 0.012, M.aluDark, TRAY.x, TRAY.y, (TRAY.seat - 0.012) / 2, tr);
    box(0.20, 0.15, 0.012, M.pom, TRAY.x, TRAY.y, TRAY.seat - 0.006, tr);
    for (let i = 0; i < 6; i++) { const [x, y] = trayPocket(i); const r = new THREE.Mesh(new THREE.TorusGeometry(0.021, 0.0015, 6, 40), M.aluDark); r.position.set(x, y, TRAY.seat + 0.001); tr.add(r); }
    const mb = group(); box(0.24, 0.08, 0.006, M.aluDark, MANIFOLD_B.x, MANIFOLD_B.y, 0.003, mb);
    S.bushings = Array.from({ length: 8 }, () => { const b = ring(BUSHING.d / 2, BUSHING.id / 2, BUSHING.h, M.brass); const g = group(); g.add(b); return g; });
  }

  // ------------------------------------------------------------------ lamps
  named.get("stack/base")?.traverse((m) => {
    if (!m.isMesh) return; const nm = m.material.name;
    const sig = /green/.test(nm) ? "H_GREEN" : /amber|orange/.test(nm) ? "H_AMBER" : /red/.test(nm) ? "H_RED" : null; if (!sig) return;
    m.material = m.material.clone(); m.material.emissive = new THREE.Color(sig === "H_GREEN" ? 0x22ff66 : sig === "H_AMBER" ? 0xffb020 : 0xff3030);
    S.lamps.push({ m, sig, k: /lamp|led/.test(nm) ? 3 : 1.2 });
  });
  named.get("cam2/base")?.traverse((m) => { if (m.isMesh && m.material.name === "lamp_white") { m.material = m.material.clone(); m.material.emissive = new THREE.Color(0xffffff); S.lamps.push({ m, sig: "CAM_TRIG", k: 4 }); } });

  // ------------------------------------------------------------------ tubes and cables
  const nodeCentre = (name) => { const o = named.get(name); if (!o) return null; const b = new THREE.Box3().setFromObject(o); return world.worldToLocal(b.getCenter(V())); };
  function portPos(key) {
    if (key.startsWith("node:")) return nodeCentre(key.slice(5));
    if (key.startsWith("rb:")) { const [x, y, z] = key.slice(3).split(",").map(Number); return wpos(R.root, V(x, y, z - T3.riser)); }
    if (key.startsWith("xyz:")) return V(...key.slice(4).split(",").map(Number));
    const p = S.ports[key]; if (!p) return null;
    const v = V(...p.p);
    if (p.group === "tool" || p.group === "tajl" || p.group === "tajr") return wpos(GP.tool, v);
    if (p.group === "fix") v.add(GP.fix.position); if (p.group === "shB") v.add(GP.shB.position);
    return v;
  }
  function route(a, b, { z = 0.006, mid = null, out = 0.02 } = {}) {
    if (!a || !b) return null;
    const pts = [a, V(a.x, a.y, Math.max(z, Math.min(a.z, a.z - out))), V(a.x, a.y, z)];
    if (mid) for (const m of mid) pts.push(V(m[0], m[1], z));
    pts.push(V(b.x, b.y, z), V(b.x, b.y, Math.max(z, b.z - out)), b);
    return pts.filter((p, i, arr) => !i || p.distanceTo(arr[i - 1]) > 0.002);
  }
  const VA = (i) => { const x = -0.2115 - 0.019 * i + 0.35; return [`xyz:${x},0.19392,0.382`, `xyz:${x},0.177,0.382`]; };
  const MB = (k) => [`mvB.st${k}_4`, `mvB.st${k}_2`];
  const TUBE_DEFS = [
    ["T01", "node:fit_T01_from/base", "node:fit_T01_to/base", false, { z: 0.36, out: 0.01 }],
    ["T01B", "node:fit_T01_from/base", "mvB.p", false, { mid: [[0.75, -0.25]] }],
    ["T04", VA(1)[0], "node:fit_T04_to/base", true, { z: 0.44, out: 0.01 }], ["T05", VA(1)[1], "node:fit_T05_to/base", true, { z: 0.445, out: 0.01 }],
    ["T06", VA(2)[1], "node:fit_T06_to/base", true, { z: 0.45, out: 0.01 }], ["T07", VA(2)[0], "node:fit_T07_to/base", true, { z: 0.455, out: 0.01 }],
    ["T08", VA(3)[0], "clampB.port_a", true, { mid: [[0.03, 0.09]] }], ["T09", VA(3)[1], "clampF.port_a", true, { mid: [[0.03, 0.06]] }],
    ["T10", VA(4)[0], "shA.port_a", false, {}], ["T11", VA(4)[1], "shA.port_b", false, {}],
    ["T12", MB(1)[0], "shB.port_a", true, { mid: [[0.33, -0.40], [-0.11, -0.40], [-0.11, 0.10]] }], ["T13", MB(1)[1], "shB.port_b", true, { mid: [[0.33, -0.395], [-0.105, -0.395], [-0.105, 0.0]] }],
    ["T14", MB(2)[0], "pressFlowA.tube", false, {}], ["T15", MB(2)[1], "pressFlowB.tube", false, {}],
    ["T16", MB(3)[0], "seal.port_a", false, {}], ["T17", MB(3)[1], "seal.port_b", false, {}],
    ["T18", MB(4)[0], "esc.port_a", false, { mid: [[0.37, -0.39], [-0.40, -0.39], [-0.40, 0.29]] }], ["T19", MB(4)[1], "esc.port_b", false, { mid: [[0.39, -0.385], [-0.395, -0.385], [-0.395, 0.235]] }],
    ["T20", MB(5)[0], "head", true, {}], ["T21", MB(6)[0], "head", true, {}],
    ["T22", MB(7)[1], "rb:-0.150,-0.030,0.085", false, { mid: [[0.38, -0.39], [-0.25, -0.39]] }], ["T23", MB(7)[0], "rb:-0.150,-0.042,0.106", false, { mid: [[0.385, -0.392], [-0.26, -0.392]] }],
    ["T24", MB(8)[1], "rb:-0.150,-0.018,0.085", false, { mid: [[0.40, -0.394], [-0.24, -0.394]] }], ["T25", MB(8)[0], "rb:-0.150,-0.006,0.106", false, { mid: [[0.405, -0.396], [-0.23, -0.396]] }],
    ["T26", "az2.out", MB(5)[0].replace("_4", "_p"), false, {}],
  ];
  const ARM_DEFS = [["T22", "t3ga.port_close", -0.03], ["T23", "t3ga.port_open", -0.02], ["T24", "tb:close", 0.02], ["T25", "tb:open", 0.03]];
  for (const [id, a, b, dyn, o] of TUBE_DEFS) { const m = new THREE.Mesh(new THREE.BufferGeometry(), M.pu); world.add(m); S.dyn.push({ m, a, b, dyn, o, id }); }
  for (const [id, port, dy] of ARM_DEFS) { const m = new THREE.Mesh(new THREE.BufferGeometry(), M.pu); world.add(m); S.dyn.push({ m, arm: port, dy, id, dyn: true }); }
  const cab = [0.70, 0.19, 0.06];
  for (const [a, mid] of [["rb:-0.150,0.0,0.048", [[-0.20, -0.33], [0.62, -0.33], [0.75, -0.1]]], ["cam2.m12", [[-0.30, -0.10], [0.62, -0.32], [0.76, -0.1]]],
    ["xyz:-0.72,-0.15,0.03", [[-0.72, -0.385], [0.63, -0.385], [0.77, -0.1]]], ["xyz:0.13,-0.074,0.12", [[0.20, -0.12], [0.60, -0.12], [0.74, 0.0]]]]) {
    const pts = route(portPos(a), V(...cab), { mid }); if (pts) world.add(new THREE.Mesh(tubeGeo(pts, 0.003), M.cable));
  }
  const headPort = () => { const h = GP.ax["press/rod"]; const v = V(PRESS.x + 0.03, PRESS.y + 0.02, 0.118); if (h) v.add(h.position); return v; };
  const toolBPort = (which) => wpos(GP.tool, V(TOOL.B.off[0] + 0.03, -0.035, which === "close" ? -0.075 : -0.065));
  function updateLines() {
    for (const d of S.dyn) {
      if (!d.dyn && d.built) continue;
      let pts;
      if (d.arm) {
        const top = (x, y, z) => wpos(R.j2, V(x, y, z)), tl = (x, y, z) => wpos(GP.tool, V(x, y, z));
        const end = d.arm.startsWith("tb:") ? toolBPort(d.arm.slice(3)) : portPos(d.arm);
        pts = [top(0.05, d.dy, 0.418), top(0.06, d.dy, 0.47), top(0.16, d.dy * 1.5, 0.48), tl(0, 0.045 + d.dy, 0.05), tl(0, 0.04 + d.dy, -0.03), end];
      } else pts = route(portPos(d.a), d.b === "head" ? headPort() : portPos(d.b), d.o);
      if (!pts || pts.some((p) => !p)) continue;
      d.m.geometry.dispose(); d.m.geometry = tubeGeo(pts, d.id === "T01" || d.id === "T01B" ? 0.003 : 0.002); d.built = true;
    }
  }

  // ------------------------------------------------------------------ frames
  function frameAt(t) {
    const n = S.frames.length, u = Math.min(n - 1, Math.max(0, t / FRAME_DT)), i = Math.min(n - 2, Math.floor(u)), s = u - i, a = S.frames[i], b = S.frames[i + 1] || a;
    if (s <= 0) return a;
    const L = (x, y) => x + (y - x) * s, LP = (A, B) => A.map((p, k) => (Math.abs(p[0] - B[k][0]) + Math.abs(p[1] - B[k][1]) > 0.05 ? p : p.map((v, j) => L(v, B[k][j]))));
    return { ...a, q: a.q.map((v, k) => L(v, b.q[k])), act: Object.fromEntries(Object.entries(a.act).map(([k, v]) => [k, L(v, b.act[k])])), H: LP(a.H, b.H), B: LP(a.B, b.B), pt: L(a.pt, b.pt) };
  }
  let lastF = null;
  function applyFrame(t) {
    S.t = Math.max(0, Math.min(t, S.meta.duration));
    const f = frameAt(S.t), io = (n) => f.io[IOI[n]] === "1", A = f.act;
    setRobot(f.q);
    GP.gx.position.set(-0.2 * A.gx, 0, 0); GP.gxh.position.set(-0.1 * A.gx, 0, 0); GP.gz.position.set(0, 0, -0.075 * A.gz);
    GP.gjl.position.set(0, -0.006 * A.gjaw, 0); GP.gjr.position.set(0, 0.006 * A.gjaw, 0);
    GP.shB.position.set(0, -0.1 * A.shA, 0); GP.fix.position.set(0, fixtureY(A.shA, A.shB) - SHUTTLE.yP1, 0);
    setAxis("shA/rod", 0.1 * A.shA); setAxis("shB/rod", 0.1 * A.shB);
    setAxis("clampF/plate", 0.025 * A.clamp); setAxis("clampB/plate", 0.025 * A.clamp);
    setAxis("press/rod", 0.05 * A.press); setAxis("seal/plate", 0.025 * A.seal); setAxis("esc/plate", ESCAPE.stroke * A.esc);
    setAxis("t3ga/jaw_l", -0.004 * A.ta); setAxis("t3ga/jaw_r", -0.004 * A.ta);
    for (const o of GP.tbjl || []) o.position.y = o.userData.y0 - 0.006 * A.tb; for (const o of GP.tbjr || []) o.position.y = o.userData.y0 + 0.006 * A.tb;
    f.H.forEach((p, i) => { const g = S.housings[i]; g.position.set(p[0], p[1], p[2]); g.quaternion.setFromEuler(new THREE.Euler(0, p[4], p[3], "ZYX")); });
    f.B.forEach((p, i) => { const g = S.bushings[i]; if (g) g.position.set(p[0], p[1], p[2]); });
    for (const L of S.lamps) L.m.material.emissiveIntensity = io(L.sig) ? L.k : 0.02;
    M.led.emissiveIntensity = io("R_RUN") && !f.err ? 2 : 0;
    updateLines();
    lastF = f;
  }
  function setRun(id) {
    S.run = RUNS.find((r) => r.id === id) || RUNS[0];
    const res = simulate(S.run.id); S.frames = res.frames; S.meta = res.meta; S.events = res.events;
    S.bushings.forEach((b, i) => { b.visible = i < res.frames[0].B.length; });
    applyFrame(0);
  }

  // build the static tubes once, then put the cell on the floor
  world.updateMatrixWorld(true);
  setRun("normal");
  const placed = placeOnFloor(st.scene, world, /^leg\d/);
  return {
    id: "press", name: "Press-fit + leak test cell", short: "PRESS-FIT / LEAK TEST", url: BASE + "index.html",
    root: placed.root, size: placed.size, work: placed.work, runs: RUNS.map((r) => ({ id: r.id, label: r.label, fault: !!r.fault })),
    get run() { return S.run; }, get t() { return S.t; }, get duration() { return S.meta.duration; },
    setRun, applyFrame, frame: () => lastF, frameDt: FRAME_DT,
    signals() {
      const f = lastF, io = (n) => f.io[IOI[n]] === "1";
      return { green: io("H_GREEN"), amber: io("H_AMBER"), red: io("H_RED"), good: f.good, reject: f.reject, step: STEPS[f.step] || "", hold: f.hold || "",
        robotRun: io("R_RUN"), pSup: f.pSup * 6, extra: `test ${f.pt.toFixed(3)} bar`, lines: f.lines, q: f.q };
    },
    robot: R,
  };
}
