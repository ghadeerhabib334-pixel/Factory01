// Static content of the press-fit / leak-test cell: valves, actuators, tubes, I/O, steps, robot program, runs, part info, quiz.

// ---------------------------------------------------------------- pneumatics
// Valve types: S = 5/2 single solenoid spring return, D = 5/2 double solenoid (bistable),
// C = 5/3 closed centre, F = 5/2 used as 3/2 (port 2 plugged): output on port 4 when the coil is on.
// out2 / out4 = tube on port 2 / port 4. Manifold A = the M1 terminal on the beam, B = the new 8-station terminal.
export const VALVES = [
  { id: "y1", tag: "-QM1", mf: "A", type: "S", coils: { c14: "Y_X" }, out4: "T02", out2: "T03", act: "gx", desc: "gantry X: 14 = extend (to the fixture)" },
  { id: "y2", tag: "-QM2", mf: "A", type: "S", coils: { c14: "Y_Z" }, out4: "T04", out2: "T05", act: "gz", desc: "gantry Z: 14 = down" },
  { id: "y3", tag: "-QM3", mf: "A", type: "D", coils: { c12: "Y_GCLOSE", c14: "Y_GOPEN" }, out2: "T06", out4: "T07", act: "gjaw", desc: "gantry gripper: 12 = close, 14 = open" },
  { id: "y4", tag: "-QM4", mf: "A", type: "S", coils: { c14: "Y_CLAMP" }, out4: "T08", out2: "T09", act: "clamp", desc: "fixture clamps -MM6/-MM7: 14 = clamp" },
  { id: "y5", tag: "-QM5", mf: "A", type: "S", coils: { c14: "Y_SHA" }, out4: "T10", out2: "T11", act: "shA", desc: "shuttle cylinder A: 14 = extend (P1 -> P2)" },
  { id: "qm6", tag: "-QM6", mf: "B", type: "S", coils: { c14: "Y_SHB" }, out4: "T12", out2: "T13", act: "shB", desc: "shuttle cylinder B: 14 = extend (P2 -> P3)" },
  { id: "qm7", tag: "-QM7", mf: "B", type: "C", coils: { c14: "Y_PRESS_DN", c12: "Y_PRESS_UP" }, out4: "T14", out2: "T15", act: "press", desc: "press -MM8, 5/3 closed centre: 14 = down, 12 = up, both off = hold" },
  { id: "qm8", tag: "-QM8", mf: "B", type: "S", coils: { c14: "Y_SEAL" }, out4: "T16", out2: "T17", act: "seal", desc: "side-port seal plug -MM9: 14 = seal" },
  { id: "qm9", tag: "-QM9", mf: "B", type: "S", coils: { c14: "Y_ESC" }, out4: "T18", out2: "T19", act: "esc", desc: "bushing escapement -MM10: 14 = push one bushing out" },
  { id: "qm10", tag: "-QM10", mf: "B", type: "F", coils: { c14: "Y_FILL" }, out4: "T20", act: "fill", desc: "leak test fill (5/2 as 3/2, fed from the 2 bar regulator -AZ2)" },
  { id: "qm11", tag: "-QM11", mf: "B", type: "F", coils: { c14: "Y_VENT" }, out4: "T21", act: "vent", desc: "leak test vent (5/2 as 3/2): opens the test volume to exhaust" },
  { id: "qm12", tag: "-QM12", mf: "B", type: "D", coils: { c12: "TA_CLOSE", c14: "TA_OPEN" }, out2: "T22", out4: "T23", act: "ta", desc: "robot tool A (bushing gripper): 12 = close, 14 = open (robot outputs)" },
  { id: "qm13", tag: "-QM13", mf: "B", type: "D", coils: { c12: "TB_CLOSE", c14: "TB_OPEN" }, out2: "T24", out4: "T25", act: "tb", desc: "robot tool B (housing gripper): 12 = close, 14 = open (robot outputs)" },
];
export const ACTUATORS = {
  gx: { tag: "-MM1", title: "Gantry X: ISO 15552 Ø32 × 200 on a profile rail", stroke: 0.200, t: [0.55, 0.50], sensors: { ret: "X_RET", ext: "X_EXT" } },
  gz: { tag: "-MM2", title: "Gantry Z: guided cylinder Ø20 × 75", stroke: 0.075, t: [0.25, 0.22], sensors: { ret: "Z_UP", ext: "Z_DOWN" } },
  gjaw: { tag: "-MM3", title: "Gantry gripper, parallel, bore 20", stroke: 0.006, t: [0.06, 0.06], sensors: { part: "G_PART", ret: "G_OPEN" } },
  clamp: { tag: "-MM6/-MM7", title: "Fixture clamps: 2 × guided cylinder Ø16 × 25", stroke: 0.025, t: [0.12, 0.12], contact: 0.022 / 0.025, sensors: { part: "CLAMPED", ret: "UNCLAMPED" } },
  shA: { tag: "-MM4", title: "Shuttle cylinder A: ISO 15552 Ø32 × 100", stroke: 0.100, t: [0.45, 0.45], sensors: { ret: "SHA_RET", ext: "SHA_EXT" } },
  shB: { tag: "-MM5", title: "Shuttle cylinder B: ISO 15552 Ø32 × 100 (rides on A)", stroke: 0.100, t: [0.45, 0.45], sensors: { ret: "SHB_RET", ext: "SHB_EXT" } },
  press: { tag: "-MM8", title: "Press: ISO 15552 Ø50 × 50, 1178 N at 6 bar", stroke: 0.050, t: [0.30, 0.30], sensors: { ret: "PRESS_UP", home: "PRESS_HOME" } },
  seal: { tag: "-MM9", title: "Side-port seal plug: guided cylinder Ø20 × 25", stroke: 0.025, t: [0.15, 0.15], contact: 0.022 / 0.025, sensors: { part: "SEAL_FWD", ret: "SEAL_RET" } },
  esc: { tag: "-MM10", title: "Bushing escapement: guided cylinder Ø16 × 50", stroke: 0.050, t: [0.20, 0.20], sensors: { ret: "ESC_RET", ext: "ESC_EXT" } },
  ta: { tag: "-MM11", title: "Robot tool A: parallel gripper bore 16, flat fingers", stroke: 0.004, t: [0.05, 0.05], sensors: { part: "TA_PART", ret: "TA_IS_OPEN" } },
  tb: { tag: "-MM12", title: "Robot tool B: parallel gripper bore 20, V40 fingers", stroke: 0.006, t: [0.06, 0.06], sensors: { part: "TB_PART", ret: "TB_IS_OPEN" } },
};
export const TUBES = ["T00", "T01", "T01B", ...VALVES.flatMap((v) => [v.out4, v.out2].filter(Boolean)), "T26"];
export const SUPPLY_INFO = {
  T00: "T00 supply: -AZ1 FRL -> -QM0 soft-start / dump valve", T01: "T01 supply: -QM0 -> manifold A (on the beam)",
  T01B: "T01B supply: -QM0 -> manifold B (front right)", T26: "T26: -AZ2 test regulator (2.0 bar) -> -QM10 fill valve",
};

// ---------------------------------------------------------------- I/O
export const PLC_IO = [
  ["X_RET", "DI0"], ["X_EXT", "DI1"], ["Z_UP", "DI2"], ["Z_DOWN", "DI3"], ["G_PART", "DI4"], ["G_OPEN", "DI5"],
  ["PART_IN", "DI6"], ["CLAMPED", "DI7"], ["UNCLAMPED", "DI8"], ["SHA_RET", "DI9"], ["SHA_EXT", "DI10"], ["SHB_RET", "DI11"], ["SHB_EXT", "DI12"],
  ["PRESS_UP", "DI13"], ["PRESS_HOME", "DI14"], ["SEAL_RET", "DI15"], ["SEAL_FWD", "DI16"], ["ESC_RET", "DI17"], ["ESC_EXT", "DI18"],
  ["BUSH_IN", "DI19"], ["BUSH_MAG", "DI20"], ["LC_CLEAR", "DI22"], ["ESTOP_OK", "DI23"], ["AIR_OK", "DI24"], ["START", "DI25"], ["RESET", "DI26"],
  ["R_READY", "DI27"], ["R_INS_DONE", "DI28"], ["R_UNL_DONE", "DI29"], ["R_ERROR", "DI30"],
  ["P_TEST", "AI0"],
  ["Y_X", "DO0"], ["Y_Z", "DO1"], ["Y_GCLOSE", "DO2"], ["Y_GOPEN", "DO3"], ["Y_CLAMP", "DO4"], ["Y_SHA", "DO5"], ["Y_SHB", "DO6"],
  ["Y_PRESS_DN", "DO7"], ["Y_PRESS_UP", "DO8"], ["Y_SEAL", "DO9"], ["Y_ESC", "DO10"], ["Y_FILL", "DO11"], ["Y_VENT", "DO12"], ["Y_AIR", "DO13"],
  ["H_GREEN", "DO14"], ["H_AMBER", "DO15"], ["H_RED", "DO16"], ["R_RUN", "DO17"], ["R_INS_REQ", "DO18"], ["R_UNL_REQ", "DO19"], ["R_RESULT_OK", "DO20"], ["R_MORE", "DO21"],
];
export const ROBOT_IO = [
  ["INS_REQ", "In 0"], ["UNL_REQ", "In 1"], ["RESULT_OK", "In 2"], ["MORE", "In 3"], ["BUSH_READY", "In 4"],
  ["TA_PART", "In 8"], ["TA_IS_OPEN", "In 9"], ["TB_PART", "In 10"], ["TB_IS_OPEN", "In 11"], ["CAM_OK", "In 12"], ["CAM_NG", "In 13"],
  ["READY", "Out 0"], ["INS_DONE", "Out 1"], ["UNL_DONE", "Out 2"], ["ERROR", "Out 3"], ["CAM_TRIG", "Out 4"],
  ["TA_CLOSE", "Out 8"], ["TA_OPEN", "Out 9"], ["TB_CLOSE", "Out 10"], ["TB_OPEN", "Out 11"],
];
export const IO_NAMES = [...PLC_IO.filter((r) => r[1][0] !== "A").map((r) => r[0]), ...ROBOT_IO.map((r) => r[0])];
export const IO_INFO = {
  PART_IN: "-BG7 housing in the magazine nest", BUSH_IN: "-BG13 bushing in the pick nest", BUSH_MAG: "-BG14 bushings left in the magazine tube",
LC_CLEAR: "-BF3 light curtain clear (type 4)", P_TEST: "-BP1 test pressure 0-10 bar, 4-20 mA",
  R_INS_REQ: "robot In 0: housing clamped at P3, insert the bushing", R_UNL_REQ: "robot In 1: tested part unclamped at P3, unload it",
  R_RESULT_OK: "robot In 2: press home and leak test passed", R_MORE: "robot In 3: another housing is on its way",
  CAM_TRIG: "-BF2 trigger (upward camera, wired to the robot)", CAM_OK: "-BF2 bushing OK (present, chamfer down)",
};

// ---------------------------------------------------------------- steps (fixture sequence = the timeline)
export const STEPS = [
  "F0 wait for the gantry to load a housing (fixture at P1, clamps open)",
  "F1 clamp the housing",
  "F2 shuttle P1 -> P3 (robot station, both cylinders out)",
  "F3 robot inserts the bushing",
  "F4 shuttle P3 -> P2 (press: cylinder B back)",
  "F5 press the bushing home",
  "F6 seal the side port",
  "F7 leak test: fill to 2.0 bar",
  "F8 leak test: settle 0.5 s",
  "F9 leak test: measure the decay for 1.0 s",
  "F10 vent, unseal, press up",
  "F11 shuttle P2 -> P3, unclamp",
  "F12 robot unloads (OK -> tray, NG -> reject bin)",
  "F13 shuttle P3 -> P1",
  "F14 cycle complete",
  "S0 init: air on, home all axes, start the robot program",
];
export const STEP_INDEX = Object.fromEntries(STEPS.map((s, i) => [s.split(" ")[0], i]));

// ---------------------------------------------------------------- robot program (SPEL+, illustrative)
export const PROGRAM = [
  ["fn", "Function main"],
  ["motor", "  Motor On : Power High : Speed 60 : Accel 60, 60"],
  ["open0", "  On TA_OPEN, TB_OPEN"],
  ["home", "  Go P_home"],
  ["do", "  Do"],
  ["need", "    If Not Holding Then Call GetBushing"],
  ["ready", "    On READY : Wait Sw(INS_REQ)"],
  ["jins", "    Tool 1 : Jump P_insert LimZ Z_SAFE      ' tool A over the housing at P2"],
  ["rel", "    Off TA_CLOSE : On TA_OPEN : Wait Sw(TA_IS_OPEN), 0.5"],
  ["insd", "    Go Here :Z(Z_SAFE) : On INS_DONE : Wait Sw(INS_REQ) = Off : Off INS_DONE"],
  ["more", "    If Sw(MORE) And Sw(BUSH_READY) Then Call GetBushing   ' while the press works"],
  ["wunl", "    Wait Sw(UNL_REQ)"],
  ["junl", "    Tool 2 : Jump P_unload LimZ Z_SAFE     ' tool B round the tested part"],
  ["grip", "    Off TB_OPEN : On TB_CLOSE : Wait Sw(TB_PART), 0.5 : If TW Then Error 8011"],
  ["lift", "    Go Here :Z(Z_SAFE)"],
  ["ok", "    If Sw(RESULT_OK) Then"],
  ["tray", "      Jump P_tray(n) LimZ Z_SAFE : n = n + 1"],
  ["else", "    Else"],
  ["bin", "      Jump P_bin LimZ Z_DROP                ' release above the reject bin"],
  ["endif", "    EndIf"],
  ["drop", "    Off TB_CLOSE : On TB_OPEN : Wait Sw(TB_IS_OPEN), 0.5"],
  ["unld", "    Go Here :Z(Z_SAFE) : On UNL_DONE : Wait Sw(UNL_REQ) = Off : Off UNL_DONE"],
  ["loop", "  Loop"],
  ["fend", "Fend"],
  ["gfn", "Function GetBushing"],
  ["gw", "  Wait Sw(BUSH_READY)"],
  ["gj", "  Tool 1 : Jump P_bush LimZ Z_SAFE"],
  ["gc", "  Off TA_OPEN : On TA_CLOSE : Wait Sw(TA_PART), 0.5 : If TW Then Error 8001"],
  ["gcam", "  Jump P_cam LimZ Z_SAFE : On CAM_TRIG : Wait 0.06 : Off CAM_TRIG"],
  ["gng", "  If Sw(CAM_NG) Then Jump P_bin : On TA_OPEN : GoTo retry   ' wrong way up: reject it"],
  ["gup", "  Holding = True"],
  ["gend", "Fend"],
];
export const LN = Object.fromEntries(PROGRAM.map(([k], i) => [k, i]));

// ---------------------------------------------------------------- runs
export const RUNS = [
  { id: "normal", label: "Normal run", fault: null,
    explain: "Normal run: 6 housings. The gantry loads each one into the fixture, the T3 inserts a bushing with tool A, the press seats it and a pressure-decay test checks the housing; tool B unloads good parts into the tray. Part 4 leaks and goes to the reject bin." },
  { id: "leak", label: "Two leaking housings", fault: { leak: [1, 4] },
    explain: "Housings 2 and 5 are porous: the pressure falls by about 30 mbar in the 1 s measuring window (limit 8 mbar). The PLC sets RESULT_OK off and the robot puts both into the reject bin. GOOD 4 / REJECT 2." },
  { id: "press", label: "Low air supply: press not home", fault: { lowAir: 3 },
    explain: "Before the third press stroke the supply drops to 3 bar. The Ø50 press then gives about 590 N, less than the 800 N the bushing needs: PRESS_HOME is not reached within 1.5 s, the leak test is skipped and the part is rejected. AIR_OK goes off, the PLC finishes that part and stops with the amber lamp." },
  { id: "bushings", label: "Bushing magazine runs empty", fault: { bushings: 4 },
    explain: "The bushing tube is loaded with only 4 bushings. After the fourth, BUSH_MAG goes off, the PLC switches the amber lamp on (refill) and the robot waits in GetBushing: the cell stops cleanly with 4 parts done." },
  { id: "curtain", label: "Light curtain broken at the tray", fault: { curtain: 3 },
    explain: "While the robot places part 3 in the tray the operator reaches through the light curtain. LC_CLEAR drops, the T3 makes a protective stop on its path, the pneumatics hold. When the hand is out the operator presses RESET and the robot finishes the move." },
];

// ---------------------------------------------------------------- component info (Part tab)
export const PARTS = {
  t3: ["-MR1", "Epson T3-401S SCARA with a dual tool", "Tool A (gripper 16, flat fingers) handles bushings, tool B (gripper 20, V40 fingers) handles housings; J4 turns the right tool to the work. Both gripper valves (-QM12, -QM13) are switched by robot outputs."],
  shA: ["-MM4", "Shuttle cylinder A, ISO 15552 Ø32 × 100", "Fixed. A out = P2 (press)."],
  shB: ["-MM5", "Shuttle cylinder B, ISO 15552 Ø32 × 100", "Rides on A's rod. A and B out = P3 (robot station). Two 2-position cylinders in tandem give a 3-position axis: P1 gantry, P2 press, P3 robot."],
  rail: ["-BX2", "Profile rail guide size 15, 480 mm", "Carries the fixture between P1, P2 and P3."],
  clampF: ["-MM6", "Fixture clamp, guided cylinder Ø16 × 25", "Valve -QM4 drives both clamps."], clampB: ["-MM7", "Fixture clamp, guided cylinder Ø16 × 25", "Valve -QM4 drives both clamps."],
  press: ["-MM8", "Press cylinder ISO 15552 Ø50 × 50", "1178 N at 6 bar; the bushing needs about 800 N. 5/3 closed-centre valve -QM7 holds the head down during the leak test. Flow controls (meter-out) on both ports."],
  pressFJ: ["", "Floating joint M16 × 1.5", "Takes up misalignment between rod and press head."],
  pressCol: ["", "C-frame press column, slot-8 40 × 80", "One column on the right keeps the robot side free."], pressBeam: ["", "Press beam, slot-8 40 × 80 (cantilever)", ""],
  pressFlowA: ["", "Flow control valve, elbow G1/8", "Meter-out on the press cap end."], pressFlowB: ["", "Flow control valve, elbow G1/8", "Meter-out on the press rod end."],
  seal: ["-MM9", "Side-port seal plug, guided cylinder Ø20 × 25", "Closes the housing's side port for the leak test."],
  esc: ["-MM10", "Bushing escapement, guided cylinder Ø16 × 50", "Pushes the lowest bushing out of the magazine tube into the pick nest."],
  cam2: ["-BF2", "Smart camera VC1, looking up", "The robot shows it every bushing: present and chamfer down = OK. Wired to robot inputs In 12 / In 13."],
  cam2br: ["", "Adjustable camera bracket", ""],
  lcTX: ["-BF3", "Safety light curtain type 4, emitter, 450 mm", "Guards the tray: breaking it makes the robot stop."], lcRX: ["-BF3", "Safety light curtain type 4, receiver, 450 mm", ""],
  mvB: ["-QM0B", "Valve manifold ISO 15407-1, 8 stations", "Shuttle B, press, seal, escapement, test fill, test vent, robot tools A and B."],
  az2: ["-AZ2", "Test-pressure regulator (FRL unit G1/4) set to 2.0 bar", "Feeds the fill valve -QM10."],
  ai1: ["-KF2", "PLC analog input module, 4 AI", "Reads the test-pressure transducer -BP1 (4-20 mA)."],
  bp1: ["-BP1", "Pressure transducer 0-10 bar, 4-20 mA", "On the press head test line."],
  vt: ["-QM0A", "Valve manifold ISO 15407-1 on the gantry beam (FabKit M1)", "Gantry X, Z, gripper, fixture clamps, shuttle A."],
  y1: ["-QM1", "5/2 valve, gantry X", ""], y2: ["-QM2", "5/2 valve, gantry Z", ""], y3: ["-QM3", "5/2 bistable valve, gantry gripper", ""],
  y4: ["-QM4", "5/2 valve, fixture clamps", "Repurposed M1 station (was the gate valve)."], y5: ["-QM5", "5/2 valve, shuttle A", "Repurposed M1 station (was the turntable valve)."],
  cyl_x: ["-MM1", "Gantry X: ISO 15552 Ø32 × 200", "FabKit M1, unchanged."], cyl_z: ["-MM2", "Gantry Z: guided cylinder Ø20 × 75", "FabKit M1, unchanged."],
  gripper: ["-MM3", "Gantry gripper, parallel, bore 20, V40 fingers", "FabKit M1, unchanged."],
  lane_in: ["-WG1", "Gravity feed lane for 6 housings D40 × 25", "FabKit M1."], bin_r: ["-WB2", "Reject bin", "FabKit M1 Euro tote, red."],
  frl: ["-AZ1", "Air service unit with lockable shut-off", "Moved to the right post."], dv: ["-QM0", "Soft-start / dump valve with pressure switch AIR_OK", "Moved to the right post."],
  cab: ["+UC1", "Control cabinet (FabKit M1)", "PLC -KF1, analog module -KF2, PSU, MCB, terminals."], kf1: ["-KF1", "Compact PLC", ""],
  estop: ["-SF1", "E-stop station", ""], buttons: ["-SF2", "START / RESET buttons", ""], stack: ["-PF1", "Stack light", "Moved to the right post."],
  riser: ["", "Robot riser, 160 mm", ""], tray: ["", "Tray for 6 good parts (2 × 3)", ""], fixture: ["", "Fixture on the shuttle carriage", "Seat for the D40 housing with an O-ring for the leak test; clamps front and back."],
  magazine: ["-WG3", "Bushing magazine tube", "Gravity stack of bushings above the escapement."],
  housing: ["", "Housing D40 × 25 (FabKit workpiece)", ""], bushing: ["", "Bushing Ø16 / Ø10 × 12", "Press fit in the housing bore."],
};

// ---------------------------------------------------------------- quiz
export const QUIZ = [
  { q: "Which valve keeps the press head down during the leak test with both coils off?", answer: ["qm7"], hint: "A valve with three positions.", explain: "-QM7, a 5/3 closed-centre valve: with both coils off all ports are closed and the cylinder holds." },
  { q: "Which component gives the shuttle its third position?", answer: ["shB"], hint: "Two 2-position cylinders.", explain: "Cylinder B rides on cylinder A: A out = P2, A and B out = P3." },
  { q: "Which sensor tells the PLC that the bushing is fully pressed?", answer: ["press"], hint: "A reed switch on the press cylinder.", explain: "PRESS_HOME on the press cylinder -MM8; if the air is too weak it is never reached." },
  { q: "Which device turns the leak test into a number?", answer: ["bp1", "ai1"], hint: "4-20 mA.", explain: "The transducer -BP1 on the test line, read by the analog module -KF2." },
  { q: "Which safety device stops the robot when someone reaches for the tray?", answer: ["lcTX", "lcRX"], hint: "Type 4, 450 mm.", explain: "The light curtain -BF3." },
  { q: "Which tool of the robot handles the bushing?", answer: ["t3"], hint: "The smaller gripper.", explain: "Tool A on the T3 dual tool." },
];
