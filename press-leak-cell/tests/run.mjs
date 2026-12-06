// Tests of the press-fit / leak-test cell simulation. Usage: node tests/run.mjs [--perturb]
// --perturb makes the PLC ignore the leak-test verdict; the fail-safe check must then fail (exit 1).
import { simulate, qTarget, tcpOf, trayPocket } from "../js/sim.js";
import { withinLimits } from "../js/kin.js";
import { minClearance } from "../js/clearance.js";
import { ROUTES } from "../js/routes.js";

const perturb = process.argv.includes("--perturb");
let fails = 0, n = 0;
const ok = (cond, msg) => { n++; if (!cond) { fails++; console.log("FAIL", msg); } else console.log("ok  ", msg); };

// every planned target is reachable within the joint limits on its elbow
for (const key of Object.keys(ROUTES.pts)) {
  const tool = ["bush", "cam", "ins"].includes(key) ? "A" : "B";
  const p = key.startsWith("tray") ? [...trayPocket(+key.slice(4)), 0.06] : null;
  if (!p) continue;
  const q = qTarget(key, p, tool); const t = q && tcpOf(q, tool);
  ok(q && withinLimits(q) && Math.hypot(t[0] - p[0], t[1] - p[1]) < 1e-9 && Math.abs(t[2] - p[2]) < 1e-9, `IK/FK round trip and joint limits at ${key}`);
}

const runs = Object.fromEntries(["normal", "leak", "press", "bushings", "curtain"].map((id) => [id, simulate(id, { perturb })]));
for (const [id, r] of Object.entries(runs)) {
  ok(r.frames.every((f) => withinLimits(f.q, 1e-6)), `${id}: every frame within the T3 joint limits`);
  const c = minClearance(r.frames.filter((f, i) => i % 2 === 0).map((f) => f.q));
  ok(c.mm >= 10, `${id}: minimum robot clearance ${c.mm.toFixed(1)} mm >= 10 mm (${c.where})`);
  const inTray = r.meta.housings.filter((h) => h.dest === "tray");
  ok(inTray.every((h) => !h.leak && h.bushing === "pressed"), `${id}: fail-safe, only pressed and leak-tight housings in the tray (${inTray.map((h) => h.id.slice(-1)).join(",") || "none"})`);
  ok(r.meta.housings.filter((h) => h.dest === "bin").every((h) => h.leak || h.bushing !== "pressed"), `${id}: every housing in the reject bin really failed`);
  // the fixture is a shared resource: the gantry never lowers into P1 unless the empty fixture is there,
  // and the robot never works at P3 unless the fixture is there
  const bad = r.frames.find((f) => f.act.gx > 0.98 && f.act.gz > 0.5 && (f.act.shA > 0.02 || f.act.shB > 0.02));
  ok(!bad, `${id}: gantry and shuttle never meet at P1${bad ? ` (t = ${bad.t})` : ""}`);
}
const N = runs.normal.meta;
ok(N.completed && N.good === 5 && N.reject === 1, `normal: 6 housings, GOOD ${N.good} / REJECT ${N.reject} (housing 4 leaks)`);
ok(N.cycleTime > 8 && N.cycleTime < 16, `normal: cycle time ${N.cycleTime} s`);
const Lk = runs.leak.meta;
ok(Lk.good === 4 && Lk.reject === 2 && Lk.housings[1].dest === "bin" && Lk.housings[4].dest === "bin", `leak: GOOD ${Lk.good} / REJECT ${Lk.reject}, housings 2 and 5 rejected`);
const decays = runs.leak.events.filter((e) => /^leak test/.test(e.text)).map((e) => +e.text.match(/decay ([\d.]+)/)[1]);
ok(decays.length === 6 && decays.filter((d) => d >= 8).length === 2 && decays.filter((d) => d < 8).every((d) => d < 4), `leak: decays ${decays.join(", ")} mbar (limit 8)`);
const Pr = runs.press.meta;
ok(Pr.housings[2].dest === "bin" && Pr.housings[2].bushing === "housing" && /air supply low/.test(Pr.hold || ""), `press: housing 3 not pressed home, rejected, cell stopped (${Pr.hold})`);
ok(runs.press.events.some((e) => /PRESS_HOME not reached/.test(e.text)), "press: the PLC reports PRESS_HOME not reached");
const Bu = runs.bushings.meta;
ok(Bu.good === 4 && Bu.cycles === 4 && /refill/.test(Bu.hold || ""), `bushings: stops after 4 parts waiting for a refill (${Bu.hold})`);
const Cu = runs.curtain;
const iStop = Cu.events.find((e) => /light curtain: LC_CLEAR off/.test(e.text)).t;
const fs = Cu.frames.filter((f) => f.t > iStop + 0.1 && f.t < iStop + 1.1);
ok(fs.every((f, i) => i === 0 || f.q.every((v, j) => Math.abs(v - fs[0].q[j]) < 1e-6)), "curtain: the robot stands still while the light curtain is broken");
ok(Cu.meta.completed && Cu.meta.good === 6, `curtain: resumes after RESET and finishes, GOOD ${Cu.meta.good}`);

console.log(`\n${n - fails}/${n} checks passed${perturb ? " (perturbed: leak verdict ignored)" : ""}`);
process.exit(fails ? 1 : 0);
