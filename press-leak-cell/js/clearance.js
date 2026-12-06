// Coarse clearance model: T3 links and the dual tool as vertical prisms against station boxes (machine frame, metres).
import { T3, TOOL, ESCAPE, TRAY, CAMERA, BIN, CURTAIN, PRESS, SEAL } from "./layout.js";
import { fk } from "./kin.js";

export const OBSTACLES = [
  ["gantry beam", [-0.08, 0.08, 0.40], [0.78, 0.16, 0.44]],
  ["gantry left post", [-0.03, 0.08, 0.0], [0.01, 0.12, 0.40]],
  ["cabinet", [0.206, 0.112, 0.0], [0.688, 0.269, 0.25]],
  ["press column", [PRESS.column[0] - 0.04, PRESS.y - 0.02, 0.0], [PRESS.column[0] + 0.04, PRESS.y + 0.02, PRESS.beam[1]]],
  ["press beam and cylinder", [PRESS.beamX[0], PRESS.y - 0.032, PRESS.top - 0.135], [PRESS.beamX[1], PRESS.y + 0.032, PRESS.beam[1]]],
  ["seal cylinder", [SEAL.x0 - 0.065, SEAL.y - 0.03, 0.0], [SEAL.x0, SEAL.y + 0.03, SEAL.z + 0.03]],
  ["bushing magazine tube", [ESCAPE.x - 0.012, ESCAPE.tubeY - 0.012, 0.04], [ESCAPE.x + 0.012, ESCAPE.tubeY + 0.012, ESCAPE.tubeTop]],
  ["escapement cylinder", [ESCAPE.x - 0.025, ESCAPE.tubeY + 0.016, 0.02], [ESCAPE.x + 0.025, ESCAPE.mountY, 0.07]],
  ["upward camera", [CAMERA.x - 0.022, CAMERA.y - 0.022, 0.0], [CAMERA.x + 0.034, CAMERA.y + 0.022, CAMERA.lensZ]],
  ["light curtain emitter", [CURTAIN.x - 0.025, CURTAIN.ty - 0.025, 0.0], [CURTAIN.x + 0.025, CURTAIN.ty + 0.025, 0.52]],
  ["light curtain receiver", [CURTAIN.x - 0.025, CURTAIN.ry - 0.025, 0.0], [CURTAIN.x + 0.025, CURTAIN.ry + 0.025, 0.52]],
  ["reject bin", [BIN.x - 0.075, BIN.y - 0.10, 0.0], [BIN.x + 0.075, BIN.y + 0.10, BIN.rim]],
  ["robot riser", [T3.x - 0.165, T3.y - 0.09, 0.0], [T3.x + 0.065, T3.y + 0.09, 0.0]],
  ["tray", [TRAY.x - 0.105, TRAY.y - 0.08, 0.0], [TRAY.x + 0.105, TRAY.y + 0.08, TRAY.seat]],
  ["valve manifold B", [0.30, -0.39, 0.0], [0.515, -0.29, 0.09]],
  ["shuttle cylinders", [-0.0875, -0.30, 0.0], [-0.0425, 0.40, 0.0525]],
];
function segRect(a, b, lo, hi) {
  let best = Infinity;
  for (let i = 0; i <= 20; i++) {
    const s = i / 20, p = [a[0] + (b[0] - a[0]) * s, a[1] + (b[1] - a[1]) * s];
    const dx = Math.max(lo[0] - p[0], 0, p[0] - hi[0]), dy = Math.max(lo[1] - p[1], 0, p[1] - hi[1]);
    best = Math.min(best, Math.hypot(dx, dy));
  }
  return best;
}
const prismBox = (pr, b) => Math.hypot(Math.max(0, segRect(pr.a, pr.b, b[1], b[2]) - pr.r), Math.max(0, b[1][2] - pr.z1, pr.z0 - b[2][2]));

export function prisms(q) {
  const k = fk(q), R = T3.riser, j1 = [T3.x, T3.y], j3 = k.tcp, ze = k.tcp[2];
  const u = [(j3[0] - k.j2[0]) / T3.L2, (j3[1] - k.j2[1]) / T3.L2], c = Math.cos(k.yaw), s = Math.sin(k.yaw);
  const at = (o) => [j3[0] + o * c, j3[1] + o * s];
  const z2 = [R + T3.arm2[0], R + T3.arm2[1]];
  return [
    { name: "arm 1", a: j1, b: k.j2, r: 0.039, z0: R + T3.arm1[0], z1: R + T3.arm1[1] },
    // arm 2 (outline from Epson's drawing): rear block +-64.7 mm from 70 mm behind J2, front circle r 48 mm round J3
    { name: "arm 2 rear", a: [k.j2[0] - u[0] * 0.048, k.j2[1] - u[1] * 0.048], b: [k.j2[0] + u[0] * 0.066, k.j2[1] + u[1] * 0.066], r: 0.0647 - 0.022 + 0.022, z0: z2[0], z1: z2[1] },
    { name: "arm 2 front", a: [k.j2[0] + u[0] * 0.066, k.j2[1] + u[1] * 0.066], b: j3, r: 0.048, z0: z2[0], z1: z2[1] },
    { name: "shaft", a: j3, b: j3, r: 0.010, z0: ze, z1: ze + T3.shaftLen },
    { name: "clamp", a: j3, b: j3, r: 0.017, z0: ze - 0.025, z1: ze },
    { name: "tool bar", a: at(-0.065), b: at(0.065), r: 0.017, z0: ze - 0.037, z1: ze - 0.025 },
    { name: "tool A", a: at(TOOL.A.off[0]), b: at(TOOL.A.off[0]), r: 0.031, z0: ze + TOOL.A.off[2] - 0.008, z1: ze - 0.037, tool: "A" },
    { name: "tool B", a: at(TOOL.B.off[0]), b: at(TOOL.B.off[0]), r: 0.036, z0: ze + TOOL.B.off[2] - 0.013, z1: ze - 0.037, tool: "B" },
  ];
}
// Tool prisms are allowed into the tray box (that is where tool B works); everything else counts.
export function minClearance(qs) {
  let best = { mm: Infinity, where: "", i: -1 };
  qs.forEach((q, i) => {
    for (const pr of prisms(q)) for (const b of OBSTACLES) {
      if (pr.tool && b[0] === "tray") continue;
      const d = prismBox(pr, b) * 1000;
      if (d < best.mm) best = { mm: d, where: `${pr.name} - ${b[0]}`, i };
    }
  });
  return best;
}
