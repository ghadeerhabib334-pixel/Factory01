// Wraps a cell adapter in a realistic shop-floor installation: epoxy pad, hazard tape, ISO 14120 wire-mesh
// safety fence, interlocked hinged gate, operator HMI pedestal with live canvas screen + physical Start/Stop/
// Reset/E-Stop/Run buttons, external stack light, and operator safety state machine.
import * as THREE from "three";
import { makeSignTexture } from "./materials.js";

const FENCE_H = 2.05;
const CELL_W = 3.2;
const CELL_D = 2.4;

export function createCellSite({ cell, index, position, mats, onAudio }) {
  const root = new THREE.Group();
  root.name = `cellsite_${cell.id}`;
  root.position.set(position.x, 0, position.z);

  // Place the machine centred inside the enclosure, standing on y = 0
  root.add(cell.root);

  const colliders = [];
  const interactables = [];

  const addWorldCollider = (lx, lz, sx, sz, label) => {
    const c = {
      minX: position.x + lx - sx / 2, maxX: position.x + lx + sx / 2,
      minZ: position.z + lz - sz / 2, maxZ: position.z + lz + sz / 2,
      label, disabled: false,
    };
    colliders.push(c);
    return c;
  };

  const addBox = (w, h, d, m, x, y, z, parent = root, shadow = true) => {
    const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
    o.position.set(x, y, z); o.castShadow = shadow; o.receiveShadow = true;
    parent.add(o); return o;
  };

  // Machine table collider inside the enclosure
  const mw = Math.max(1.1, Math.min(2.1, cell.size.x + 0.1));
  const md = Math.max(0.8, Math.min(1.4, cell.size.z + 0.1));
  addWorldCollider(0, 0, mw, md, `${cell.id} table`);

  // ------------------------------------------------------------------ floor pad & hazard perimeter
  const pad = new THREE.Mesh(new THREE.PlaneGeometry(CELL_W + 0.2, CELL_D + 0.2), mats.epoxyCell);
  pad.rotation.x = -Math.PI / 2; pad.position.y = 0.005; pad.receiveShadow = true; root.add(pad);

  const tw = 0.08, hx = CELL_W / 2 + 0.14, hz = CELL_D / 2 + 0.14;
  for (const sz of [-1, 1]) {
    const strip = new THREE.Mesh(new THREE.PlaneGeometry(CELL_W + 0.36, tw), mats.hazardTape);
    strip.rotation.x = -Math.PI / 2; strip.position.set(0, 0.007, sz * hz); root.add(strip);
  }
  for (const sx of [-1, 1]) {
    const strip = new THREE.Mesh(new THREE.PlaneGeometry(tw, CELL_D + 0.2), mats.hazardTape);
    strip.rotation.x = -Math.PI / 2; strip.position.set(sx * hx, 0.007, 0); root.add(strip);
  }

  // ------------------------------------------------------------------ ISO 14120 wire-mesh safety fence
  const halfW = CELL_W / 2, halfD = CELL_D / 2;
  const gateW = 0.96;
  const gateX0 = halfW - gateW - 0.14; // hinge post x (right-front opening)
  const gateX1 = halfW - 0.14;         // latch post x

  // Fence posts (yellow steel)
  const posts = [
    [-halfW, -halfD], [0, -halfD], [halfW, -halfD],
    [-halfW, 0], [halfW, 0],
    [-halfW, halfD], [-0.4, halfD], [gateX0, halfD], [halfW, halfD],
  ];
  for (const [px, pz] of posts) {
    addBox(0.06, FENCE_H, 0.06, mats.safetyYellow, px, FENCE_H / 2, pz);
    addBox(0.12, 0.015, 0.12, mats.steelDark, px, 0.008, pz, root, false);
  }

  // Helper to add a framed panel (wire-mesh or clear polycarbonate viewing window) between (x0,z0) and (x1,z1)
  function addPanel(x0, z0, x1, z1, label, clearWindow = false) {
    const len = Math.hypot(x1 - x0, z1 - z0);
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    const ang = Math.atan2(x1 - x0, z1 - z0) - Math.PI / 2;
    const g = new THREE.Group(); g.position.set(cx, 0, cz); g.rotation.y = ang; root.add(g);
    const bot = 0.16, top = FENCE_H - 0.05, ph = top - bot;
    addBox(len, 0.035, 0.035, mats.steelDark, 0, bot, 0, g, false);
    addBox(len, 0.035, 0.035, mats.steelDark, 0, top, 0, g, false);
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(len - 0.04, ph - 0.04), clearWindow ? mats.polyGuard : mats.wireMesh);
    mesh.position.set(0, bot + ph / 2, 0); g.add(mesh);
    // Collider
    const dx = Math.abs(x1 - x0), dz = Math.abs(z1 - z0);
    addWorldCollider(cx, cz, Math.max(0.1, dx), Math.max(0.1, dz), label);
  }

  addPanel(-halfW, -halfD, halfW, -halfD, "back fence");
  addPanel(-halfW, -halfD, -halfW, halfD, "left fence");
  addPanel(halfW, -halfD, halfW, halfD, "right fence");
  addPanel(-halfW, halfD, -0.4, halfD, "front-left fence");
  addPanel(-0.4, halfD, gateX0, halfD, "front-window fence", true);

  // Overhead cell header beam + sign above front fence
  addBox(CELL_W + 0.06, 0.07, 0.07, mats.safetyYellow, 0, FENCE_H + 0.03, halfD);
  const headerMat = new THREE.MeshStandardMaterial({
    map: makeSignTexture(`CELL 0${index + 1} · ${cell.short}`, cell.name.toUpperCase(), "cell"),
    roughness: 0.35, metalness: 0.1,
  });
  addBox(2.2, 0.36, 0.04, headerMat, 0, FENCE_H + 0.25, halfD, root, false);

  // Caution sign on front-left panel
  const warnMat = new THREE.MeshStandardMaterial({ map: makeSignTexture("CAUTION: ROBOT", "AUTOMATIC START", "warning"), roughness: 0.4 });
  addBox(0.46, 0.24, 0.015, warnMat, -0.95, 1.38, halfD + 0.025, root, false);

  // ------------------------------------------------------------------ interlocked hinged access gate
  const gatePivot = new THREE.Group();
  gatePivot.position.set(gateX0, 0, halfD);
  root.add(gatePivot);
  {
    const gw = gateX1 - gateX0;
    const bot = 0.16, top = FENCE_H - 0.06, ph = top - bot;
    addBox(gw, 0.04, 0.04, mats.safetyYellow, gw / 2, bot, 0, gatePivot, false);
    addBox(gw, 0.04, 0.04, mats.safetyYellow, gw / 2, top, 0, gatePivot, false);
    addBox(0.04, ph, 0.04, mats.safetyYellow, 0.02, bot + ph / 2, 0, gatePivot, false);
    addBox(0.04, ph, 0.04, mats.safetyYellow, gw - 0.02, bot + ph / 2, 0, gatePivot, false);
    const gm = new THREE.Mesh(new THREE.PlaneGeometry(gw - 0.08, ph - 0.08), mats.wireMesh);
    gm.position.set(gw / 2, bot + ph / 2, 0); gatePivot.add(gm);
    // Silver handle + safety interlock tongue
    const handle = addBox(0.04, 0.22, 0.09, mats.galvMetal, gw - 0.1, 1.08, 0.04, gatePivot, false);
    const lockBox = addBox(0.08, 0.14, 0.07, mats.fireRed, gateX1 + 0.02, 1.08, halfD + 0.03, root, false);
    const gateTarget = addBox(gw, ph, 0.12, new THREE.MeshBasicMaterial({ visible: false }), gw / 2, bot + ph / 2, 0, gatePivot, false);
    const tag = (o) => {
      o.userData.interact = {
        siteId: cell.id, action: "gate",
        label: () => (safety.gateOpen ? `Close ${cell.short} gate` : `Open ${cell.short} gate (interlocked)`),
        hint: "Press E",
        onUse: () => toggleGate(),
      };
      interactables.push(o);
    };
    tag(handle); tag(lockBox); tag(gateTarget);
  }
  const gateCollider = addWorldCollider((gateX0 + gateX1) / 2, halfD, gateX1 - gateX0, 0.14, "cell gate");

  // ------------------------------------------------------------------ external stack light on front-left post
  const stackGroup = new THREE.Group();
  stackGroup.position.set(-halfW, FENCE_H + 0.05, halfD);
  root.add(stackGroup);
  addBox(0.035, 0.36, 0.035, mats.galvMetal, 0, 0.18, 0, stackGroup, false);
  const makeLens = (y, hex) => {
    const m = new THREE.MeshStandardMaterial({ color: hex, emissive: hex, emissiveIntensity: 0.05, roughness: 0.2, metalness: 0.1 });
    const o = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.085, 20), m);
    o.position.set(0, y, 0); stackGroup.add(o);
    return m;
  };
  const beacon = {
    green: makeLens(0.39, 0x22c55e),
    amber: makeLens(0.48, 0xf59e0b),
    red: makeLens(0.57, 0xef4444),
  };
  addBox(0.09, 0.02, 0.09, mats.steelDark, 0, 0.625, 0, stackGroup, false);

  // ------------------------------------------------------------------ operator HMI pedestal (front-left outside fence)
  const hmiX = -0.95, hmiZ = halfD + 0.42;
  const hmiGroup = new THREE.Group();
  hmiGroup.position.set(hmiX, 0, hmiZ);
  root.add(hmiGroup);
  addWorldCollider(hmiX, hmiZ, 0.56, 0.46, "HMI pedestal");

  // Anti-fatigue rubber mat in front of HMI
  const matMesh = addBox(0.95, 0.014, 0.62, mats.rubberMat, hmiX, 0.007, hmiZ + 0.52, root, false);
  matMesh.receiveShadow = true;

  // Pedestal base, column, sloped enclosure
  addBox(0.36, 0.03, 0.36, mats.steelDark, 0, 0.015, 0, hmiGroup);
  addBox(0.11, 1.05, 0.11, mats.steelDark, 0, 0.54, -0.02, hmiGroup);
  const head = new THREE.Group();
  head.position.set(0, 1.15, 0.02);
  head.rotation.x = -0.42; // angled toward operator
  hmiGroup.add(head);
  addBox(0.52, 0.44, 0.12, mats.cabinetGrey, 0, 0, -0.06, head);
  addBox(0.48, 0.40, 0.015, mats.steelDark, 0, 0, 0.005, head, false);

  // Live HMI canvas screen
  const hmiCanvas = document.createElement("canvas");
  hmiCanvas.width = 512; hmiCanvas.height = 300;
  const hmiCtx = hmiCanvas.getContext("2d");
  const hmiTex = new THREE.CanvasTexture(hmiCanvas);
  hmiTex.colorSpace = THREE.SRGBColorSpace;
  const screenMat = new THREE.MeshStandardMaterial({ map: hmiTex, emissiveMap: hmiTex, emissive: 0xffffff, emissiveIntensity: 0.55, roughness: 0.25 });
  const screenMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.245), screenMat);
  screenMesh.position.set(0, 0.065, 0.016);
  head.add(screenMesh);
  screenMesh.userData.interact = {
    siteId: cell.id, action: "hmi",
    label: () => `Open ${cell.name} control panel`,
    hint: "Press E (overlay) · Q (next run)",
    onUse: ({ openOverlay }) => openOverlay(cell),
    onAlt: () => nextRun(),
  };
  interactables.push(screenMesh);

  // Physical operator pushbuttons below the screen
  function makeButton(x, colorHex, action, labelFn, onUse, isMushroom = false) {
    const bezel = new THREE.Mesh(new THREE.CylinderGeometry(isMushroom ? 0.032 : 0.02, isMushroom ? 0.032 : 0.02, 0.012, 20),
      isMushroom ? mats.safetyYellow : mats.steelDark);
    bezel.rotation.x = Math.PI / 2; bezel.position.set(x, -0.115, 0.015); head.add(bezel);
    const btnMat = new THREE.MeshStandardMaterial({ color: colorHex, emissive: colorHex, emissiveIntensity: 0.12, roughness: 0.3, metalness: 0.1 });
    const geo = isMushroom ? new THREE.CylinderGeometry(0.026, 0.022, 0.026, 20) : new THREE.CylinderGeometry(0.015, 0.015, 0.016, 20);
    const btn = new THREE.Mesh(geo, btnMat);
    btn.rotation.x = Math.PI / 2; btn.position.set(x, -0.115, isMushroom ? 0.032 : 0.024); head.add(btn);
    btn.userData.z0 = btn.position.z;
    btn.userData.interact = { siteId: cell.id, action, label: labelFn, hint: "Press E", onUse };
    interactables.push(btn);
    return { mesh: btn, mat: btnMat };
  }

  const btnStart = makeButton(-0.16, 0x16a34a, "start", () => `${cell.short}: START (Auto)`, () => pressStart());
  const btnStop = makeButton(-0.08, 0xdc2626, "stop", () => `${cell.short}: STOP`, () => pressStop());
  const btnReset = makeButton(0.0, 0x2563eb, "reset", () => `${cell.short}: RESET safety`, () => pressReset());
  const btnRun = makeButton(0.08, 0x64748b, "run", () => `${cell.short}: Next run (${cell.run.label})`, () => nextRun());
  const btnEstop = makeButton(0.17, 0xef4444, "estop", () => (safety.estopLatched ? `${cell.short}: Release E-STOP` : `${cell.short}: E-STOP`), () => toggleEstop(), true);

  // ------------------------------------------------------------------ safety state machine
  const safety = {
    state: "AUTO",          // AUTO | IDLE | PSTOP | ESTOP | RESET_REQ
    gateOpen: false,
    estopLatched: false,
    gateAngle: 0,
    message: "AUTO RUNNING",
    lastMsgTime: 0,
  };
  let simTime = 0;
  let lastLines = "";
  let lastHmiDraw = -1;
  let runIdx = 0;
  let clock = 0;

  function notify(msg) {
    safety.message = msg;
    safety.lastMsgTime = clock;
  }

  function pressStart() {
    if (safety.estopLatched) { notify("RELEASE E-STOP FIRST"); onAudio?.("beep_err", position); return false; }
    if (safety.gateOpen) { notify("CLOSE GUARD GATE FIRST"); onAudio?.("beep_err", position); return false; }
    if (safety.state === "RESET_REQ" || safety.state === "PSTOP" || safety.state === "ESTOP") {
      notify("PRESS RESET FIRST"); onAudio?.("beep_err", position); return false;
    }
    safety.state = "AUTO";
    notify("AUTO RUNNING");
    onAudio?.("click", position);
    return true;
  }

  function pressStop() {
    if (safety.state === "AUTO") {
      safety.state = "IDLE";
      notify("STOPPED BY OPERATOR");
      onAudio?.("click", position);
      return true;
    }
    return false;
  }

  function pressReset() {
    if (safety.estopLatched) { notify("RELEASE E-STOP FIRST"); onAudio?.("beep_err", position); return false; }
    if (safety.gateOpen) { notify("CLOSE GUARD GATE FIRST"); onAudio?.("beep_err", position); return false; }
    if (safety.state !== "AUTO") {
      safety.state = "IDLE";
      notify("SAFETY OK · READY");
      onAudio?.("click", position);
      return true;
    }
    return false;
  }

  function toggleEstop() {
    safety.estopLatched = !safety.estopLatched;
    if (safety.estopLatched) {
      safety.state = "ESTOP";
      notify("E-STOP LATCHED");
      onAudio?.("alarm", position);
    } else {
      safety.state = safety.gateOpen ? "PSTOP" : "RESET_REQ";
      notify(safety.gateOpen ? "GATE OPEN" : "E-STOP RELEASED · PRESS RESET");
      onAudio?.("click", position);
    }
    return safety.estopLatched;
  }

  function toggleGate() {
    safety.gateOpen = !safety.gateOpen;
    gateCollider.disabled = safety.gateOpen;
    onAudio?.("latch", position);
    if (safety.gateOpen) {
      if (safety.state === "AUTO") {
        safety.state = "PSTOP";
        notify("GUARD DOOR OPEN · P-STOP");
        onAudio?.("alarm", position);
      } else if (!safety.estopLatched) {
        safety.state = "PSTOP";
        notify("GUARD DOOR OPEN");
      }
    } else {
      if (!safety.estopLatched && safety.state === "PSTOP") {
        safety.state = "RESET_REQ";
        notify("GATE CLOSED · PRESS RESET");
      }
    }
    return safety.gateOpen;
  }

  function nextRun() {
    runIdx = (runIdx + 1) % cell.runs.length;
    cell.setRun(cell.runs[runIdx].id);
    simTime = 0;
    notify(`RUN: ${cell.run.label.toUpperCase()}`);
    onAudio?.("click", position);
    drawHmi(true);
    return cell.run.id;
  }

  function setRun(id) {
    const idx = cell.runs.findIndex((r) => r.id === id);
    if (idx >= 0) runIdx = idx;
    cell.setRun(id);
    simTime = 0;
    drawHmi(true);
  }

  // ------------------------------------------------------------------ HMI canvas drawing
  function drawHmi(force = false) {
    if (!force && clock - lastHmiDraw < 0.2) return;
    lastHmiDraw = clock;
    const g = hmiCtx, W = hmiCanvas.width, H = hmiCanvas.height;
    const sig = cell.signals();

    g.fillStyle = "#0b1220"; g.fillRect(0, 0, W, H);
    // Header bar
    const stateColors = {
      AUTO: "#15803d", IDLE: "#b45309", PSTOP: "#b91c1c", ESTOP: "#dc2626", RESET_REQ: "#1d4ed8",
    };
    g.fillStyle = "#162033"; g.fillRect(0, 0, W, 52);
    g.fillStyle = "#e2e8f0"; g.font = "bold 20px system-ui, sans-serif"; g.textAlign = "left";
    g.fillText(`CELL 0${index + 1}  ${cell.short}`, 14, 33);

    g.fillStyle = stateColors[safety.state] || "#475569";
    g.fillRect(W - 150, 8, 138, 36);
    g.fillStyle = "#ffffff"; g.font = "bold 17px system-ui, sans-serif"; g.textAlign = "center";
    g.fillText(safety.state === "RESET_REQ" ? "RESET REQ" : safety.state, W - 81, 32);

    // Status message
    g.textAlign = "left";
    g.fillStyle = (safety.state === "ESTOP" || safety.state === "PSTOP" || sig.hold) ? "#fca5a5" : "#93c5fd";
    g.font = "bold 18px system-ui, sans-serif";
    g.fillText(sig.hold && safety.state === "AUTO" ? `HOLD: ${sig.hold}` : safety.message, 16, 84, W - 32);

    // Run & step
    g.fillStyle = "#94a3b8"; g.font = "15px system-ui, sans-serif";
    g.fillText(`RUN: ${cell.run.label}`, 16, 114, W - 32);
    g.fillStyle = "#f8fafc"; g.font = "16px monospace";
    g.fillText(`STEP: ${sig.step}`, 16, 142, W - 32);

    // KPI boxes
    const kpi = (x, label, val, col) => {
      g.fillStyle = "#131e31"; g.fillRect(x, 160, 150, 74);
      g.strokeStyle = "#263652"; g.lineWidth = 2; g.strokeRect(x, 160, 150, 74);
      g.fillStyle = "#94a3b8"; g.font = "13px system-ui, sans-serif"; g.fillText(label, x + 10, 182);
      g.fillStyle = col; g.font = "bold 28px monospace"; g.fillText(val, x + 10, 218);
    };
    kpi(16, "GOOD", String(sig.good), "#4ade80");
    kpi(180, "REJECT", String(sig.reject), sig.reject > 0 ? "#fb923c" : "#cbd5e1");
    kpi(344, "AIR SUPPLY", `${sig.pSup.toFixed(1)} bar`, sig.pSup < 4.5 ? "#f87171" : "#38bdf8");

    // Footer bar
    g.fillStyle = "#162033"; g.fillRect(0, H - 46, W, 46);
    g.fillStyle = "#cbd5e1"; g.font = "14px system-ui, sans-serif";
    g.fillText(`${sig.extra}  ·  t=${cell.t.toFixed(1)}s`, 16, H - 18);
    g.fillStyle = "#facc15"; g.textAlign = "right";
    g.fillText("[E] Full Panel  [Q] Run", W - 14, H - 18);
    hmiTex.needsUpdate = true;
  }

  // ------------------------------------------------------------------ per-frame update
  function update(dt) {
    clock += dt;
    // Animate gate swing
    const targetAng = safety.gateOpen ? 1.75 : 0;
    safety.gateAngle += (targetAng - safety.gateAngle) * Math.min(1, dt * 8);
    gatePivot.rotation.y = -safety.gateAngle;

    // E-stop button physical depression
    btnEstop.mesh.position.z = btnEstop.mesh.userData.z0 - (safety.estopLatched ? 0.01 : 0);

    // Advance simulation only when AUTO
    if (safety.state === "AUTO") {
      simTime += dt;
      if (simTime >= cell.duration) simTime = 0;
      cell.applyFrame(simTime);
    }

    const sig = cell.signals();
    // Pneumatic exhaust audio cue when a tube transitions to "exh"
    if (safety.state === "AUTO" && sig.lines && sig.lines !== lastLines) {
      if (lastLines && sig.lines.includes("exh") && !lastLines.includes("exh")) {
        onAudio?.("pneumatic", position);
      }
      lastLines = sig.lines;
    }

    // External stack light & button lamps
    const blink = Math.sin(clock * 7) > 0 ? 1 : 0.05;
    let gOn = 0.04, aOn = 0.04, rOn = 0.04;
    if (safety.state === "ESTOP" || safety.state === "PSTOP") {
      rOn = 3.2 * blink;
    } else if (safety.state === "RESET_REQ") {
      aOn = 2.6 * blink;
    } else if (safety.state === "IDLE") {
      aOn = 2.2;
    } else {
      gOn = sig.green ? 2.6 : 0.04;
      aOn = sig.amber ? 2.6 : 0.04;
      rOn = sig.red ? 3.2 : 0.04;
    }
    beacon.green.emissiveIntensity = gOn;
    beacon.amber.emissiveIntensity = aOn;
    beacon.red.emissiveIntensity = rOn;

    btnStart.mat.emissiveIntensity = safety.state === "AUTO" ? 1.8 : 0.1;
    btnReset.mat.emissiveIntensity = safety.state === "RESET_REQ" ? 2.2 * blink : 0.1;

    drawHmi(false);
  }

  drawHmi(true);

  return {
    id: cell.id,
    cell,
    root,
    position,
    colliders,
    interactables,
    safety,
    hmiStandPos: { x: position.x + hmiX, z: position.z + hmiZ + 0.95 },
    pressStart, pressStop, pressReset, toggleEstop, toggleGate, nextRun, setRun,
    update,
  };
}
