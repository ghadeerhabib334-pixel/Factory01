// Main entry point for the walkable industrial factory hall: renderer, post-processing (GTAO, Bloom, SMAA,
// ACES Filmic), parallel cell loading, hall & cell sites, first-person player, interaction, audio, mini-map HUD.
import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { GTAOPass } from "three/addons/postprocessing/GTAOPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { SMAAPass } from "three/addons/postprocessing/SMAAPass.js";

import { loadMaterials } from "./materials.js";
import { buildHall, HALL } from "./hall.js";
import { createPressCell } from "./cells/pressCell.js";
import { createM1Cell } from "./cells/m1Cell.js";
import { createCellSite } from "./cellsite.js";
import { createPlayer } from "./player.js";
import { createInteractor } from "./interact.js";
import { createAudio } from "./audio.js";

const $ = (id) => document.getElementById(id);

const CELL_POSITIONS = [
  { x: -3.6, z: -1.1 }, // Cell 01: Press-fit + leak test
  { x:  3.6, z: -1.1 }, // Cell 02: M1 x Epson T3
];

async function init() {
  const canvas = $("c3d");
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance", preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x1b222c);
  scene.fog = new THREE.FogExp2(0x1e2530, 0.014);

  const camera = new THREE.PerspectiveCamera(70, window.innerWidth / Math.max(1, window.innerHeight), 0.05, 80);

  // Loading progress tracking
  const prog = { mats: 0, press: 0, m1: 0 };
  const updateProgress = (msg) => {
    const pct = Math.round((prog.mats * 0.2 + prog.press * 0.45 + prog.m1 * 0.35) * 100);
    $("loadFill").style.width = `${pct}%`;
    if (msg) $("loadMsg").textContent = msg;
  };
  updateProgress("Loading textures, HDRI & 3D machines...");

  const [mats, pressCell, m1Cell] = await Promise.all([
    loadMaterials(renderer).then((m) => { prog.mats = 1; updateProgress(); return m; }),
    createPressCell({ onProgress: (p) => { prog.press = p; updateProgress(); } }).then((c) => { prog.press = 1; updateProgress(); return c; }),
    createM1Cell({ onProgress: (p) => { prog.m1 = p; updateProgress(); } }).then((c) => { prog.m1 = 1; updateProgress(); return c; }),
  ]);

  scene.environment = mats.envTex;
  scene.environmentIntensity = 0.72;

  updateProgress("Building production hall...");
  const hall = buildHall(scene, mats, CELL_POSITIONS);

  let playerPosRef = null;
  const audio = createAudio(() => playerPosRef);

  const sites = [
    createCellSite({ cell: pressCell, index: 0, position: CELL_POSITIONS[0], mats, onAudio: (k, p) => audio.play(k, p) }),
    createCellSite({ cell: m1Cell, index: 1, position: CELL_POSITIONS[1], mats, onAudio: (k, p) => audio.play(k, p) }),
  ];
  for (const s of sites) scene.add(s.root);

  const allColliders = [...hall.colliders, ...sites.flatMap((s) => s.colliders)];
  const allInteractables = sites.flatMap((s) => s.interactables);

  const startScreen = $("startScreen");
  const crosshair = $("crosshair");
  const helpModal = $("helpModal");

  const player = createPlayer(camera, canvas, {
    getColliders: () => allColliders,
    onStep: () => audio.play("step"),
    onLockChange: (locked) => {
      crosshair.classList.toggle("hidden", !locked);
      if (locked) {
        startScreen.classList.add("hidden");
        helpModal.classList.add("hidden");
        audio.ensureStarted();
      }
    },
  });
  playerPosRef = player.pos;

  let overlayPaused = false;
  const interactor = createInteractor({
    camera,
    interactables: allInteractables,
    player,
    onOverlayChange: (open) => {
      overlayPaused = open;
      crosshair.classList.toggle("hidden", open || !player.locked);
    },
  });

  // ------------------------------------------------------------------ Post-processing pipeline & quality levels
  let composer = null, gtaoPass = null, bloomPass = null, smaaPass = null;
  let quality = "high";

  function buildComposer() {
    const w = Math.max(1, window.innerWidth), h = Math.max(1, window.innerHeight);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();

    composer = new EffectComposer(renderer);
    composer.addPass(new RenderPass(scene, camera));

    try {
      gtaoPass = new GTAOPass(scene, camera, w, h);
      gtaoPass.output = GTAOPass.OUTPUT.Default;
      gtaoPass.updateGtaoMaterial({ radius: 0.35, distanceExponent: 1.5, thickness: 1.2, samples: 12 });
      composer.addPass(gtaoPass);
    } catch (e) {
      console.warn("GTAO unavailable:", e);
      gtaoPass = null;
    }

    bloomPass = new UnrealBloomPass(new THREE.Vector2(w, h), 0.22, 0.35, 1.05);
    composer.addPass(bloomPass);

    composer.addPass(new OutputPass());

    try {
      smaaPass = new SMAAPass(w * renderer.getPixelRatio(), h * renderer.getPixelRatio());
      composer.addPass(smaaPass);
    } catch {
      smaaPass = null;
    }
  }
  buildComposer();

  function setQuality(q) {
    quality = q;
    const isHigh = q === "high", isLow = q === "low";
    renderer.shadowMap.enabled = !isLow;
    hall.sun.castShadow = !isLow;
    if (gtaoPass) gtaoPass.enabled = isHigh;
    if (bloomPass) bloomPass.enabled = !isLow;
    if (smaaPass) smaaPass.enabled = !isLow;
    $("qBadge").textContent = `GFX: ${q.toUpperCase()} [F1]`;
  }
  setQuality("high");

  window.addEventListener("resize", () => {
    const w = Math.max(1, window.innerWidth), h = Math.max(1, window.innerHeight);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    composer?.setSize(w, h);
  });

  // ------------------------------------------------------------------ Start screen, presets & hotkeys
  $("loadBox").classList.add("hidden");
  $("enterBtn").classList.remove("hidden");
  $("enterBtn").addEventListener("click", () => {
    startScreen.classList.add("hidden");
    audio.ensureStarted();
    player.lock();
  });
  canvas.addEventListener("click", () => {
    if (!interactor.overlayOpen && !player.locked && startScreen.classList.contains("hidden") && helpModal.classList.contains("hidden")) {
      audio.ensureStarted();
      player.lock();
    }
  });

  function walkToCell(idx) {
    const s = sites[idx];
    const target = s.hmiStandPos;
    const wps = [];
    if (Math.abs(player.pos.z - 2.3) > 0.6) wps.push({ x: player.pos.x, z: 2.3 });
    wps.push({ x: target.x, z: 2.3 });
    wps.push({ x: target.x, z: target.z });
    // Look slightly right toward the cell center & HMI
    const lookYaw = Math.atan2(-(s.position.x - target.x) * 0.4, -(s.position.z - target.z));
    player.walkTo(wps, lookYaw, -0.1);
  }

  window.addEventListener("keydown", (e) => {
    if (interactor.overlayOpen) return;
    if (e.code === "Digit1") walkToCell(0);
    else if (e.code === "Digit2") walkToCell(1);
    else if (e.code === "Digit0") player.walkTo([{ x: player.pos.x, z: 2.3 }, { x: 0, z: 2.3 }, { x: 0, z: 6.2 }], 0, -0.05);
    else if (e.code === "KeyM") {
      const m = audio.toggleMute();
      $("mBadge").textContent = m ? "AUDIO: MUTED [M]" : "AUDIO: ON [M]";
    } else if (e.code === "KeyH") {
      const show = helpModal.classList.toggle("hidden");
      if (!show) player.unlock();
    } else if (e.code === "F1") {
      e.preventDefault();
      const order = ["high", "medium", "low"];
      setQuality(order[(order.indexOf(quality) + 1) % order.length]);
    }
  });
  $("helpClose").addEventListener("click", () => helpModal.classList.add("hidden"));

  // ------------------------------------------------------------------ Mini-map & HUD
  const mapCanvas = $("minimap");
  const mapCtx = mapCanvas.getContext("2d");

  function drawMinimap() {
    const g = mapCtx, W = mapCanvas.width, H = mapCanvas.height;
    const sx = (x) => ((x + HALL.W / 2) / HALL.W) * (W - 16) + 8;
    const sz = (z) => ((z + HALL.D / 2) / HALL.D) * (H - 16) + 8;
    g.clearRect(0, 0, W, H);
    g.fillStyle = "rgba(15, 23, 42, 0.85)"; g.fillRect(0, 0, W, H);
    g.strokeStyle = "#475569"; g.lineWidth = 2; g.strokeRect(8, 8, W - 16, H - 16);

    // Walkway
    g.fillStyle = "rgba(43, 107, 73, 0.7)";
    g.fillRect(sx(-10), sz(1.6), sx(10) - sx(-10), sz(3.0) - sz(1.6));
    g.fillRect(sx(-0.7), sz(2.3), sx(0.7) - sx(-0.7), sz(7.7) - sz(2.3));

    // Cells
    for (let i = 0; i < sites.length; i++) {
      const s = sites[i];
      const st = s.safety.state;
      g.fillStyle = st === "AUTO" ? "#16a34a" : (st === "ESTOP" || st === "PSTOP") ? "#dc2626" : "#d97706";
      const x0 = sx(s.position.x - 1.6), z0 = sz(s.position.z - 1.2);
      const cw = sx(s.position.x + 1.6) - x0, ch = sz(s.position.z + 1.2) - z0;
      g.fillRect(x0, z0, cw, ch);
      g.fillStyle = "#ffffff"; g.font = "bold 10px system-ui"; g.textAlign = "center";
      g.fillText(`C${i + 1}`, x0 + cw / 2, z0 + ch / 2 + 3);
    }

    // Player dot & facing cone
    const px = sx(player.pos.x), pz = sz(player.pos.z);
    const fx = -Math.sin(player.yaw), fz = -Math.cos(player.yaw);
    g.strokeStyle = "#38bdf8"; g.lineWidth = 2;
    g.beginPath(); g.moveTo(px, pz); g.lineTo(px + fx * 11, pz + fz * 11); g.stroke();
    g.fillStyle = "#f8fafc"; g.beginPath(); g.arc(px, pz, 3.5, 0, Math.PI * 2); g.fill();
  }

  let hudAccum = 0;
  function updateHud(dt) {
    hudAccum += dt;
    if (hudAccum < 0.2) return;
    hudAccum = 0;
    const now = new Date();
    $("clock").textContent = now.toTimeString().slice(0, 8);
    $("cellHud").innerHTML = sites.map((s, i) => {
      const sig = s.cell.signals();
      const cls = s.safety.state === "AUTO" ? "ok" : (s.safety.state === "ESTOP" || s.safety.state === "PSTOP") ? "err" : "warn";
      return `<div class="cell-pill"><span class="dot ${cls}"></span><b>C${i + 1}</b> ${s.cell.short} <span class="dim">G:${sig.good} R:${sig.reject}</span></div>`;
    }).join("");
    drawMinimap();
  }

  // ------------------------------------------------------------------ Main render loop
  let last = performance.now();
  let fps = 60;
  function loop(now) {
    requestAnimationFrame(loop);
    const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
    last = now;
    fps = fps * 0.92 + (1 / dt) * 0.08;

    if (overlayPaused) return;

    player.update(dt);
    for (const s of sites) s.update(dt);
    interactor.update();
    updateHud(dt);

    if (quality === "low" || !composer) {
      renderer.render(scene, camera);
    } else {
      composer.render();
    }
  }

  window.__factory = {
    ready: true,
    sites,
    player,
    interactor,
    audio,
    setQuality,
    scene,
    camera,
    renderer,
    walkToCell,
    get fps() { return Math.round(fps); },
  };

  requestAnimationFrame(loop);
}

init().catch((err) => {
  console.error(err);
  $("loadMsg").textContent = `Load error: ${err.message}`;
});
