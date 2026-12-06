// Headless browser verification for the Factory Hall: loads the page in system Chrome/Edge, checks zero
// console/page errors, tests safety interlocks, collisions, pose parity against the original demos, and
// captures screenshots for inspection and the walkthrough.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "../..");
const SHOTS_DIR = process.env.SHOTS_DIR || path.join(__dirname, "shots");
fs.mkdirSync(SHOTS_DIR, { recursive: true });

const MIME = {
  ".html": "text/html; charset=utf-8", ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".json": "application/json", ".glb": "model/gltf-binary", ".hdr": "application/octet-stream",
  ".jpg": "image/jpeg", ".png": "image/png", ".svg": "image/svg+xml",
};

function startServer() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const cleanUrl = (req.url || "/").split("?")[0];
      let fp = path.join(ROOT, cleanUrl === "/" ? "index.html" : cleanUrl);
      if (fs.existsSync(fp) && fs.statSync(fp).isDirectory()) fp = path.join(fp, "index.html");
      if (!fs.existsSync(fp)) { res.writeHead(404); res.end("not found"); return; }
      const ext = path.extname(fp).toLowerCase();
      res.writeHead(200, { "Content-Type": MIME[ext] || "application/octet-stream" });
      fs.createReadStream(fp).pipe(res);
    });
    server.listen(0, "127.0.0.1", () => resolve({ server, port: server.address().port }));
  });
}

function findBrowser() {
  for (const p of [
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
  ]) if (fs.existsSync(p)) return p;
  throw new Error("No Chrome or Edge executable found");
}

function assert(cond, msg) {
  if (!cond) throw new Error(`ASSERTION FAILED: ${msg}`);
  console.log(`  ok  ${msg}`);
}

const { server, port } = await startServer();
const baseUrl = `http://127.0.0.1:${port}`;
const browser = await chromium.launch({
  executablePath: findBrowser(),
  headless: true,
  args: ["--ignore-gpu-blocklist"],
});

try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors = [];
  page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
  page.on("response", (r) => { if (r.status() >= 400) errors.push(`HTTP ${r.status()}: ${r.url()}`); });
  page.on("console", (m) => { if (m.type() === "error") errors.push(`console.error: ${m.text()}`); });

  console.log("1) Loading Factory Hall...");
  await page.goto(baseUrl + "/", { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => window.__factory?.ready === true, null, { timeout: 60000 });
  assert(errors.length === 0, `zero load errors (got ${errors.length}: ${errors.join("; ")})`);

  // Dismiss start screen (keep HIGH quality on hardware WebGL)
  await page.evaluate(() => {
    document.getElementById("startScreen").classList.add("hidden");
  });
  await page.waitForTimeout(500);

  // Screenshot 1: entrance view
  await page.screenshot({ path: path.join(SHOTS_DIR, "01_entrance.png") });
  console.log("  saved 01_entrance.png");

  // Screenshot 2: Cell 01 (Press-fit + leak test)
  await page.evaluate(() => {
    const f = window.__factory;
    f.player.setPose(-3.6, 2.35, 0.0, -0.14);
  });
  await page.waitForTimeout(350);
  await page.screenshot({ path: path.join(SHOTS_DIR, "02_press_cell.png") });
  console.log("  saved 02_press_cell.png");

  // Screenshot 3: Cell 02 (M1 x Epson T3)
  await page.evaluate(() => {
    const f = window.__factory;
    f.player.setPose(3.6, 2.35, 0.0, -0.14);
  });
  await page.waitForTimeout(350);
  await page.screenshot({ path: path.join(SHOTS_DIR, "03_m1_cell.png") });
  console.log("  saved 03_m1_cell.png");

  // Screenshot 4: HMI close-up
  await page.evaluate(() => {
    const f = window.__factory;
    const s = f.sites[0];
    f.player.setPose(s.hmiStandPos.x, s.hmiStandPos.z - 0.15, 0.0, -0.35);
  });
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(SHOTS_DIR, "04_hmi_closeup.png") });
  console.log("  saved 04_hmi_closeup.png");

  // 2) Safety interlock tests
  console.log("2) Testing safety interlocks...");
  const safetyRes = await page.evaluate(async () => {
    const f = window.__factory;
    const s = f.sites[0];
    const waitFrames = (n) => new Promise((r) => { const step = () => (--n <= 0 ? r() : requestAnimationFrame(step)); requestAnimationFrame(step); });
    const t0 = s.cell.t;
    await waitFrames(3);
    const t1 = s.cell.t;

    s.toggleGate(); // open while AUTO -> PSTOP
    const stAfterOpen = s.safety.state;
    const tFrozen0 = s.cell.t;
    await waitFrames(3);
    const tFrozen1 = s.cell.t;
    const startWhileOpen = s.pressStart();

    s.toggleGate(); // close -> RESET_REQ
    const stAfterClose = s.safety.state;
    const startWithoutReset = s.pressStart();

    const resetOk = s.pressReset();
    const stAfterReset = s.safety.state;
    const startAfterReset = s.pressStart();
    const stAfterStart = s.safety.state;

    // E-stop cycle
    s.toggleEstop();
    const stEstop = s.safety.state;
    const startInEstop = s.pressStart();
    s.toggleEstop();
    const stEstopRel = s.safety.state;
    s.pressReset();
    s.pressStart();
    const stEstopDone = s.safety.state;

    return {
      advanced: t1 > t0, stAfterOpen, frozen: Math.abs(tFrozen1 - tFrozen0) < 1e-6,
      startWhileOpen, stAfterClose, startWithoutReset, resetOk, stAfterReset,
      startAfterReset, stAfterStart, stEstop, startInEstop, stEstopRel, stEstopDone,
    };
  });
  assert(safetyRes.advanced, "sim time advances in AUTO");
  assert(safetyRes.stAfterOpen === "PSTOP", "opening gate triggers PSTOP");
  assert(safetyRes.frozen, "sim time freezes in PSTOP");
  assert(safetyRes.startWhileOpen === false, "Start refused while gate open");
  assert(safetyRes.stAfterClose === "RESET_REQ", "closing gate requires Reset");
  assert(safetyRes.startWithoutReset === false, "Start refused before Reset");
  assert(safetyRes.resetOk && safetyRes.stAfterReset === "IDLE", "Reset transitions to IDLE");
  assert(safetyRes.startAfterReset && safetyRes.stAfterStart === "AUTO", "Start resumes AUTO");
  assert(safetyRes.stEstop === "ESTOP" && safetyRes.startInEstop === false, "E-stop latches and blocks Start");
  assert(safetyRes.stEstopRel === "RESET_REQ" && safetyRes.stEstopDone === "AUTO", "E-stop release -> Reset -> Start resumes AUTO");

  // 3) Collision tests
  console.log("3) Testing collisions...");
  const colRes = await page.evaluate(() => {
    const f = window.__factory;
    // Try walking straight north into Cell 01 front fence (at z = -1.1 + 1.2 = +0.1)
    f.player.setPose(-3.6, 2.0, 0, 0);
    for (let i = 0; i < 60; i++) f.player.stepMove(0, -0.05);
    const zFence = f.player.pos.z;

    // Try walking into North wall (z = -8)
    f.player.setPose(0, -6.5, 0, 0);
    for (let i = 0; i < 60; i++) f.player.stepMove(0, -0.05);
    const zWall = f.player.pos.z;
    return { zFence, zWall };
  });
  assert(colRes.zFence > 0.25, `fence blocks player (stopped at z=${colRes.zFence.toFixed(2)})`);
  assert(colRes.zWall > -7.8, `north wall blocks player (stopped at z=${colRes.zWall.toFixed(2)})`);

  // 4) Overlay test + screenshot
  console.log("4) Testing full-demo overlay...");
  await page.evaluate(() => window.__factory.interactor.openOverlay(window.__factory.sites[0].cell));
  const frameEl = await page.waitForSelector("#overlayFrame");
  const frame = await frameEl.contentFrame();
  await frame.waitForFunction(() => document.getElementById("loading")?.classList.contains("hidden"), null, { timeout: 60000 });
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(SHOTS_DIR, "05_overlay.png") });
  console.log("  saved 05_overlay.png");
  await page.evaluate(() => window.__factory.interactor.closeOverlay());
  assert(await page.evaluate(() => !window.__factory.interactor.overlayOpen), "overlay closes cleanly");

  // 5) Pose parity against original demos at t = 5.0 s
  console.log("5) Testing pose parity vs original demos...");
  const hallQ = await page.evaluate(() => {
    const f = window.__factory;
    f.sites[0].cell.applyFrame(5.0);
    f.sites[1].cell.applyFrame(5.0);
    return {
      press: f.sites[0].cell.frame().q,
      m1: f.sites[1].cell.frame().q,
    };
  });

  const origPress = await browser.newPage();
  await origPress.goto(baseUrl + "/press-leak-cell/index.html", { waitUntil: "domcontentloaded" });
  await origPress.waitForFunction(() => window.__demo?.S?.frames?.length > 0, null, { timeout: 60000 });
  const origPressQ = await origPress.evaluate(() => { window.__demo.applyFrame(5.0); return window.__demo.S.frames[Math.round(5.0 / 0.01)].q; });
  await origPress.close();

  const origM1 = await browser.newPage();
  await origM1.goto(baseUrl + "/m1-epson-t3/index.html", { waitUntil: "domcontentloaded" });
  await origM1.waitForFunction(() => window.__demo?.S?.frames?.length > 0, null, { timeout: 60000 });
  const origM1Q = await origM1.evaluate(() => { window.__demo.applyFrame(5.0); return window.__demo.S.frames[Math.round(5.0 / 0.01)].q; });
  await origM1.close();

  const maxDiff = (a, b) => Math.max(...a.map((v, i) => Math.abs(v - b[i])));
  assert(maxDiff(hallQ.press, origPressQ) < 1e-4, `press cell pose parity at t=5s (maxDiff=${maxDiff(hallQ.press, origPressQ).toExponential(2)})`);
  assert(maxDiff(hallQ.m1, origM1Q) < 1e-4, `M1 cell pose parity at t=5s (maxDiff=${maxDiff(hallQ.m1, origM1Q).toExponential(2)})`);
  assert(errors.length === 0, `zero runtime errors across full test (got ${errors.length}: ${errors.join("; ")})`);

  console.log("\nALL CHECKS PASSED!");
} finally {
  await browser.close();
  server.close();
}
