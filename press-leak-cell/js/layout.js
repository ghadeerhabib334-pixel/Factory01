// Layout of the press-fit + leak-test cell. Metres, Z up. Origin: centre of the 1.6 x 0.8 m plate top,
// +x to the right (housing magazine side), -y to the operator.
export const deg = Math.PI / 180;

export const PLATE = { w: 1.6, d: 0.8, t: 0.015, legH: 0.85 };
export const M1_SHIFT = [0.35, 0, 0];               // the FabKit M1 gantry module, moved right

// fixture shuttle: three positions along -y (two ISO 15552 32x100 cylinders in tandem)
export const SHUTTLE = {
  x: 0.10, yP1: 0.026, step: 0.100, railY: -0.074,  // P1 under the gantry, P2 press, P3 robot station (front)
  seat: 0.042,                                      // housing bottom in the fixture (same as the M1 nest)
  carriageTop: 0.024,
  cylX: -0.065, cylZ: 0.030, cylRearY: 0.40,         // cylinder A rear end cap at the back plate edge; B rides on A's rod
  yoke: 0.110,                                      // fixture centre sits 110 mm behind the rod tip of B
};
export const P = (k) => [SHUTTLE.x, SHUTTLE.yP1 - SHUTTLE.step * k];   // fixture centre: 0 = gantry, 1 = press, 2 = robot station

export const PRESS = {                              // C-frame press over P2: one column on the right, cantilever beam
  x: 0.10, y: -0.074, top: 0.241,                    // cylinder front flange (rod down) at z = top; body up to the beam
  column: [0.28, -0.074], beam: [0.405, 0.485], beamX: [0.06, 0.30],
};
export const SEAL = { x0: 0.217, y: -0.074, z: 0.055 };   // side-port seal plug, guided cylinder 20x25 pushing -x (contact at 22 mm)
export const ESCAPE = { x: -0.258, tubeY: 0.195, pickY: 0.095, z: 0.040, tubeTop: 0.20, mountY: 0.297, stroke: 0.100 };
export const CAMERA = { x: -0.18, y: 0.0, lensZ: 0.088 };   // upward-looking camera -BF2
export const TRAY = { x: -0.54, y: -0.024, seat: 0.050, pitch: [0.058, 0.062], cols: 3, rows: 2 };
export const BIN = { x: -0.403, y: 0.164, rim: 0.123, floor: 0.012 };
export const CURTAIN = { x: -0.72, ty: -0.15, ry: 0.10 };     // vertical posts left of the tray, beams along y
export const MANIFOLD_B = { x: 0.40, y: -0.34 };
export const REGULATOR_B = { x: 0.29, y: -0.30, z: 0.10 };

export const HOUSING = { d: 0.040, h: 0.025 };
export const BUSHING = { d: 0.016, id: 0.010, h: 0.012, proud: 0.008 };   // stands 8 mm proud before pressing

// Epson T3-401S on a 160 mm riser left of the robot station P3; dual tool on J4.
export const T3 = {
  x: -0.28, y: -0.174, face: 30 * deg,             // on the line of P3; the tray, bin and bushing feed sit in its 30 +- 132 deg sector
  L1: 0.225, L2: 0.175, stroke: 0.150,
  lim: [132 * deg, 141 * deg, 0.150, 360 * deg],
  riser: 0.160, shaftEnd0: 0.1607, shaftLen: 0.330,
  arm1: [0.1923, 0.2273], arm2: [0.2362, 0.4127],
};
// Tool frame: origin at the shaft end, z down negative. Tool A = gripper 16 (bushing), tool B = gripper 20 with V40 fingers (housing).
export const TOOL = {
  A: { off: [0.045, 0, -0.1405], grip: 0.006 },     // TCP = finger grip point; bushing bottom 6 mm below it
  B: { off: [-0.045, 0, -0.132], grip: 0.010 },     // TCP = fingertips; housing bottom 10 mm below it
};
T3.zTop = T3.riser + T3.shaftEnd0;                  // shaft end height at J3 = 0 (kin.js works on the shaft end)
T3.zSafe = 0.170;                                   // travel height of tool B's fingertips (tool A is 8.5 mm lower)
