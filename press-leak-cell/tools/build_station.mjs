// Builds assets/station.glb: the FabKit M1 gantry module (CC BY 4.0) moved onto the 1.6 x 0.8 m plate,
// plus the FabKit catalogue parts of the press-fit / leak-test cell (assets/components, CC BY 4.0).
// Usage: node tools/build_station.mjs <FabKit_M1_machine.glb>
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { dedup, prune, meshopt, weld, mergeDocuments, unpartition } from "@gltf-transform/functions";
import { MeshoptEncoder, MeshoptDecoder } from "meshoptimizer";
import { writeFileSync } from "node:fs";
import { M1_SHIFT, SHUTTLE, PRESS, SEAL, ESCAPE, CAMERA, CURTAIN, MANIFOLD_B, REGULATOR_B, PLATE, BIN, TOOL, deg } from "../js/layout.js";

const src = process.argv[2];
if (!src) { console.error("usage: node tools/build_station.mjs <FabKit_M1_machine.glb>"); process.exit(2); }
await MeshoptEncoder.ready; await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ "meshopt.encoder": MeshoptEncoder, "meshopt.decoder": MeshoptDecoder });
const doc = await io.read(src);
const zup = doc.getRoot().listNodes().find((n) => n.getName() === "ZupToYup");
const inst = (n) => n.getName().replace(/\/.*$/, "");

// ---------------------------------------------------------------- quaternion helpers (x, y, z, w)
const qMul = (a, b) => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
const qRot = (q, v) => { const p = qMul(qMul(q, [...v, 0]), [-q[0], -q[1], -q[2], q[3]]); return [p[0], p[1], p[2]]; };
const qAx = (ax, d) => { const h = d * deg / 2, s = Math.sin(h); return [ax[0] * s, ax[1] * s, ax[2] * s, Math.cos(h)]; };
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const I = [0, 0, 0, 1];

// ---------------------------------------------------------------- 1. the M1 module: what goes, what moves
const REMOVE = new Set([
  "plate", "table", "rot_n", "b9_rn0", "b10_rn90", "sp1", "rot_g", "b11_gop", "tote", "chute", "b8_out",
  "cam", "cam_r", "cam_x", "cap_cx", "br_xa_l", "br_xa_r", "cam_a", "cam_d", "cap_ca_f", "cap_ca_b", "cap_cd",
  "br_cr_a", "br_cr_b", "br_ra_f", "br_ra_b", "br_ad", "cam_br", "c11", "c12", "c13",
  "fit_T08_to", "fit_T09_to", "fit_T10_from", "fit_T10_to", "fit_T11_from", "fit_T11_to",
  "con_W08", "gland_W08", "con_W13", "gland_W13", "con_W14", "con_W14a", "con_W14b", "gland_W14", "con_W15", "gland_W15",
]);
// lines: moving or rerouted ones are drawn by the page; cores of removed devices go too
const REMOVE_LINE = /^line_(T0[14-7]|T0[89]|T1[01]|W0[3-6]$|W08|W12$|W13|W14|W15|W16$)/;
const TO_RIGHT_POST = new Set(["frl", "dv", "ext_frl_in", "fit_T00_from", "fit_T00_to", "cap_dv_exh", "fit_T01_from", "line_T00", "c4", "c9", "c10", "c15", "c16", "con_W16", "stack", "con_W12"]);
const GANTRY_X = new Set(["rail_x/carriage", "cplate", "fj_x", "drive_br", "cyl_x/rod", "cyl_z/base", "b3_z_up", "b4_z_dn", "c6", "c8", "chain/moving_end", "con_W03", "con_W04", "fit_T04_to", "fit_T05_to"]);
const GANTRY_Z = new Set(["cyl_z/plate", "grip_ad", "gripper/base", "b5_g_part", "b6_g_open", "con_W05", "con_W06", "fit_T06_to", "fit_T07_to"]);
const JAW_L = new Set(["gripper/jaw_l", "finger_l"]), JAW_R = new Set(["gripper/jaw_r", "finger_r"]);
const key = (n) => { const s = n.getName(); return s.endsWith("/base") ? inst(n) : s; };
const isFastener = (s) => /^(F\d{3}_|N\d{3}_|tie_)/.test(s);

// world AABBs give each fastener an owner
function aabb(n) {
  const mesh = n.getMesh(); if (!mesh) return null;
  const m = n.getMatrix(), lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
  for (const prim of mesh.listPrimitives()) {
    const a = prim.getAttribute("POSITION"), mn = a.getMin([]), mx = a.getMax([]);
    for (const x of [mn[0], mx[0]]) for (const y of [mn[1], mx[1]]) for (const z of [mn[2], mx[2]]) {
      const w = [m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]];
      for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], w[k]); hi[k] = Math.max(hi[k], w[k]); }
    }
  }
  return { lo, hi, vol: (hi[0] - lo[0]) * (hi[1] - lo[1]) * (hi[2] - lo[2]) };
}
const boxes = [];
for (const n of zup.listChildren()) {
  const s = n.getName();
  if (isFastener(s) || s.startsWith("line_") || ["plate", "table"].includes(inst(n))) continue;
  const b = aabb(n); if (b) boxes.push({ key: key(n), inst: inst(n), ...b });
}
const owner = (n) => {
  const c = n.getTranslation(); let best = null;
  for (const b of boxes) if ([0, 1, 2].every((k) => c[k] >= b.lo[k] - 0.004 && c[k] <= b.hi[k] + 0.004) && (!best || b.vol < best.vol)) best = b;
  return best;
};

// rigid move of an M1 node: rotate by q about pivot, then translate
function move(n, q, pivot, t) {
  const p = n.getTranslation(), rel = [p[0] - pivot[0], p[1] - pivot[1], p[2] - pivot[2]];
  n.setTranslation(add(add(qRot(q, rel), pivot), t)); n.setRotation(qMul(q, n.getRotation()));
}
const RIGHT = { q: qAx([0, 0, 1], 180), pivot: [0, 0.10, 0] };     // left post -> right post (mirror about x = 0)
const toolT = [TOOL.B.off[0] + 0.05, -0.026, -0.052 - 0.207];          // M1 gripper top (z 0.207) under the 15 mm spacer at z -0.052
const toolClones = [];
let removed = 0;
for (const n of [...zup.listChildren()]) {
  const s = n.getName(); let k = key(n), i = inst(n), o = null;
  if (isFastener(s)) { o = owner(n); if (/^tie_/.test(s) || (o && REMOVE.has(o.inst))) { n.dispose(); removed++; continue; } if (o) { k = o.key; i = o.inst; } }
  else if (REMOVE.has(i) || REMOVE_LINE.test(s)) { n.dispose(); removed++; continue; }
  const ex = { ...(n.getExtras() || {}) };
  if (i === "bin_r") { move(n, I, [0, 0, 0], [BIN.x + 0.434, BIN.y + 0.04, 0.115]); n.setExtras(ex); continue; }
  if (TO_RIGHT_POST.has(i) || TO_RIGHT_POST.has(s)) move(n, RIGHT.q, RIGHT.pivot, [0, 0, 0]);
  if (GANTRY_X.has(k)) ex.group = "gx";
  if (GANTRY_Z.has(k)) ex.group = "gz";
  if (JAW_L.has(k)) ex.group = "gjl";
  if (JAW_R.has(k)) ex.group = "gjr";
  if (/^chain\/link_(9|1[0-4])$/.test(s)) ex.group = "gx";
  if (/^chain\/link_[5-8]$/.test(s)) ex.group = "gxh";             // the bend follows at half speed
  // tool B of the robot: a copy of the M1 gripper with its V40 fingers and sensors
  if (["gripper/base", "gripper/jaw_l", "gripper/jaw_r", "finger_l/base", "finger_r/base", "b5_g_part/base", "b6_g_open/base"].includes(s) || (isFastener(s) && o && ["gripper", "finger_l", "finger_r"].includes(o.inst))) {
    const p = n.getTranslation();
    const c = doc.createNode("t3gb:" + s).setMesh(n.getMesh()).setRotation(n.getRotation()).setScale(n.getScale()).setTranslation(add(p, toolT));
    c.setExtras({ group: JAW_L.has(k) ? "tbjl" : JAW_R.has(k) ? "tbjr" : "tool" }); toolClones.push(c);
  }
  move(n, I, [0, 0, 0], M1_SHIFT);
  n.setExtras(ex);
}
for (const c of toolClones) zup.addChild(c);

// ---------------------------------------------------------------- 2. catalogue parts
const COMP = new URL("../assets/components/", import.meta.url);
const placed = [];
const PORTS = {};
async function part(name, file, pos, q = I, opts = {}) {
  const pdoc = await io.read(new URL(`${file}.glb`, COMP).pathname);
  const spec = JSON.parse(await (await import("node:fs/promises")).readFile(new URL(`${file}.json`, COMP), "utf8"));
  const map = mergeDocuments(doc, pdoc);
  const pz = pdoc.getRoot().listNodes().find((n) => n.getName() === "ZupToYup");
  for (const pn of pz.listChildren()) {
    const n = map.get(pn); const link = pn.getName();
    const lt = pn.getTranslation(), lr = pn.getRotation();
    n.setTranslation(add(pos, qRot(q, lt))); n.setRotation(qMul(q, lr));
    if (opts.scale) n.setScale(opts.scale);
    const joint = (spec.joints || []).find((j) => j.child === link);
    n.setName(`${name}/${link}`);
    n.setExtras({ comp: file, link, ...(opts.group ? { group: opts.group } : {}),
      ...(joint ? { axis: qRot(q, joint.axis), lim: joint.limits } : {}), ...(opts.follow && link !== "base" ? { follow: opts.follow } : {}) });
    zup.addChild(n);
  }
  // world (or tool-frame) positions of the part's ports, for the tubes and cables the page draws
  for (const pt of spec.ports || []) if (["pneumatic", "signal"].includes(pt.kind)) {
    const pp = pt.position_m || pt.frame?.origin_m; if (!pp) continue;
    const sc = opts.scale || [1, 1, 1];
    PORTS[`${name}.${pt.name}`] = { p: add(pos, qRot(q, [pp[0] * sc[0], pp[1] * sc[1], pp[2] * sc[2]])).map((v) => +v.toFixed(5)),
      dir: qRot(q, pt.direction || [0, 0, 1]).map((v) => +v.toFixed(4)), ...(opts.group ? { group: opts.group } : {}) };
  }
  map.get(pz).dispose();
  map.get(pdoc.getRoot().listScenes()[0]).dispose();
  placed.push(name);
}
const toY = qAx([0, 0, 1], -90), toNegZ = qAx([0, 1, 0], 90);
const S = SHUTTLE;
// shuttle: rail along -y, two ISO 15552 32x100 in tandem beside it (A fixed, B carried on A's rod)
await part("rail", "profile_rail_guide_15_L480", [S.x, S.railY, 0], toY);
await part("shA", "cylinder_iso15552_32_S100", [S.cylX, S.cylRearY, S.cylZ], toY);
await part("shB", "cylinder_iso15552_32_S100", [S.cylX, S.cylRearY - 0.242, S.cylZ + 0.0], toY, { group: "shB" });
// fixture clamps (guided 16x25) along y, pushing towards the housing; carried by the shuttle
await part("clampF", "guided_cylinder_v2_16_S25", [S.x, S.yP1 - 0.020 - 0.022 - 0.069, 0.062], qAx([1, 0, 0], 90), { group: "fix" });
await part("clampB", "guided_cylinder_v2_16_S25", [S.x, S.yP1 + 0.020 + 0.022 + 0.069, 0.062], qAx([1, 0, 0], -90), { group: "fix" });
// C-frame press over P2: one 40x80 column on the right, a 40x80 cantilever beam, ISO 15552 50x50 rod down
await part("pressCol", "profile_slot8_v2_40x80_L500", PRESS.column.concat(0), qAx([0, 0, 1], 90), { scale: [1, 1, PRESS.beam[1] / 0.5] });
await part("pressBeam", "profile_slot8_v2_40x80_L200", [PRESS.beamX[0], PRESS.y, (PRESS.beam[0] + PRESS.beam[1]) / 2], qMul(qAx([1, 0, 0], 90), qAx([0, 1, 0], 90)), { scale: [1, 1, (PRESS.beamX[1] - PRESS.beamX[0]) / 0.2] });
await part("press", "cylinder_iso15552_50_S50", [PRESS.x, PRESS.y, PRESS.top + 0.164], toNegZ);
await part("pressFJ", "floating_joint_v2_M16x1.5", [PRESS.x, PRESS.y, PRESS.top + 0.164 - 0.225], qAx([1, 0, 0], 180), { group: "pressRod" });
await part("pressFlowA", "flow_control_elbow_v2_G1-8-6", [PRESS.x + 0.032, PRESS.y, PRESS.top + 0.150], qAx([0, 0, 1], 0));
await part("pressFlowB", "flow_control_elbow_v2_G1-8-6", [PRESS.x + 0.032, PRESS.y, PRESS.top + 0.020], qAx([0, 0, 1], 0));
// side-port seal plug (guided 20x25, pushing -x) beside the press
await part("seal", "guided_cylinder_v2_20_S25", [SEAL.x0, SEAL.y, SEAL.z], qAx([0, 1, 0], 90));
// bushing escapement (guided 16x100, pushing -y)
await part("esc", "guided_cylinder_v2_16_S100", [ESCAPE.x, ESCAPE.mountY, ESCAPE.z], qAx([1, 0, 0], -90));
// upward-looking camera on its bracket
await part("cam2", "smart_camera_VC1", [CAMERA.x, CAMERA.y, CAMERA.lensZ - 0.0585], I);
await part("cam2br", "camera_bracket_v2_S", [CAMERA.x, CAMERA.y - 0.02, 0.0], qAx([1, 0, 0], 0));
// light curtain left of the tray (posts facing each other along y)
await part("lcTX", "safety_light_curtain_v2_TX-450", [CURTAIN.x, CURTAIN.ty, 0], qAx([0, 0, 1], 0));
await part("lcRX", "safety_light_curtain_v2_RX-450", [CURTAIN.x, CURTAIN.ry, 0], qAx([0, 0, 1], 180));
// valve manifold B (8 stations) with its valves, test-pressure regulator, AI module in the cabinet
await part("mvB", "valve_manifold_iso15407_v2_18_S8", [MANIFOLD_B.x, MANIFOLD_B.y, 0.006], I);
const VB = ["18-S", "18-53C", "18-S", "18-S", "18-S", "18-S", "18-D", "18-D"];
const VB_NAMES = ["qm6", "qm7", "qm8", "qm9", "qm10", "qm11", "qm12", "qm13"];
for (let k = 0; k < 8; k++) await part(VB_NAMES[k], `valve_52_iso15407_v2_${VB[k]}`, [MANIFOLD_B.x - 0.0665 + 0.019 * k, MANIFOLD_B.y, 0.006 + 0.036], I);
await part("silB", "silencer_v2_G1-8", [MANIFOLD_B.x - 0.100, MANIFOLD_B.y - 0.013, 0.006 + 0.008], qAx([0, 0, 1], 90));
await part("az2", "frl_unit_v2_G1-4", [REGULATOR_B.x, REGULATOR_B.y, REGULATOR_B.z], I);
await part("ai1", "plc_ai_module_v2_4AI", [M1_SHIFT[0] + 0.155, 0.244, 0.145], I);
// robot tool A: gripper 16 pointing down with flat fingers, in tool coordinates (shaft end = origin)
const down = qAx([1, 0, 0], 180);
await part("t3ga", "parallel_gripper_v2_16", [TOOL.A.off[0], 0, -0.037], down, { group: "tool" });
for (const [s, n] of [[-1, "t3gafl"], [1, "t3gafr"]]) await part(n, "gripper_finger_v2_16-flat", [TOOL.A.off[0] + s * 0.021, 0, -0.037 - 0.0665], qMul(down, qAx([0, 0, 1], s > 0 ? 180 : 0)), { group: s < 0 ? "tajl" : "tajr" });
await part("t3dp", "dress_pack_clamp_v2_4", [0, 0, 0.0], I, { group: "j2dp" });
// table frame: slot-8 40x40 profiles
const L = PLATE.legH, hx = PLATE.w / 2 - 0.02, hy = PLATE.d / 2 - 0.02;
let t = 0;
for (const x of [-hx, hx]) for (const y of [-hy, hy]) await part(`leg${t++}`, "profile_slot8_v2_40x40_L1000", [x, y, -PLATE.t - L], I, { scale: [1, 1, L / 1.0] });
for (const [i, z] of [-0.02 - PLATE.t, -0.75].entries()) {
  for (const y of [-hy, hy]) await part(`railX${i}${y > 0 ? "b" : "f"}`, "profile_slot8_v2_40x40_L1000", [-hx + 0.02, y, z], qAx([0, 1, 0], 90), { scale: [1, 1, (2 * hx - 0.04) / 1.0] });
  for (const x of [-hx, hx]) await part(`railY${i}${x > 0 ? "r" : "l"}`, "profile_slot8_v2_40x40_L1000", [x, -hy + 0.02, z], qAx([1, 0, 0], -90), { scale: [1, 1, (2 * hy - 0.04) / 1.0] });
}

// ---------------------------------------------------------------- 3. compress and write
// no quantize(); meshopt still bakes offsets into node transforms, so the page animates through pivot groups
await doc.transform(unpartition(), prune(), dedup(), weld(), meshopt({ encoder: MeshoptEncoder, level: "medium" }));
writeFileSync(new URL("../assets/station.glb", import.meta.url), await io.writeBinary(doc));
writeFileSync(new URL("../assets/ports.json", import.meta.url), JSON.stringify(PORTS, null, 0) + "\n");
console.log(`station.glb: M1 nodes removed ${removed}, tool B clones ${toolClones.length}, catalogue instances ${placed.length}`);
