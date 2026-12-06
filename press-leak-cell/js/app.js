// Press-fit + leak-test cell: replays simulated runs (T3 + FabKit gantry + press + leak test) in the browser.
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { T3, TOOL, SHUTTLE, PRESS, SEAL, ESCAPE, TRAY, PLATE, HOUSING, BUSHING, MANIFOLD_B, deg } from "./layout.js";
import { fk } from "./kin.js";
import { simulate, FRAME_DT, SLOTS, trayPocket, fixtureY, tcpOf } from "./sim.js";
import { PLC_IO, ROBOT_IO, IO_NAMES, IO_INFO, STEPS, PROGRAM, RUNS, PARTS, QUIZ, VALVES, ACTUATORS, TUBES, SUPPLY_INFO } from "./data.js";
import { createIso, pidSvg, ACT_INST } from "./iso.js";

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const COL = { air: 0x22d3ee, exh: 0xc084fc, vent: 0x5c5048, trap: 0xfb923c, sig: 0x4ade80, p24: 0xfacc15, m0: 0x60a5fa, off: 0x3a322c };
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const IOI = Object.fromEntries(IO_NAMES.map((n, i) => [n, i]));
const S = { run: null, frames: [], events: [], meta: null, t: 0, playing: false, speed: 1, air: false, elec: false, door: false, explode: 0,
  sel: null, quiz: 0, quizDone: new Set(), named: new Map(), objs: new Map(), pick: [], ghost: new Set(), lamps: [], tubes: {}, cables: {}, dyn: [], ports: {} };

// ------------------------------------------------------------------------------------------------ three
const canvas = $("c3d");
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.toneMapping = THREE.NeutralToneMapping;
const scene = new THREE.Scene();
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture; scene.environmentIntensity = 0.8;
const sun = new THREE.DirectionalLight(0xffffff, 1.5); sun.position.set(2, 4, 3);
scene.add(sun, new THREE.HemisphereLight(0xfff1e6, 0x2a221c, 0.5), new THREE.GridHelper(5, 50, 0x3a322c, 0x27211d));
const camera = new THREE.PerspectiveCamera(36, 1, 0.01, 50);
const controls = new OrbitControls(camera, canvas); controls.enableDamping = true; controls.screenSpacePanning = true;
canvas.addEventListener("contextmenu", (e) => e.preventDefault());
let world;
const Z2Y = (p) => world.localToWorld(V(...p));
const wpos = (obj, local = V()) => world.worldToLocal(obj.localToWorld(local.clone()));
new ResizeObserver(() => { const r = canvas.parentElement.getBoundingClientRect(); renderer.setSize(r.width, r.height, false); camera.aspect = r.width / Math.max(1, r.height); camera.updateProjectionMatrix(); }).observe(canvas.parentElement);

const mat = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.45, metalness: 0.1, ...o });
const M = {
  plate: mat(0x6f747a, { metalness: 0.5, roughness: 0.5 }), alu: mat(0xc9ced4, { metalness: 0.6, roughness: 0.35 }), aluDark: mat(0x3a4048, { metalness: 0.5, roughness: 0.4 }),
  t3White: mat(0xe9e8e3, { roughness: 0.5 }), t3Grey: mat(0x9aa0a6), t3Dark: mat(0x1d2125, { roughness: 0.6 }), t3Blue: mat(0x2350d8),
  chrome: mat(0xf2f4f6, { metalness: 1, roughness: 0.15 }), led: mat(0x7a3a05, { emissive: 0xff9020, emissiveIntensity: 0 }),
  brass: mat(0xc9a13b, { metalness: 0.9, roughness: 0.3 }), poly: mat(0xbfd8e8, { transparent: true, opacity: 0.16, roughness: 0.1, depthWrite: false }),
  acrylic: mat(0xdfe9f0, { transparent: true, opacity: 0.25, roughness: 0.05, depthWrite: false }), rubber: mat(0x1b1b1b, { roughness: 0.9 }),
  pom: mat(0xece8e0, { roughness: 0.6 }), pu: mat(0x2f6fd6, { roughness: 0.55 }), cable: mat(0x2b2f36, { roughness: 0.7 }), sensor: mat(0x30343a, { metalness: 0.4 }),
};
const ghostOf = (m) => { if (!m.userData.ghost) { const g = m.clone(); g.transparent = true; g.opacity = 0.09; g.depthWrite = false; g.emissive?.setHex(0); m.userData.ghost = g; } return m.userData.ghost; };
function register(obj, inst) {
  obj.userData.inst = inst; if (!S.objs.has(inst)) S.objs.set(inst, []); S.objs.get(inst).push(obj);
  obj.traverse((o) => { if (o.isMesh) { o.userData.inst = inst; S.pick.push(o); if (!inst.startsWith("line:")) S.ghost.add(o); } });
}
function box(w, d, h, m, x, y, z, parent) { const o = new THREE.Mesh(new THREE.BoxGeometry(w, d, h), m); o.position.set(x, y, z); parent.add(o); return o; }
function cyl(r, z0, z1, m, x, y, parent, seg = 32) { const o = new THREE.Mesh(new THREE.CylinderGeometry(r, r, z1 - z0, seg), m); o.rotation.x = Math.PI / 2; o.position.set(x, y, (z0 + z1) / 2); parent.add(o); return o; }
function ring(ro, ri, h, m) { const sh = new THREE.Shape(); sh.absarc(0, 0, ro, 0, Math.PI * 2); const hole = new THREE.Path(); hole.absarc(0, 0, ri, 0, Math.PI * 2, true); sh.holes.push(hole); return new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth: h, bevelEnabled: false, curveSegments: 32 }), m); }
const group = (parent = world) => { const g = new THREE.Group(); parent.add(g); return g; };

// ------------------------------------------------------------------------------------------------ loading
const R = {};          // robot parts
const GP = {};         // animation pivots
async function init() {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const prog = (e) => { if (e.total) $("loading").textContent = `Loading model ... ${Math.round(100 * e.loaded / e.total)} %`; };
  const [st, t3, ports] = await Promise.all([loader.loadAsync("./assets/station.glb", prog), loader.loadAsync("./assets/t3.glb"), fetch("./assets/ports.json").then((r) => r.json())]);
  S.ports = ports;
  scene.add(st.scene); world = st.scene.getObjectByName("ZupToYup");
  const jn = st.parser.json.nodes;
  for (const o of [...world.children]) {
    const a = st.parser.associations.get(o), name = a && a.nodes !== undefined ? jn[a.nodes].name : o.name;
    o.userData.name = name; S.named.set(name, o);
    o.traverse((m) => { if (m.isMesh) m.castShadow = true; });
    let inst = name.startsWith("line_") ? "line:" + name.slice(5).replace(/_\d+$/, "") : name.startsWith("t3gb:") ? "t3" : name.replace(/\/.*$/, "");
    if (/^[FN]\d{3}_/.test(inst)) inst = "fastener:" + inst;
    if (/^(leg|railX|railY)/.test(inst)) inst = "table";
    if (/^(t3ga|t3gaf|t3dp)/.test(inst)) inst = "t3";
    if (/^part_\d/.test(inst)) inst = "housing";
    register(o, inst);
  }
  buildPivots();
  buildRobot(t3);
  buildAdditions();
  findLamps();
  buildLines();
  for (const m of S.ghost) m.userData.mat0 = m.material;
  S.iso = createIso($("iso"), { onPick: (i) => select(i) });
  $("pidBody").innerHTML = pidSvg();
  setupUI(); setPreset("overview");
  $("loading").classList.add("hidden");
  await loadRun(RUNS[0].id);
  requestAnimationFrame(loop);
}

// ------------------------------------------------------------------------------------------------ pivots
// Moving links are re-parented under pivot groups; meshopt baked offsets into the node transforms, so
// translations are applied to pivots that start at the identity (rotations only where the origin is known).
function buildPivots() {
  GP.gx = group(); GP.gz = group(GP.gx); GP.gjl = group(GP.gz); GP.gjr = group(GP.gz); GP.gxh = group();
  GP.shB = group(); GP.fix = group(); GP.tool = group();      // the tool group moves under the quill later; its local frame stays the tool frame
  const axisPivots = {};
  const nodes = [...world.children];
  // first pass: links with a joint axis get their own pivot (inside their group, if any)
  for (const o of nodes) {
    const e = o.userData, n = e.name || "";
    if (!n.includes("/") || n.startsWith("t3gb:")) continue;
    const parentKey = e.group === "tool" ? "tool" : e.group;
    if (e.axis && !["rail/carriage"].includes(n)) {
      const p = new THREE.Group(); p.userData.axis = V(...e.axis); p.userData.lim = e.lim; (GP[parentKey] || world).add(p); axisPivots[n] = p;
    }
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
  // housings: pivots at their magazine slots (the M1 parts were shifted with the module)
  S.housings = SLOTS.map((sl, i) => {
    const node = S.named.get(`part_${i + 1}/base`), g = group(); g.position.set(sl[0], sl[1], sl[2]); g.quaternion.setFromAxisAngle(V(0, 1, 0), sl[3]);
    world.updateMatrixWorld(true); g.attach(node); return g;
  });
}
const setAxis = (name, v) => { const p = GP.ax[name]; if (p) p.position.copy(p.userData.axis).multiplyScalar(v); };

// ------------------------------------------------------------------------------------------------ robot
function buildRobot(gltf) {
  const root = group(); root.position.set(T3.x, T3.y, T3.riser); root.rotation.z = T3.face;
  const j1 = new THREE.Group(); root.add(j1); const j2 = new THREE.Group(); j2.position.set(T3.L1, 0, 0); j1.add(j2);
  const quill = group(); quill.add(GP.tool);
  const mats = { mat_0: M.t3White, mat_1: M.led, mat_2: M.t3Grey, mat_3: M.t3Dark, mat_4: M.t3Blue, mat_5: M.chrome };
  for (const [name, parent, pos] of [["NAUO1", root, [-0.145, 0, 0]], ["NAUO2", j1, [0, 0, 0.1923]], ["NAUO3", j2, [0.175, 0, 0.2392]], ["NAUO4", quill, [0, 0, 0.32]], ["NAUO5", j1, [0, 0, 0.4103]]]) {
    const o = gltf.scene.getObjectByName(name);
    o.traverse((m) => { if (m.isMesh) { m.material = mats[m.material.name] || m.material; m.castShadow = true; } });
    o.position.set(...pos); o.quaternion.setFromAxisAngle(V(1, 0, 0), Math.PI / 2); o.scale.set(1, 1, 1); parent.add(o);
  }
  const riser = group(root); const Rz = T3.riser, cx = -0.05;
  box(0.23, 0.18, 0.012, M.alu, cx, 0, -Rz + 0.006, riser); box(0.23, 0.18, 0.012, M.alu, cx, 0, -0.006, riser);
  for (const x of [cx - 0.095, cx + 0.095]) for (const y of [-0.07, 0.07]) box(0.04, 0.04, Rz - 0.024, M.alu, x, y, -Rz / 2, riser);
  register(riser, "riser");
  // dual tool: shaft clamp, tool bar, spacer for tool B
  const tb = group(GP.tool);
  cyl(0.016, -0.025, 0, M.aluDark, 0, 0, tb); box(0.13, 0.032, 0.012, M.aluDark, 0, 0, -0.031, tb); cyl(0.018, -0.052, -0.037, M.aluDark, TOOL.B.off[0], 0, tb);
  for (const o of [root, j1, j2, quill]) o.traverse((m) => { if (m.isMesh && !m.userData.inst) { m.userData.inst = "t3"; S.pick.push(m); S.ghost.add(m); } });
  S.objs.set("t3", [root, quill]);
  Object.assign(R, { root, j1, j2, quill });
}
function setRobot(q) {
  R.j1.rotation.z = q[0]; R.j2.rotation.z = q[1];
  const k = fk(q); R.quill.position.set(k.tcp[0], k.tcp[1], k.tcp[2]); R.quill.rotation.z = k.yaw;
}

// ------------------------------------------------------------------------------------------------ fixed and moving additions
function buildAdditions() {
  const P1 = [SHUTTLE.x, SHUTTLE.yP1];
  // base plate
  const plate = group(); box(PLATE.w, PLATE.d, PLATE.t, M.plate, 0, 0, -PLATE.t / 2, plate); register(plate, "plate");
  // nest pad in place of the M1 turntable
  const pad = group(); box(0.082, 0.038, 0.021, M.aluDark, SLOTS[0][0], SLOTS[0][1], 0.0105, pad); cyl(0.017, 0.021, 0.042, M.alu, SLOTS[0][0], SLOTS[0][1], pad); register(pad, "lane_in");
  // fixture on the shuttle: plate, V-seat, O-ring; yoke from the rod of cylinder B
  const fx = group(GP.fix);
  box(0.12, 0.07, 0.006, M.aluDark, P1[0], P1[1], SHUTTLE.carriageTop + 0.003, fx);
  cyl(0.026, SHUTTLE.carriageTop + 0.006, SHUTTLE.seat, M.alu, P1[0], P1[1], fx, 40);
  const oring = new THREE.Mesh(new THREE.TorusGeometry(0.017, 0.0015, 8, 40), M.rubber); oring.position.set(P1[0], P1[1], SHUTTLE.seat + 0.0005); fx.add(oring);
  const yk = SHUTTLE.yP1 - SHUTTLE.yoke;
  box(0.135, 0.016, 0.012, M.aluDark, (SHUTTLE.cylX + 0.07) / 2, yk, SHUTTLE.cylZ, fx);
  box(0.016, P1[1] - yk - 0.03, 0.012, M.aluDark, 0.07, (yk + P1[1] - 0.035) / 2, SHUTTLE.cylZ, fx);
  register(fx, "fixture");
  // shuttle: support rail and slider for cylinder B, rear block of cylinder A
  const sh = group(); box(0.03, 0.42, 0.008, M.alu, SHUTTLE.cylX, 0.0, 0.004, sh); box(0.05, 0.03, SHUTTLE.cylZ - 0.0225, M.aluDark, SHUTTLE.cylX, 0.385, (SHUTTLE.cylZ - 0.0225) / 2, sh); register(sh, "shA");
  const sl = group(GP.shB); box(0.05, 0.06, SHUTTLE.cylZ - 0.0225 - 0.008, M.aluDark, SHUTTLE.cylX, 0.10, 0.008 + (SHUTTLE.cylZ - 0.0305) / 2, sl); register(sl, "shB");
  // press head with test port and pressure transducer -BP1, on the rod pivot
  const head = group(GP.ax["press/rod"] || world);
  const hx = PRESS.x, hy = PRESS.y, rodTip = PRESS.top + 0.164 - 0.225;
  cyl(0.028, 0.110, rodTip - 0.058, M.alu, hx, hy, head, 40); cyl(0.010, 0.106, 0.110, M.rubber, hx, hy, head);
  const bp = group(head); cyl(0.009, 0, 0.05, M.sensor, 0, 0, bp); bp.rotation.y = Math.PI / 2; bp.position.set(hx + 0.028, hy, 0.118);
  register(head, "press"); register(bp, "bp1");
  // seal plug riser block and rubber plug on the seal plate (pushes -x into the side port)
  const sb = group(); box(0.07, 0.06, SEAL.z - 0.018, M.aluDark, SEAL.x0 - 0.035, SEAL.y, (SEAL.z - 0.018) / 2, sb); register(sb, "seal");
  const plug = group(GP.ax["seal/plate"] || world); const pm = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.006, 24), M.rubber); pm.rotation.z = Math.PI / 2; pm.position.set(SEAL.x0 - 0.078, SEAL.y, SEAL.z); plug.add(pm); register(plug, "seal");
  // bushing magazine tube, escapement block, pick nest
  const mg = group();
  const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, ESCAPE.tubeTop - ESCAPE.z - 0.012, 32, 1, true), M.acrylic); tube.rotation.x = Math.PI / 2; tube.position.set(ESCAPE.x, ESCAPE.tubeY, (ESCAPE.tubeTop + ESCAPE.z + 0.012) / 2); mg.add(tube);
  box(0.05, 0.13, ESCAPE.z, M.aluDark, ESCAPE.x, (ESCAPE.tubeY + ESCAPE.pickY) / 2 - 0.01, ESCAPE.z / 2, mg);
  box(0.04, 0.012, 0.01, M.pom, ESCAPE.x, ESCAPE.pickY - 0.014, ESCAPE.z + 0.005, mg);
  register(mg, "magazine");
  // tray on a stand
  const tr = group(); box(0.21, 0.16, TRAY.seat - 0.012, M.aluDark, TRAY.x, TRAY.y, (TRAY.seat - 0.012) / 2, tr);
  box(0.20, 0.15, 0.012, M.pom, TRAY.x, TRAY.y, TRAY.seat - 0.006, tr);
  for (let i = 0; i < 6; i++) { const [x, y] = trayPocket(i); const r = new THREE.Mesh(new THREE.TorusGeometry(0.021, 0.0015, 6, 40), M.aluDark); r.position.set(x, y, TRAY.seat + 0.001); tr.add(r); }
  register(tr, "tray");
  // manifold B mounting plate, regulator bracket
  const mb = group(); box(0.24, 0.08, 0.006, M.aluDark, MANIFOLD_B.x, MANIFOLD_B.y, 0.003, mb); register(mb, "mvB");
  // bushings
  S.bushings = Array.from({ length: 8 }, () => { const b = ring(BUSHING.d / 2, BUSHING.id / 2, BUSHING.h, M.brass); const g = group(); g.add(b); register(g, "bushing"); return g; });
}

// ------------------------------------------------------------------------------------------------ lamps
function findLamps() {
  for (const n of ["stack/base"]) S.named.get(n)?.traverse((m) => {
    if (!m.isMesh) return; const nm = m.material.name;
    const sig = /green/.test(nm) ? "H_GREEN" : /amber|orange/.test(nm) ? "H_AMBER" : /red/.test(nm) ? "H_RED" : null; if (!sig) return;
    m.material = m.material.clone(); m.material.emissive = new THREE.Color(sig === "H_GREEN" ? 0x22ff66 : sig === "H_AMBER" ? 0xffb020 : 0xff3030);
    S.lamps.push({ m, sig, k: /lamp|led/.test(nm) ? 3 : 1.2 });
  });
  S.named.get("cam2/base")?.traverse((m) => { if (m.isMesh && m.material.name === "lamp_white") { m.material = m.material.clone(); m.material.emissive = new THREE.Color(0xffffff); S.lamps.push({ m, sig: "CAM_TRIG", k: 4 }); } });
}

// ------------------------------------------------------------------------------------------------ tubes and cables
const nodeCentre = (name) => { const o = S.named.get(name); if (!o) return null; const b = new THREE.Box3().setFromObject(o); return world.worldToLocal(b.getCenter(V())); };
function portPos(key, f) {           // world position of a port, following its group's motion in frame f
  if (key.startsWith("node:")) return nodeCentre(key.slice(5));
  if (key.startsWith("rb:")) { const [x, y, z] = key.slice(3).split(",").map(Number); return wpos(R.root, V(x, y, z - T3.riser)); }
  if (key.startsWith("j2:")) { const [x, y, z] = key.slice(3).split(",").map(Number); return wpos(R.j2, V(x, y, z)); }
  if (key.startsWith("xyz:")) return V(...key.slice(4).split(",").map(Number));
  const p = S.ports[key]; if (!p) return null;
  const v = V(...p.p);
  if (p.group === "tool" || p.group === "tajl" || p.group === "tajr") return wpos(GP.tool, v);
  if (p.group === "fix") v.add(GP.fix.position); if (p.group === "shB") v.add(GP.shB.position);
  return v;
}
// floor routing: up/down to the plate duct height, across, back up
function route(a, b, { z = 0.006, mid = null, out = 0.02 } = {}) {
  if (!a || !b) return null;
  const pts = [a, V(a.x, a.y, Math.max(z, Math.min(a.z, a.z - out))), V(a.x, a.y, z)];
  if (mid) for (const m of mid) pts.push(V(m[0], m[1], z));
  pts.push(V(b.x, b.y, z), V(b.x, b.y, Math.max(z, b.z - out)), b);
  return pts.filter((p, i, arr) => !i || p.distanceTo(arr[i - 1]) > 0.002);
}
function curveMesh(pts, r, m) { const c = new THREE.CatmullRomCurve3(pts, false, "centripetal"); return new THREE.TubeGeometry(c, Math.max(24, pts.length * 10), r, 6, false); }
const VA = (i) => { const x = -0.2115 - 0.019 * i + 0.35; return [`xyz:${x},0.19392,0.382`, `xyz:${x},0.177,0.382`]; };   // M1 terminal station i: port 4, port 2
const MB = (k) => [`mvB.st${k}_4`, `mvB.st${k}_2`];
const TUBE_DEFS = [
  // [tube, from, to, dynamic?, mid points]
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
// arm-side gripper lines (robot tools): from the top of arm 2 down along the shaft to the gripper ports
const ARM_DEFS = [["T22", "t3ga.port_close", -0.03], ["T23", "t3ga.port_open", -0.02], ["T24", "tb:close", 0.02], ["T25", "tb:open", 0.03]];
function buildLines() {
  for (const [id, a, b, dyn, o] of TUBE_DEFS) {
    const m = new THREE.Mesh(new THREE.BufferGeometry(), M.pu.clone()); m.userData.base = M.pu; world.add(m); register(m, `line:${id}`);
    (S.tubes[id] ||= []).push(m); S.dyn.push({ m, a, b, dyn, o, id });
  }
  for (const [id, port, dy] of ARM_DEFS) {
    const m = new THREE.Mesh(new THREE.BufferGeometry(), M.pu.clone()); m.userData.base = M.pu; world.add(m); register(m, `line:${id}`);
    (S.tubes[id] ||= []).push(m); S.dyn.push({ m, arm: port, dy, id, dyn: true });
  }
  for (const [name, o] of S.named) if (/^line_(T0[0-3]$|W|X)/.test(name)) {
    const id = name.slice(5);
    o.traverse((m) => { if (m.isMesh) { m.userData.base = m.material; m.material = m.material.clone(); } });
    if (id.startsWith("T")) (S.tubes[id] ||= []).push(o); else (S.cables[id] ||= []).push(o);
  }
  // new cables: robot I/O, camera, light curtain, transducer, interlock (static routes into the cabinet)
  const cab = [0.70, 0.19, 0.06];
  const cables = [
    ["W20", "rb:-0.150,0.0,0.048", cab, [[-0.20, -0.33], [0.62, -0.33], [0.75, -0.1]]], ["W21", "cam2.m12", cab, [[-0.30, -0.10], [0.62, -0.32], [0.76, -0.1]]],
    ["W22", "xyz:-0.72,-0.15,0.03", cab, [[-0.72, -0.385], [0.63, -0.385], [0.77, -0.1]]], ["W23", "xyz:0.13,-0.074,0.12", cab, [[0.20, -0.12], [0.60, -0.12], [0.74, 0.0]]],
  ];
  for (const [id, a, b, mid] of cables) {
    const m = new THREE.Mesh(curveMesh(route(portPos(a), V(...b), { mid }), 0.003, M.cable), M.cable.clone()); m.userData.base = M.cable; world.add(m); register(m, `line:${id}`);
    (S.cables[id] ||= []).push(m);
  }
}
function headPort() { const h = GP.ax["press/rod"]; const v = V(PRESS.x + 0.03, PRESS.y + 0.02, 0.118); if (h) v.add(h.position); return v; }
function toolBPort(which) { return wpos(GP.tool, V(TOOL.B.off[0] + 0.03, -0.035, which === "close" ? -0.075 : -0.065)); }
function updateLines(force = false) {
  for (const d of S.dyn) {
    if (!d.dyn && d.built && !force) continue;
    let pts;
    if (d.arm) {
      const top = (x, y, z) => wpos(R.j2, V(x, y, z)), tl = (x, y, z) => wpos(GP.tool, V(x, y, z));
      const end = d.arm.startsWith("tb:") ? toolBPort(d.arm.slice(3)) : portPos(d.arm);
      pts = [top(0.05, d.dy, 0.418), top(0.06, d.dy, 0.47), top(0.16, d.dy * 1.5, 0.48), tl(0, 0.045 + d.dy, 0.05), tl(0, 0.04 + d.dy, -0.03), end];
    } else {
      const b = d.b === "head" ? headPort() : portPos(d.b);
      pts = route(portPos(d.a), b, d.o);
    }
    if (!pts) continue;
    d.m.geometry.dispose(); d.m.geometry = curveMesh(pts, d.id === "T01" || d.id === "T01B" ? 0.003 : 0.002); d.built = true;
  }
}

// ------------------------------------------------------------------------------------------------ explode
function applyExplode() {
  const k = S.explode;
  if (!S.exBase) {
    S.exBase = [];
    for (const o of world.children) {
      const n = o.userData.name || "";
      if (!n || /^(leg|railX|railY|line_)/.test(n) || o.isGroup) continue;
      const b = new THREE.Box3().setFromObject(o); if (b.isEmpty()) continue;
      const c = world.worldToLocal(b.getCenter(V())); S.exBase.push({ o, p0: o.position.clone(), d: c.sub(V(0, 0, 0.1)).multiplyScalar(0.8) });
    }
  }
  for (const e of S.exBase) e.o.position.copy(e.p0).addScaledVector(e.d, k);
  for (const d of S.dyn) d.m.visible = k < 0.01;
  for (const list of Object.values(S.cables)) for (const o of list) o.visible = k < 0.01;
}

// ------------------------------------------------------------------------------------------------ views
const keepAir = /^(vt|y\d|qm\d+|mvB|dv|frl|az2|gripper|cyl_|clamp|shA|shB|press|seal|esc|t3|fit_|line:T|bp1)/;
const keepElec = /^(b\d|kf1|ai1|xd1|tb1|fc1|stack|estop|buttons|con_|gland_|line:[WX]|lc|cam2|bp1|dv)/;
function applyViewMode() {
  const on = S.air || S.elec;
  for (const m of S.ghost) { const i = m.userData.inst || ""; const keep = (S.air && keepAir.test(i)) || (S.elec && keepElec.test(i)); m.material = on && !keep ? ghostOf(m.userData.mat0) : m.userData.mat0; }
  if (S.sel) highlight(S.sel);
}
function colourLines(f, io) {
  const st = f.lines.split(","), byId = Object.fromEntries(TUBES.map((k, i) => [k, st[i]]));
  for (const [id, list] of Object.entries(S.tubes)) for (const o of list) o.traverse((m) => {
    if (!m.isMesh) return; const s = byId[id] || "vent";
    if (S.air) { const c = COL[s] ?? COL.vent; m.material.color.setHex(c); m.material.emissive?.setHex(s === "vent" ? 0 : c); if (m.material.emissive) m.material.emissiveIntensity = 0.7; }
    else { m.material.color.copy(m.userData.base.color); m.material.emissive?.setHex(0); }
  });
  const sigOf = { W01: io("X_RET"), W02: io("X_EXT"), W07: io("PART_IN"), W09: ["Y_X", "Y_Z", "Y_GCLOSE", "Y_GOPEN", "Y_CLAMP", "Y_SHA"].some(io), W10: io("ESTOP_OK"), W11: io("START") || io("RESET"),
    W20: ["R_RUN", "R_INS_REQ", "R_UNL_REQ", "R_READY", "R_INS_DONE", "R_UNL_DONE"].some(io), W21: io("CAM_TRIG") || io("CAM_OK"), W22: io("LC_CLEAR"), W23: f.pt > 0.05 };
  for (const [id, list] of Object.entries(S.cables)) {
    const core = (id.match(/_(\d+)$/) || [])[1], base = id.replace(/_\d+$/, "");
    const c = !S.elec ? null : core === "1" || id.startsWith("X") ? COL.p24 : core === "3" ? COL.m0 : sigOf[base] ? COL.sig : COL.off;
    for (const o of list) o.traverse((m) => { if (!m.isMesh) return; if (c !== null) { m.material.color.setHex(c); m.material.emissive?.setHex(c === COL.off ? 0 : c); if (m.material.emissive) m.material.emissiveIntensity = 0.6; } else { m.material.color.copy(m.userData.base.color); m.material.emissive?.setHex(0); } });
  }
}

// ------------------------------------------------------------------------------------------------ selection
function highlight(inst) {
  for (const m of S.pick) {
    const sel = m.userData.inst === inst;
    if (sel && !m.userData.hl) { m.userData.hl = m.material; m.material = m.material.clone(); m.material.emissive = new THREE.Color(0xb08a00); m.material.emissiveIntensity = 0.9; m.material.opacity = 1; m.material.transparent = false; m.material.depthWrite = true; }
    else if (!sel && m.userData.hl) { m.material = m.userData.hl; m.userData.hl = null; }
  }
}
function select(inst) {
  for (const m of S.pick) if (m.userData.hl) { m.material = m.userData.hl; m.userData.hl = null; }
  S.sel = inst; highlight(inst); S.iso.highlight(inst);
  if ($("tab-quiz").dataset.active === "1") { checkQuiz(inst); return; }
  showTab("part"); $("tab-part").innerHTML = partHtml(inst);
}
function partHtml(inst) {
  if (inst.startsWith("line:")) {
    const id = inst.slice(5), v = VALVES.find((x) => x.out2 === id || x.out4 === id);
    const txt = SUPPLY_INFO[id] || (v ? `${id}: ${v.tag} port ${v.out2 === id ? 2 : 4} -> ${ACTUATORS[v.act]?.tag || "test volume"} (${v.desc})` : `${id}: cable`);
    return `<h3>${esc(id)}</h3><p>${esc(txt)}</p>`;
  }
  if (inst.startsWith("fastener:")) return `<h3>${esc(inst.slice(9))}</h3><p>Fastener (FabKit M1).</p>`;
  const v = VALVES.find((x) => x.id === inst);
  if (v) return `<h3><span class="tag">${esc(v.tag)}</span> ${esc(v.type === "C" ? "5/3 closed-centre valve" : v.type === "D" ? "5/2 bistable valve" : v.type === "F" ? "5/2 valve used as 3/2" : "5/2 valve, spring return")}</h3><p>${esc(v.desc)}</p><p class="dim">Manifold ${v.mf}, coils: ${esc(Object.values(v.coils).join(", "))}</p>`;
  const p = PARTS[inst];
  if (!p) return `<h3>${esc(inst)}</h3><p class="dim">FabKit component.</p>`;
  return `<h3>${p[0] ? `<span class="tag">${esc(p[0])}</span> ` : ""}${esc(p[1])}</h3><p>${esc(p[2])}</p><p class="dim">instance: ${esc(inst)}</p>`;
}
const ray = new THREE.Raycaster(), mouse = new THREE.Vector2(); let down = null;
canvas.addEventListener("pointerdown", (e) => { down = [e.clientX, e.clientY]; });
canvas.addEventListener("pointerup", (e) => {
  if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 4 || e.button !== 0) return;
  const r = canvas.getBoundingClientRect(); mouse.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  ray.setFromCamera(mouse, camera);
  const hits = ray.intersectObjects(S.pick.filter((m) => m.visible && !(m.material.transparent && m.material.opacity < 0.2)), false);
  if (hits.length) select(hits[0].object.userData.inst);
});

// ------------------------------------------------------------------------------------------------ frames
async function loadRun(id) {
  S.run = RUNS.find((r) => r.id === id);
  const res = simulate(id); S.frames = res.frames; S.events = res.events; S.meta = res.meta;
  S.t = 0; S.playing = false; $("play").textContent = "Play";
  $("bannerLabel").textContent = S.run.label; $("bannerLabel").classList.toggle("fault", !!S.run.fault);
  $("bannerText").textContent = S.run.explain;
  S.bushings.forEach((b, i) => { b.visible = i < res.frames[0].B.length; });
  renderRunLog(); renderSeq(); S.leakCycles = leakCycles(); applyFrame(0);
}
function frameAt(t) {
  const n = S.frames.length, u = Math.min(n - 1, Math.max(0, t / FRAME_DT)), i = Math.min(n - 2, Math.floor(u)), s = u - i, a = S.frames[i], b = S.frames[i + 1] || a;
  if (s <= 0) return a;
  const L = (x, y) => x + (y - x) * s, LP = (A, B) => A.map((p, k) => (Math.abs(p[0] - B[k][0]) + Math.abs(p[1] - B[k][1]) > 0.05 ? p : p.map((v, j) => L(v, B[k][j]))));
  return { ...a, q: a.q.map((v, k) => L(v, b.q[k])), act: Object.fromEntries(Object.entries(a.act).map(([k, v]) => [k, L(v, b.act[k])])), H: LP(a.H, b.H), B: LP(a.B, b.B), pt: L(a.pt, b.pt) };
}
const ioOf = (f) => (n) => f.io[IOI[n]] === "1";
function applyFrame(t) {
  S.t = Math.max(0, Math.min(t, S.meta.duration));
  const f = frameAt(S.t), io = ioOf(f), A = f.act;
  setRobot(f.q);
  GP.gx.position.set(-0.2 * A.gx, 0, 0); GP.gxh.position.set(-0.1 * A.gx, 0, 0); GP.gz.position.set(0, 0, -0.075 * A.gz);
  GP.gjl.position.set(0, -0.006 * A.gjaw, 0); GP.gjr.position.set(0, 0.006 * A.gjaw, 0);
  GP.shB.position.set(0, -0.1 * A.shA, 0); GP.fix.position.set(0, fixtureY(A.shA, A.shB) - SHUTTLE.yP1, 0);
  setAxis("shA/rod", 0.1 * A.shA); setAxis("shB/rod", 0.1 * A.shB);
  setAxis("clampF/plate", 0.025 * A.clamp); setAxis("clampB/plate", 0.025 * A.clamp);
  setAxis("press/rod", 0.05 * A.press); setAxis("seal/plate", 0.025 * A.seal); setAxis("esc/plate", ESCAPE.stroke * A.esc);
  setAxis("t3ga/jaw_l", -0.004 * A.ta); setAxis("t3ga/jaw_r", -0.004 * A.ta);   // the joint axis points outwards (opening)
  for (const o of GP.tbjl || []) o.position.y = o.userData.y0 - 0.006 * A.tb; for (const o of GP.tbjr || []) o.position.y = o.userData.y0 + 0.006 * A.tb;
  f.H.forEach((p, i) => { const g = S.housings[i]; g.position.set(p[0], p[1], p[2]); g.quaternion.setFromEuler(new THREE.Euler(0, p[4], p[3], "ZYX")); });
  f.B.forEach((p, i) => { const g = S.bushings[i]; if (!g) return; g.position.set(p[0], p[1], p[2]); });
  for (const L of S.lamps) L.m.material.emissiveIntensity = io(L.sig) ? L.k : 0.02;
  M.led.emissiveIntensity = io("R_RUN") && !f.err ? 2 : 0;
  const door = S.named.get("cab/door"); if (door) door.visible = !S.door;
  updateLines(); colourLines(f, io);
  S.iso.update({ lines: Object.fromEntries(TUBES.map((k, i) => [k, f.lines.split(",")[i]])), spool: f.spool, io, act: A, pt: f.pt });
  updateUI(f, io);
}

// ------------------------------------------------------------------------------------------------ UI
const PRESETS = {
  overview: [[-0.95, -1.35, 1.05], [0.0, -0.02, 0.12]], robot: [[-0.75, -0.75, 0.62], [-0.20, -0.05, 0.15]], tool: null,
  fixture: [[0.30, -0.48, 0.30], [0.10, -0.17, 0.06]], press: [[0.42, -0.42, 0.42], [0.12, -0.07, 0.18]], gantry: [[0.75, -0.75, 0.70], [0.25, 0.05, 0.25]],
  bushings: [[-0.55, -0.20, 0.36], [-0.26, 0.10, 0.08]], tray: [[-0.80, -0.45, 0.42], [-0.54, -0.02, 0.05]], valves: [[0.55, -0.80, 0.30], [0.40, -0.33, 0.05]],
};
function setPreset(name) {
  let p = PRESETS[name];
  if (name === "tool") { const t = tcpOf(frameAt(S.t || 0).q, "A"); p = [[t[0] - 0.25, t[1] - 0.20, t[2] + 0.18], [t[0], t[1], t[2] + 0.02]]; }
  camera.position.copy(Z2Y(p[0])); controls.target.copy(Z2Y(p[1])); controls.update();
}
function showTab(name) {
  document.querySelectorAll("#tabs button").forEach((b) => b.classList.toggle("on", b.dataset.tab === name));
  document.querySelectorAll(".tab").forEach((d) => d.classList.toggle("on", d.id === `tab-${name}`));
  $("tab-quiz").dataset.active = name === "quiz" ? "1" : "0";
}
function setupUI() {
  for (const r of RUNS) $("runSel").add(new Option(r.label, r.id));
  $("runSel").onchange = () => loadRun($("runSel").value);
  const tog = (id, key) => { $(id).onclick = () => { S[key] = !S[key]; $(id).classList.toggle("on", S[key]); applyViewMode(); applyFrame(S.t); }; };
  tog("tAir", "air"); tog("tElec", "elec");
  $("tDoor").onclick = () => { S.door = !S.door; $("tDoor").classList.toggle("on", S.door); $("tDoor").textContent = S.door ? "Show cabinet door" : "Hide cabinet door"; applyFrame(S.t); };
  $("tPid").onclick = () => $("pid").classList.toggle("hidden"); $("pidClose").onclick = () => $("pid").classList.add("hidden");
  $("explode").oninput = (e) => { S.explode = +e.target.value; applyExplode(); };
  for (const name of Object.keys(PRESETS)) { const b = document.createElement("button"); b.textContent = name[0].toUpperCase() + name.slice(1); b.onclick = () => setPreset(name); $("presets").append(b); }
  document.querySelectorAll("#tabs button").forEach((b) => { b.onclick = () => showTab(b.dataset.tab); });
  $("play").onclick = togglePlay;
  $("nextStep").onclick = () => { const i0 = Math.round(S.t / FRAME_DT), s0 = S.frames[Math.min(i0, S.frames.length - 1)].step; const j = S.frames.findIndex((f, i) => i > i0 && f.step !== s0); applyFrame(j < 0 ? S.meta.duration : S.frames[j].t); };
  $("speed").onchange = (e) => { S.speed = +e.target.value; };
  $("scrub").oninput = (e) => { S.playing = false; $("play").textContent = "Play"; applyFrame(+e.target.value / 1000 * S.meta.duration); };
  $("isoFit").onclick = () => S.iso.fit();
  $("isoBig").onclick = () => { $("dock").classList.toggle("big"); $("isoBig").textContent = $("dock").classList.contains("big") ? "Shrink" : "Enlarge"; };
  window.addEventListener("keydown", (e) => { if (e.code === "Space" && e.target.tagName !== "SELECT") { e.preventDefault(); togglePlay(); } });
  buildIoTab(); buildRobotTab(); renderQuiz();
  $("tab-leak").innerHTML = `<h4>Test pressure -BP1 (AI0)</h4><canvas id="leakChart" class="chart" width="640" height="380"></canvas>
    <div class="sub">Fill 0.4 s to 2.0 bar, settle 0.5 s, measure the decay for 1.0 s; NG if it falls by 8 mbar or more.</div><div class="verdicts" id="verdicts"></div>`;
}
function togglePlay() { if (S.t >= S.meta.duration - 1e-6) S.t = 0; S.playing = !S.playing; $("play").textContent = S.playing ? "Pause" : "Play"; }
function buildIoTab() {
  const cell = (r, out) => `<div class="io ${out ? "out" : ""}" data-io="${r[0]}" title="${esc(IO_INFO[r[0]] || "")}"><span>${r[0]}</span><span class="a">${r[1]}</span></div>`;
  $("tab-io").innerHTML = `<h4>PLC -KF1 inputs</h4><div class="iogrid">${PLC_IO.filter((r) => r[1].startsWith("DI")).map((r) => cell(r)).join("")}</div>
    <h4>PLC -KF2 analog</h4><div class="iogrid"><div class="io"><span>P_TEST</span><span class="a" id="aiVal">AI0</span></div></div>
    <h4>PLC -KF1 outputs</h4><div class="iogrid">${PLC_IO.filter((r) => r[1].startsWith("DO")).map((r) => cell(r, true)).join("")}</div>
    <h4>Robot controller (T3 standard I/O)</h4><div class="iogrid">${ROBOT_IO.map((r) => cell(r, r[1].startsWith("Out"))).join("")}</div>`;
  S.ioCells = [...document.querySelectorAll("[data-io]")];
}
function buildRobotTab() {
  $("tab-robot").innerHTML = `<div class="sub" id="rdisp"></div><h4>SPEL+ program (illustrative)</h4><div class="prog" id="prog">${PROGRAM.map(([, s], i) => `<div data-l="${i}">${esc(s)}</div>`).join("")}</div>
    <h4>Joints</h4><div class="joints" id="joints"></div><div class="kv" id="tcp"></div>`;
  S.progLines = [...document.querySelectorAll("#prog div")];
  $("joints").innerHTML = ["J1", "J2", "J3", "J4"].map((j) => `<span>${j}</span><div class="bar"><i id="bar${j}"></i></div><span class="mono" id="val${j}"></span>`).join("");
}
function renderSeq() {
  $("tab-seq").innerHTML = `<h4>Fixture sequence (timeline)</h4><table class="seq">${STEPS.map((s) => `<tr data-s="${s.split(" ")[0]}"><td class="tag">${s.split(" ")[0]}</td><td>${esc(s.split(" ").slice(1).join(" "))}</td></tr>`).join("")}</table>
    <h4>Parallel sequences</h4><div class="kv"><span class="k">Gantry</span><span id="seqG"></span><span class="k">Escapement</span><span id="seqE"></span><span class="k">Robot</span><span id="seqR"></span></div>`;
  S.seqRows = [...document.querySelectorAll("#tab-seq tr")];
}
const G_TXT = { G0: "home", G1: "wait for a housing in the nest", G2: "Z down at the nest", G3: "close gripper", G4: "Z up with the housing", G5: "wait: fixture empty at P1", G6: "X to the fixture", G7: "Z down", G8: "open gripper", G9: "Z up", G10: "X back to the nest" };
const E_TXT = { E0: "wait: pick nest empty", E1: "push one bushing out", E2: "retract" };
function renderRunLog() {
  const m = S.meta;
  $("tab-run").innerHTML = `<h3>${esc(m.label)}</h3><p>${esc(m.explain)}</p><div class="kv"><span class="k">Completed</span><span>${m.completed ? "yes, 6 parts" : `no (${m.cycles} parts)`}</span>
    <span class="k">Cycle time</span><span>${m.cycleTime ? m.cycleTime.toFixed(2) + " s (simulated)" : "-"}</span><span class="k">Counters</span><span>GOOD ${m.good}, REJECT ${m.reject}</span>
    ${m.hold ? `<span class="k">Stop</span><span>${esc(m.hold)}</span>` : ""}</div>
    <h4>Events</h4><div class="events">${S.events.map((e) => `<div data-t="${e.t}" class="${e.kind}"><span class="t">${e.t.toFixed(2)} s</span>${esc(e.text)}</div>`).join("")}</div>`;
  $("tab-run").querySelectorAll(".events div").forEach((d) => { d.onclick = () => applyFrame(+d.dataset.t); });
}
function leakCycles() {     // test windows: from F7 (fill) to the end of F9 (measure)
  const out = []; let cur = null;
  S.frames.forEach((f, i) => {
    if (f.plc === "F7" && !cur) cur = { i0: i, t0: f.t };
    if (cur && !["F7", "F8", "F9"].includes(f.plc)) { cur.i1 = i; cur.t1 = f.t; cur.dP = f.dP; out.push(cur); cur = null; }
  });
  return out;
}
function drawLeak(f) {
  const c = $("leakChart"); if (!c || !$("tab-leak").classList.contains("on")) return;
  const g = c.getContext("2d"), W = c.width, Hh = c.height; g.clearRect(0, 0, W, Hh);
  const cyc = [...S.leakCycles].reverse().find((k) => k.t0 <= S.t) || S.leakCycles[0];
  const pad = 40, x = (t) => pad + (t - (cyc ? cyc.t0 : 0)) / 2.0 * (W - pad - 10), y = (p) => Hh - 30 - (p - 1.90) / 0.12 * (Hh - 50);
  g.strokeStyle = "#3a322c"; g.fillStyle = "#b3a89f"; g.font = "13px system-ui"; g.lineWidth = 1;
  for (const p of [1.90, 1.94, 1.98, 2.02]) { g.beginPath(); g.moveTo(pad, y(p)); g.lineTo(W - 10, y(p)); g.stroke(); g.fillText(p.toFixed(2), 2, y(p) + 4); }
  if (!cyc) { g.fillText("no leak test yet in this run", pad + 10, 40); return; }
  const ph = [[0, 0.4, "fill"], [0.4, 0.9, "settle"], [0.9, 1.9, "measure"]];
  for (const [a, b, l] of ph) { g.fillStyle = l === "measure" ? "#2a2018" : "#1d1916"; g.fillRect(x(cyc.t0 + a), 10, x(cyc.t0 + b) - x(cyc.t0 + a), Hh - 40); g.fillStyle = "#b3a89f"; g.fillText(l, x(cyc.t0 + a) + 4, 24); }
  g.strokeStyle = "#22d3ee"; g.lineWidth = 2; g.beginPath(); let started = false;
  for (let i = cyc.i0; i <= Math.min(cyc.i1 ?? S.frames.length - 1, Math.round(S.t / FRAME_DT)); i++) { const fr = S.frames[i]; const px = x(fr.t), py = y(Math.max(1.9, Math.min(2.02, fr.ai))); if (!started) { g.moveTo(px, py); started = true; } else g.lineTo(px, py); }
  g.stroke();
  const fr0 = S.frames[cyc.i0 + 90] || S.frames[cyc.i0]; const p0 = fr0.ai;
  g.setLineDash([6, 4]); g.strokeStyle = "#ff8a8a"; g.beginPath(); g.moveTo(x(cyc.t0 + 0.9), y(p0 - 0.008)); g.lineTo(x(cyc.t0 + 1.9), y(p0 - 0.008)); g.stroke(); g.setLineDash([]);
  g.fillStyle = "#ff8a8a"; g.fillText("limit: -8 mbar", x(cyc.t0 + 1.25), y(p0 - 0.008) + 16);
  $("verdicts").innerHTML = S.leakCycles.filter((k) => k.t1 <= S.t).map((k, i) => `<div><span>test ${i + 1} at ${k.t0.toFixed(1)} s</span><span class="${k.dP < 8 ? "okv" : "ng"}">${k.dP.toFixed(1)} mbar ${k.dP < 8 ? "OK" : "NG"}</span></div>`).join("");
}
function renderQuiz() {
  const q = QUIZ[S.quiz];
  $("tab-quiz").innerHTML = `<p class="dim">Answer by clicking in the 3D view or the ISO diagram. ${S.quizDone.size} / ${QUIZ.length} solved.</p>
    <div class="quizq ${S.quizDone.has(S.quiz) ? "ok" : ""}"><b>Q${S.quiz + 1}.</b> ${esc(q.q)}<div id="quizFb" class="dim"></div><div class="quizbtns"><button id="qHint">Hint</button><button id="qNext">Next question</button></div></div>`;
  $("qHint").onclick = () => { $("quizFb").textContent = q.hint; };
  $("qNext").onclick = () => { S.quiz = (S.quiz + 1) % QUIZ.length; renderQuiz(); showTab("quiz"); };
}
function checkQuiz(inst) {
  const q = QUIZ[S.quiz];
  if (q.answer.includes(inst)) { S.quizDone.add(S.quiz); renderQuiz(); $("quizFb").innerHTML = `<span style="color:var(--sig)">Correct.</span> ${esc(q.explain)}`; }
  else $("quizFb").textContent = `Not ${PARTS[inst]?.[0] || inst}. Try again or take a hint.`;
}
function updateUI(f, io) {
  $("time").textContent = `${S.t.toFixed(2)} s`; $("scrub").value = String(Math.round(S.t / S.meta.duration * 1000));
  $("stepName").textContent = f.hold ? `${STEPS[f.step]}  ·  ${f.hold}` : STEPS[f.step]; $("stepName").style.color = f.hold ? "#ff8a8a" : "";
  for (const c of S.ioCells) c.classList.toggle("on", io(c.dataset.io));
  $("aiVal").textContent = `${f.ai.toFixed(3)} bar`;
  S.progLines.forEach((d, i) => { d.classList.toggle("cur", i === f.line && !f.err); d.classList.toggle("err", i === f.line && !!f.err); });
  ["J1", "J2", "J3", "J4"].forEach((j, i) => { const v = f.q[i], fr = i === 2 ? -v / T3.lim[2] : (v / T3.lim[i] + 1) / 2; $(`bar${j}`).style.left = `calc(${(fr * 100).toFixed(1)}% - 1px)`; $(`val${j}`).textContent = i === 2 ? `${(v * 1000).toFixed(1)} mm` : `${(v / deg).toFixed(1)}°`; });
  $("rdisp").textContent = f.rdisp || "";
  S.seqRows.forEach((r) => r.classList.toggle("cur", r.dataset.s === f.plc.replace(/[abc]$/, "")));
  $("seqG").textContent = `${f.g}: ${G_TXT[f.g] || ""}`; $("seqE").textContent = `${f.e}: ${E_TXT[f.e] || ""}`; $("seqR").textContent = f.rdisp || "";
  $("hud").innerHTML = `<span class="lamp g ${io("H_GREEN") ? "on" : ""}"></span><span class="lamp a ${io("H_AMBER") ? "on" : ""}"></span><span class="lamp r ${io("H_RED") ? "on" : ""}"></span>
    &nbsp;GOOD <b>${f.good}</b> · REJECT <b>${f.reject}</b><br>test ${f.pt.toFixed(3)} bar · air ${(f.pSup * 6).toFixed(1)} bar${io("LC_CLEAR") ? "" : ` · <span style="color:#ff8a8a">light curtain</span>`}`;
  $("tab-run").querySelectorAll(".events div").forEach((d) => d.classList.toggle("past", +d.dataset.t > S.t));
  drawLeak(f);
}
let last = performance.now();
function loop(now) {
  const dt = Math.min(0.1, (now - last) / 1000); last = now;
  if (S.playing && S.meta) { let t = S.t + dt * S.speed; if (t >= S.meta.duration) { t = S.meta.duration; S.playing = false; $("play").textContent = "Play"; } applyFrame(t); }
  controls.update(); renderer.render(scene, camera); requestAnimationFrame(loop);
}
window.__demo = { S, applyFrame, loadRun, setPreset, select, R, GP, camera, controls };
init().catch((e) => { console.error(e); $("loading").textContent = "Failed to load: " + e.message; });
