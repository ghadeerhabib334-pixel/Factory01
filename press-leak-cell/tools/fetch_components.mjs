// Downloads the FabKit catalogue parts this cell uses (GLB + JSON spec) into assets/components/.
// FabKit parts are CC BY 4.0 (attribution: FabKit, https://fabkit.dev); the licence of every file is
// copied from the catalogue into assets/components/SOURCES.json.
// Usage: node tools/fetch_components.mjs
import { mkdirSync, writeFileSync, existsSync } from "node:fs";

const BASE = "https://fabkit.dev/";
export const PARTS = [
  ["cylinder_iso15552", "50_S50"],          // press -MM8
  ["cylinder_iso15552", "32_S100"],         // shuttle, two back-to-back -MM5a / -MM5b
  ["guided_cylinder_v2", "16_S25"],         // fixture clamps -MM6 / -MM7
  ["guided_cylinder_v2", "16_S100"],        // bushing escapement -MM10
  ["guided_cylinder_v2", "20_S25"],         // seal plug -MM9
  ["parallel_gripper_v2", "16"],            // T3 tool A (bushing)
  ["parallel_gripper_v2", "20"],            // T3 tool B (housing)
  ["gripper_finger_v2", "16-flat"],
  ["gripper_finger_v2", "20-v_groove"],
  ["valve_52_iso15407_v2", "18-S"],
  ["valve_52_iso15407_v2", "18-D"],
  ["valve_52_iso15407_v2", "18-53C"],
  ["valve_manifold_iso15407_v2", "18_S8"],
  ["valve_blank_plate_v2", "18"],
  ["flow_control_elbow_v2", "G1-8-6"],
  ["flow_control_elbow_v2", "M5-4"],
  ["silencer_v2", "G1-8"],
  ["frl_unit_v2", "G1-4"],                  // test-pressure regulator -AZ2
  ["plc_ai_module_v2", "4AI"],
  ["safety_light_curtain_v2", "TX-450"],
  ["safety_light_curtain_v2", "RX-450"],
  ["smart_camera", "VC1"],                  // upward-looking bushing camera -BF2
  ["camera_bracket_v2", "S"],
  ["profile_slot8_v2", "40x80_L500"],       // C-frame press column
  ["profile_slot8_v2", "40x80_L200"],
  ["profile_slot8_v2", "40x40_L1000"],
  ["end_cap_slot8_v2", "40x40"],
  ["profile_rail_guide", "15_L480"],
  ["floating_joint_v2", "M16x1.5"],
  ["floating_joint_v2", "M10x1.25"],
  ["dress_pack_clamp_v2", "4"],
];

if (import.meta.url === `file://${process.argv[1]}`) {
  const out = new URL("../assets/components/", import.meta.url);
  mkdirSync(out, { recursive: true });
  const cat = await (await fetch(BASE + "data/components.json")).json();
  const sources = [];
  for (const [id, v] of PARTS) {
    const fam = cat.families.find((f) => f.id === id);
    const variant = fam?.variants.find((x) => x.id === v);
    if (!variant) throw new Error(`not in the FabKit catalogue: ${id} ${v}`);
    const name = `${id}_${v}`;
    for (const [kind, ext] of [["glb", "glb"], ["json", "json"]]) {
      const file = new URL(`${name}.${ext}`, out);
      if (existsSync(file)) continue;
      const r = await fetch(BASE + variant.files[kind].href);
      if (!r.ok) throw new Error(`${r.status} ${variant.files[kind].href}`);
      writeFileSync(file, Buffer.from(await r.arrayBuffer()));
    }
    sources.push({ file: `${name}.glb`, title: fam.title, variant: v, standard: fam.standard_short, licence: fam.licence,
      url: `${BASE}component.html?id=${id}&v=${encodeURIComponent(v)}` });
    console.log("ok", name);
  }
  writeFileSync(new URL("SOURCES.json", out), JSON.stringify(sources, null, 2) + "\n");
}
