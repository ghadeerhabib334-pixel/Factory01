# Press-fit + leak-test cell — Epson T3, FabKit pneumatic gantry and press

Interactive browser demo of an assembly-and-test cell on a 1.6 × 0.8 m table: the FabKit M1 pneumatic
X/Z gantry loads housings into a shuttle fixture, an **Epson T3-401S** with a dual tool inserts a bushing,
a C-frame pneumatic press seats it, a **pressure-decay leak test** checks the housing, and the robot sorts the
parts into a tray or a reject bin. Air view, electrical view, live ISO 1219 diagram, P&ID, PLC and robot I/O,
SPEL+ listing, leak-test chart, quiz, run log and five runs with faults.

**Live:** https://sergiudanstan.github.io/press-leak-cell/

Locally: open `Open demo.command` (macOS), or run `python3 -m http.server 8796 --bind 127.0.0.1` in this folder and visit
http://127.0.0.1:8796/. Tests: `npm ci --ignore-scripts && npm test && npm run test:smoke` (see CONTRIBUTING.md).

## The cell

1. **Housing feed and gantry** (FabKit M1, unchanged): gravity lane for 6 housings, ISO 15552 Ø32 × 200 X axis on a profile rail,
   guided Ø20 × 75 Z axis, parallel gripper. It drops the housing into the fixture at **P1**.
2. **3-position shuttle**: the fixture rides on a size-15 profile rail, driven by two ISO 15552 Ø32 × 100 cylinders in tandem
   (B rides on A's rod): P1 gantry, **P2 press**, **P3 robot station**. Two guided Ø16 × 25 clamps hold the housing.
3. **Bushing feed**: magazine tube and a guided Ø16 × 100 escapement; the robot shows every bushing to an upward-looking smart camera.
4. **Epson T3-401S, dual tool on J4**: tool A (gripper 16, flat fingers) inserts the bushing at P3; tool B (gripper 20, V40 fingers)
   unloads the tested part. Both gripper valves are switched by robot outputs. Paths use planned via points (`tools/plan_paths.mjs`).
5. **C-frame press**: ISO 15552 Ø50 × 50 (1178 N at 6 bar) on one slot-8 column, 5/3 closed-centre valve, meter-out flow controls;
   PRESS_HOME proves the bushing is seated.
6. **Leak test**: side-port seal plug (guided Ø20 × 25), fill to 2.0 bar from a separate regulator, settle 0.5 s, measure the
   decay for 1.0 s with a 4-20 mA transducer on a PLC analog module; NG at 8 mbar or more.
7. **Safety and sorting**: light curtain at the tray (robot protective stop), E-stop, dump valve; OK parts into a 2 × 3 tray, NG into the bin.

13 valves on two ISO 15407 manifolds (the M1 terminal on the beam and a new 8-station terminal). Simulated cycle about 13 s.

## Runs

Normal (GOOD 5 / REJECT 1, housing 4 leaks) · two leaking housings (4 / 2) · low air supply: press not home, part rejected, cell
stops · bushing magazine runs empty after 4 parts · light curtain broken at the tray, robot stops and resumes after RESET.

## Files

- `js/sim.js` — simulator: three PLC sequences (gantry, fixture, escapement), the T3 program (SPEL+ semantics), generic valve and
  cylinder model, analog leak test, parts. `js/data.js` — valves, actuators, I/O, steps, program, runs, part info, quiz.
- `js/kin.js`, `js/layout.js`, `js/routes.js` (generated) — T3 kinematics, station layout, planned elbows / tool yaws / via points.
- `js/clearance.js` — coarse clearance model of the T3 against the station. `js/iso.js` — ISO 1219 diagram and P&ID generated from the valve list.
- `tools/fetch_components.mjs` downloads the FabKit catalogue parts; `tools/build_station.mjs` builds `assets/station.glb` and
  `assets/ports.json` from them and from `FabKit_M1_machine.glb`; `tools/plan_paths.mjs` writes `js/routes.js`.
- `tests/run.mjs` — 40 checks (joint limits, clearance ≥ 10 mm, fail-safe sorting, fixture interlock, every fault run);
  `--perturb` ignores the leak verdict and must fail. `tests/smoke.mjs` — headless Chrome page test.

## FabKit catalogue parts used

| Part | Size | Standard | Source |
|---|---|---|---|
| ISO 15552 cylinder | 50_S50 | ISO 15552 | [catalogue](https://fabkit.dev/component.html?id=cylinder_iso15552&v=50_S50) |
| ISO 15552 cylinder | 32_S100 | ISO 15552 | [catalogue](https://fabkit.dev/component.html?id=cylinder_iso15552&v=32_S100) |
| Guided cylinder | 16_S25 | Catalogue pattern | [catalogue](https://fabkit.dev/component.html?id=guided_cylinder_v2&v=16_S25) |
| Guided cylinder | 16_S100 | Catalogue pattern | [catalogue](https://fabkit.dev/component.html?id=guided_cylinder_v2&v=16_S100) |
| Guided cylinder | 20_S25 | Catalogue pattern | [catalogue](https://fabkit.dev/component.html?id=guided_cylinder_v2&v=20_S25) |
| Pneumatic parallel gripper | 16 | Catalogue pattern | [catalogue](https://fabkit.dev/component.html?id=parallel_gripper_v2&v=16) |
| Pneumatic parallel gripper | 20 | Catalogue pattern | [catalogue](https://fabkit.dev/component.html?id=parallel_gripper_v2&v=20) |
| Gripper finger | 16-flat | Custom tooling | [catalogue](https://fabkit.dev/component.html?id=gripper_finger_v2&v=16-flat) |
| Gripper finger | 20-v_groove | Custom tooling | [catalogue](https://fabkit.dev/component.html?id=gripper_finger_v2&v=20-v_groove) |
| ISO 15407 5/2 valve | 18-S | ISO 15407-1 | [catalogue](https://fabkit.dev/component.html?id=valve_52_iso15407_v2&v=18-S) |
| ISO 15407 5/2 valve | 18-D | ISO 15407-1 | [catalogue](https://fabkit.dev/component.html?id=valve_52_iso15407_v2&v=18-D) |
| ISO 15407 5/2 valve | 18-53C | ISO 15407-1 | [catalogue](https://fabkit.dev/component.html?id=valve_52_iso15407_v2&v=18-53C) |
| ISO 15407 valve manifold | 18_S8 | ISO 15407-1 | [catalogue](https://fabkit.dev/component.html?id=valve_manifold_iso15407_v2&v=18_S8) |
| ISO 15407 blanking plate | 18 | ISO 15407-1 | [catalogue](https://fabkit.dev/component.html?id=valve_blank_plate_v2&v=18) |
| Flow control valve, elbow | G1-8-6 | ISO 228-1 | [catalogue](https://fabkit.dev/component.html?id=flow_control_elbow_v2&v=G1-8-6) |
| Flow control valve, elbow | M5-4 | ISO 228-1 | [catalogue](https://fabkit.dev/component.html?id=flow_control_elbow_v2&v=M5-4) |
| Exhaust silencer | G1-8 | ISO 228-1 | [catalogue](https://fabkit.dev/component.html?id=silencer_v2&v=G1-8) |
| FRL unit | G1-4 | ISO 228-1 | [catalogue](https://fabkit.dev/component.html?id=frl_unit_v2&v=G1-4) |
| PLC analog input module | 4AI | IEC 61131-2 | [catalogue](https://fabkit.dev/component.html?id=plc_ai_module_v2&v=4AI) |
| Safety light curtain Type 4 | TX-450 | IEC 61496 | [catalogue](https://fabkit.dev/component.html?id=safety_light_curtain_v2&v=TX-450) |
| Safety light curtain Type 4 | RX-450 | IEC 61496 | [catalogue](https://fabkit.dev/component.html?id=safety_light_curtain_v2&v=RX-450) |
| Smart camera | VC1 | IEC 61131-2 I/O | [catalogue](https://fabkit.dev/component.html?id=smart_camera&v=VC1) |
| Adjustable camera bracket | S | Catalogue (generic) | [catalogue](https://fabkit.dev/component.html?id=camera_bracket_v2&v=S) |
| Slot-8 aluminium profile | 40x80_L500 | Slot 8 series (industry) | [catalogue](https://fabkit.dev/component.html?id=profile_slot8_v2&v=40x80_L500) |
| Slot-8 aluminium profile | 40x80_L200 | Slot 8 series (industry) | [catalogue](https://fabkit.dev/component.html?id=profile_slot8_v2&v=40x80_L200) |
| Slot-8 aluminium profile | 40x40_L1000 | Slot 8 series (industry) | [catalogue](https://fabkit.dev/component.html?id=profile_slot8_v2&v=40x40_L1000) |
| Slot-8 profile end cap | 40x40 | Slot 8 series (industry) | [catalogue](https://fabkit.dev/component.html?id=end_cap_slot8_v2&v=40x40) |
| Profile rail linear guide | 15_L480 | ISO 12090-1 | [catalogue](https://fabkit.dev/component.html?id=profile_rail_guide&v=15_L480) |
| Floating joint | M16x1.5 | ISO 15552 KK | [catalogue](https://fabkit.dev/component.html?id=floating_joint_v2&v=M16x1.5) |
| Floating joint | M10x1.25 | ISO 15552 KK | [catalogue](https://fabkit.dev/component.html?id=floating_joint_v2&v=M10x1.25) |
| Dress-pack clamp | 4 | Catalogue (generic) | [catalogue](https://fabkit.dev/component.html?id=dress_pack_clamp_v2&v=4) |

## Credits and limits

FabKit M1 machine model and the catalogue parts above: © FabKit, https://fabkit.dev, CC BY 4.0, modified and assembled as described
(see THIRD_PARTY_NOTICES.md). Robot model: Epson T3-401S CAD, Seiko Epson retains all rights. Three.js (MIT). Code: MIT.
This is a teaching model, not a validated machine design: forces, cycle time, leak-test limits, clearances (coarse envelopes) and
the safety concept need checking on real equipment and in Epson RC+.
