// M1 x Epson T3 inspect-and-sort station, ported from m1-epson-t3/js/app.js for the factory hall: 3D build and frame
// application only. Simulator and data are imported from the original project.
import * as THREE from "three";
import { STATION, T3, deg } from "../../m1-epson-t3/js/layout.js";
import { fk } from "../../m1-epson-t3/js/kin.js";
import { simulate, FRAME_DT, SLOTS } from "../../m1-epson-t3/js/sim.js";
import { IO_NAMES, STEPS, RUNS } from "../../m1-epson-t3/js/data.js";
import { V, makeMaterials, box, cyl, tubeGeo, loadGLB, nameNodes, placeOnFloor } from "./common.js";

const BASE = "./m1-epson-t3/";
const IOI = Object.fromEntries(IO_NAMES.map((n, i) => [n, i]));

export async function createM1Cell({ onProgress } = {}) {
  const M = makeMaterials();
  const S = { lamps: [], dyn: {}, frames: [], meta: null, t: 0, run: null };
  const robot = {};
  const [st, t3] = await Promise.all([loadGLB(BASE + "assets/station.glb", onProgress), loadGLB(BASE + "assets/t3.glb")]);
  const { world, named } = nameNodes(st);
  const wpos = (obj, local = V()) => world.worldToLocal(obj.localToWorld(local.clone()));

  // tool: the FabKit gripper stack, already in TCP coordinates
  robot.tool = new THREE.Group();
  for (const o of [...world.children]) if (o.userData.group === "tool") robot.tool.add(o);
  robot.jawL = ["gripper/jaw_l", "finger_l/base"].map((n) => named.get(n)).filter(Boolean);
  robot.jawR = ["gripper/jaw_r", "finger_r/base"].map((n) => named.get(n)).filter(Boolean);
  for (const o of [...robot.jawL, ...robot.jawR]) o.userData.y0 = o.position.y;

  // ------------------------------------------------------------------ robot
  {
    const root = new THREE.Group(); root.position.set(T3.x, T3.y, T3.riser); root.rotation.z = T3.face; world.add(root);
    const j1 = new THREE.Group(); root.add(j1);
    const j2 = new THREE.Group(); j2.position.set(T3.L1, 0, 0); j1.add(j2);
    const quill = new THREE.Group(); world.add(quill); quill.add(robot.tool);
    const materials = { mat_0: M.t3White, mat_1: M.led, mat_2: M.t3Grey, mat_3: M.t3Dark, mat_4: M.t3Blue, mat_5: M.chrome };
    for (const [name, parent, pos] of [["NAUO1", root, [-0.145, 0, 0]], ["NAUO2", j1, [0, 0, 0.1923]], ["NAUO3", j2, [0.175, 0, 0.2392]], ["NAUO4", quill, [0, 0, T3.tool + 0.32]], ["NAUO5", j1, [0, 0, 0.4103]]]) {
      const o = t3.scene.getObjectByName(name);
      o.traverse((m) => { if (m.isMesh) { const mm = materials[m.material.name]; if (mm) m.material = mm; } });
      o.position.set(...pos); o.quaternion.setFromAxisAngle(V(1, 0, 0), Math.PI / 2); o.scale.set(1, 1, 1); parent.add(o);
    }
    const riser = new THREE.Group(); root.add(riser);
    const R = T3.riser, cx = -0.05;
    box(0.23, 0.18, 0.012, M.alu, cx, 0, -R + 0.006, riser); box(0.23, 0.18, 0.012, M.alu, cx, 0, -0.006, riser);
    for (const x of [cx - 0.095, cx + 0.095]) for (const y of [-0.07, 0.07]) box(0.04, 0.04, R - 0.024, M.alu, x, y, -R / 2, riser);
    const clamp = new THREE.Group(); robot.tool.add(clamp);
    cyl(0.016, 0.096, T3.tool, M.aluDark, 0, 0, clamp); cyl(0.028, 0.090, 0.096, M.aluDark, 0, 0, clamp, 40);
    Object.assign(robot, { root, j1, j2, quill });
  }
  function setRobot(q, grip) {
    robot.j1.rotation.z = q[0]; robot.j2.rotation.z = q[1];
    const k = fk(q); robot.quill.position.set(k.tcp[0], k.tcp[1], k.tcp[2]); robot.quill.rotation.z = k.yaw;
    const d = 0.006 * grip;
    robot.jawL.forEach((o) => { o.position.y = o.userData.y0 - d; }); robot.jawR.forEach((o) => { o.position.y = o.userData.y0 + d; });
  }

  // ------------------------------------------------------------------ additions
  {
    const pad = new THREE.Group(); world.add(pad);
    box(0.082, 0.038, 0.021, M.aluDark, STATION.nest[0], STATION.nest[1], 0.0105, pad); cyl(0.017, 0.021, STATION.nestTop, M.alu, STATION.nest[0], STATION.nest[1], pad);
    const post = new THREE.Group(); world.add(post); const [px, py] = STATION.camPost;
    box(0.02, 0.02, 0.256, M.alu, px, py, 0.128, post); box(0.05, 0.05, 0.006, M.alu, px, py + 0.002, 0.255, post);
    const y3 = named.get("y3/base");
    if (y3) {
      world.updateMatrixWorld(true);
      const bb = new THREE.Box3().setFromObject(y3), lo = world.worldToLocal(bb.min.clone()), hi = world.worldToLocal(bb.max.clone());
      const zlo = Math.min(lo.z, hi.z), ylo = Math.min(lo.y, hi.y), yhi = Math.max(lo.y, hi.y);
      const blanks = new THREE.Group(); world.add(blanks);
      for (const x of [0.072, 0.091, 0.148]) box(0.0175, yhi - ylo, 0.010, M.aluDark, x, (ylo + yhi) / 2, zlo + 0.005, blanks);
    }
  }
  // ------------------------------------------------------------------ pivots
  const pivotFor = (node, pos, quat) => { const g = new THREE.Group(); g.position.set(...pos); if (quat) g.quaternion.copy(quat); world.add(g); world.updateMatrixWorld(true); g.attach(node); return g; };
  S.partPivots = SLOTS.map((sl, i) => pivotFor(named.get(`part_${i + 1}/base`), [sl[0], sl[1], sl[2]], new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), sl[3])));
  S.flap = pivotFor(named.get("rot_g/table"), [-0.272, 0.0303, 0.0268]);

  // ------------------------------------------------------------------ lamps
  named.get("stack/base")?.traverse((m) => {
    if (!m.isMesh) return; const n = m.material.name;
    const c = /green/.test(n) ? "H_GREEN" : /amber|orange/.test(n) ? "H_AMBER" : /red/.test(n) ? "H_RED" : null; if (!c) return;
    m.material = m.material.clone(); m.material.emissive = new THREE.Color(c === "H_GREEN" ? 0x22ff66 : c === "H_AMBER" ? 0xffb020 : 0xff3030);
    S.lamps.push({ m, sig: c, k: /lamp|led/.test(n) ? 3 : 1.2 });
  });
  named.get("cam/base")?.traverse((m) => { if (m.isMesh && m.material.name === "lamp_white") { m.material = m.material.clone(); m.material.emissive = new THREE.Color(0xffffff); S.lamps.push({ m, sig: "CAM", k: 4 }); } });

  // ------------------------------------------------------------------ tubes and cables
  world.updateMatrixWorld(true);
  const at = (name, dx = 0, dy = 0, dz = 0) => { const p = wpos(named.get(name)); return V(p.x + dx, p.y + dy, p.z + dz); };
  const rootPt = (x, y, z) => wpos(robot.root, V(x, y, z - T3.riser));
  const addLine = (pts, r, m) => { const o = new THREE.Mesh(tubeGeo(pts, r, 8), m); world.add(o); return o; };
  {
    const a = at("fit_T01_from/base"), b = at("fit_T01_to/base");
    addLine([a, V(a.x, a.y + 0.02, a.z), V(-0.37, 0.155, 0.30), V(-0.16, 0.16, 0.286), V(-0.02, 0.195, 0.283), V(b.x - 0.018, b.y, b.z), b], 0.003, M.pu);
    const inlet = [rootPt(-0.150, -0.030, 0.085), rootPt(-0.150, -0.042, 0.106)];
    ["T06", "T07"].forEach((k, i) => {
      const p = at(`fit_${k}_from/base`), o = i * 0.006, q = inlet[i];
      addLine([p, V(p.x, p.y - 0.022, p.z), V(p.x + 0.04, 0.128 - o, 0.262), V(0.33, 0.124 - o, 0.262), V(0.346 + o, 0.110, 0.20), V(0.348 + o, 0.106, 0.012),
        V(0.27 + o, -0.075, 0.004), V(0.157 + o, -0.10, 0.004), V(0.157 + o, -0.305, 0.004), V(q.x, -0.312 - o, 0.006), V(q.x, -0.306 - o, q.z - 0.02), V(q.x, q.y - 0.006, q.z), q], 0.002, M.pu);
    });
    ["T10", "T11"].forEach((k, i) => {
      const p = at(`fit_${k}_from/base`), q = at(`fit_${k}_to/base`), o = i * 0.006;
      addLine([p, V(p.x, p.y - 0.02, p.z), V(p.x - 0.01 - o, 0.104, 0.24), V(p.x - 0.02 - o, 0.100, 0.012), V(0.0, 0.077 + o, 0.004), V(-0.16, 0.077 + o, 0.004),
        V(q.x, 0.08 + o, 0.006), V(q.x, q.y + 0.01, q.z), q], 0.002, M.pu);
    });
    const gl = (n) => at(`gland_${n}/base`, -0.018);
    addLine([at("con_W09/base"), V(0.22, 0.2, 0.262), V(0.0, 0.215, 0.258), V(-0.12, 0.2, 0.256), V(-0.16, 0.1714, 0.22), gl("W09")], 0.0035, M.cable);
    addLine([at("con_W12/base"), V(-0.38, 0.152, 0.36), V(-0.36, 0.17, 0.27), V(-0.20, 0.2286, 0.215), gl("W12")], 0.003, M.cable);
    addLine([at("con_W13/base"), V(-0.036, 0.086, 0.30), V(-0.034, 0.098, 0.10), V(-0.08, 0.104, 0.07), V(-0.152, 0.11, 0.068), gl("W13")], 0.0035, M.cable);
    const io0 = rootPt(-0.150, 0.0, 0.048);
    addLine([io0, V(io0.x, -0.318, 0.02), V(0.168, -0.31, 0.006), V(0.168, -0.11, 0.006), V(0.285, -0.08, 0.006), V(0.362, 0.10, 0.006), V(0.362, 0.19, 0.06), V(0.34, 0.19, 0.06)], 0.004, M.cable);
    for (const k of ["T06", "T07", "W05", "W06"]) { const o = new THREE.Mesh(new THREE.BufferGeometry(), k[0] === "T" ? M.pu : M.puOrange); world.add(o); S.dyn[k] = o; }
  }
  function updateDynLines() {
    const top = (x, y, z) => wpos(robot.j2, V(x, y, z)), tl = (x, y, z) => wpos(robot.tool, V(x, y, z));
    const unplug = S.run.fault && S.run.fault.unplug === "T06";
    const defs = {
      T06: [top(0.045, -0.022, 0.418), top(0.05, -0.024, 0.47), top(0.15, -0.045, 0.49), tl(0, -0.055, T3.tool + 0.03), tl(0, -0.058, 0.09),
        ...(unplug ? [tl(0.01, -0.075, 0.07), tl(0.02, -0.085, 0.055)] : [tl(0, -0.054, 0.072), at("fit_T06_to/base")])],
      T07: [top(0.065, -0.022, 0.418), top(0.07, -0.026, 0.47), top(0.16, -0.05, 0.485), tl(0.006, -0.06, T3.tool + 0.025), tl(0.006, -0.062, 0.08), tl(0.0048, -0.054, 0.053), at("fit_T07_to/base")],
      W05: [top(0.11, 0.022, 0.40), top(0.12, 0.03, 0.46), top(0.17, 0.05, 0.47), tl(0.022, -0.06, T3.tool + 0.02), tl(0.022, -0.06, 0.07), at("con_W05/base")],
      W06: [top(0.10, 0.026, 0.40), top(0.11, 0.036, 0.455), top(0.165, 0.055, 0.46), tl(-0.022, -0.06, T3.tool + 0.02), tl(-0.022, -0.062, 0.08), at("con_W06/base")],
    };
    for (const [k, pts] of Object.entries(defs)) { const o = S.dyn[k]; o.geometry.dispose(); o.geometry = tubeGeo(pts, k[0] === "T" ? 0.002 : 0.0022); }
  }

  // ------------------------------------------------------------------ frames
  function frameAt(t) {
    const n = S.frames.length, u = Math.min(n - 1, Math.max(0, t / FRAME_DT)), i = Math.min(n - 2, Math.floor(u)), s = u - i;
    const a = S.frames[i], b = S.frames[i + 1] || a;
    if (!b || s <= 0) return a;
    const L = (x, y) => x + (y - x) * s;
    return { ...a, q: a.q.map((v, k) => L(v, b.q[k])), grip: L(a.grip, b.grip), gate: L(a.gate, b.gate), pSup: L(a.pSup, b.pSup),
      parts: a.parts.map((p, k) => (Math.abs(p[0] - b.parts[k][0]) > 0.05 ? p : p.map((v, j) => L(v, b.parts[k][j])))) };
  }
  let lastF = null;
  function applyFrame(t) {
    S.t = Math.max(0, Math.min(t, S.meta.duration));
    const f = frameAt(S.t), io = (n) => f.io[IOI[n]] === "1";
    world.updateMatrixWorld(true);
    setRobot(f.q, f.grip);
    S.flap.rotation.y = -f.gate * deg;
    f.parts.forEach((p, i) => { const o = S.partPivots[i]; o.position.set(p[0], p[1], p[2]); o.quaternion.setFromEuler(new THREE.Euler(0, p[4], p[3], "ZYX")); });
    for (const L of S.lamps) L.m.material.emissiveIntensity = (L.sig === "CAM" ? f.cam : io(L.sig)) ? L.k : 0.02;
    M.led.emissiveIntensity = io("R_RUN") && !io("R_ERROR") ? 2 : 0;
    world.updateMatrixWorld(true);
    updateDynLines();
    lastF = f;
  }
  function setRun(id) {
    S.run = RUNS.find((r) => r.id === id) || RUNS[0];
    const res = simulate(S.run.id); S.frames = res.frames; S.meta = res.meta; S.events = res.events;
    applyFrame(0);
  }

  setRun("normal");
  const placed = placeOnFloor(st.scene, world, /^table/);
  return {
    id: "m1", name: "M1 x Epson T3 inspect-and-sort station", short: "INSPECT & SORT / T3", url: BASE + "index.html",
    root: placed.root, size: placed.size, work: placed.work, runs: RUNS.map((r) => ({ id: r.id, label: r.label, fault: !!r.fault })),
    get run() { return S.run; }, get t() { return S.t; }, get duration() { return S.meta.duration; },
    setRun, applyFrame, frame: () => lastF, frameDt: FRAME_DT,
    signals() {
      const f = lastF, io = (n) => f.io[IOI[n]] === "1";
      return { green: io("H_GREEN"), amber: io("H_AMBER"), red: io("H_RED"), good: f.good, reject: f.reject, step: STEPS[f.step] || "", hold: f.fault || (f.err ? `robot error ${f.err}` : ""),
        robotRun: io("R_RUN"), pSup: (f.pSup ?? 1) * 6, extra: f.err ? `robot error ${f.err}` : io("R_READY") ? "robot ready" : io("R_RUN") ? "robot running" : "robot stopped", lines: f.lines, q: f.q };
    },
    robot,
  };
}
