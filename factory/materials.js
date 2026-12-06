// PBR materials, HDRI environment, and procedural industrial canvas textures (wire mesh, hazard tape, ISO 7010 signs).
import * as THREE from "three";
import { HDRLoader } from "three/addons/loaders/HDRLoader.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";

const TEX_BASE = "./factory/assets/tex/";
const HDR_URL = "./factory/assets/hdr/industrial_workshop_foundry_1k.hdr";

function makeCanvas(w, h, draw) {
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  draw(c.getContext("2d"), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

function makeWireMeshTextures() {
  const c = document.createElement("canvas"); c.width = 128; c.height = 128;
  const g = c.getContext("2d");
  g.clearRect(0, 0, 128, 128);
  g.strokeStyle = "#ffffff";
  g.lineWidth = 4;
  // 2x2 welded wire grid per tile (fine industrial mesh)
  for (const p of [0, 64, 128]) {
    g.beginPath(); g.moveTo(p, 0); g.lineTo(p, 128); g.stroke();
    g.beginPath(); g.moveTo(0, p); g.lineTo(128, p); g.stroke();
  }
  const alpha = new THREE.CanvasTexture(c);
  alpha.wrapS = alpha.wrapT = THREE.RepeatWrapping;
  alpha.repeat.set(16, 16);
  alpha.anisotropy = 8;
  return alpha;
}

function makeHazardTapeTexture(repX = 12, repY = 1) {
  const t = makeCanvas(256, 256, (g, w, h) => {
    g.fillStyle = "#e6b800"; g.fillRect(0, 0, w, h);
    g.fillStyle = "#18181a";
    for (let i = -h; i < w + h; i += 64) {
      g.beginPath();
      g.moveTo(i, 0); g.lineTo(i + 32, 0);
      g.lineTo(i + 32 - h, h); g.lineTo(i - h, h);
      g.closePath(); g.fill();
    }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repX, repY);
  return t;
}

function makeWalkwayTexture() {
  const t = makeCanvas(512, 512, (g, w, h) => {
    g.fillStyle = "#2b6b49"; g.fillRect(0, 0, w, h);
    // subtle anti-slip speckle
    for (let i = 0; i < 6000; i++) {
      const x = (Math.sin(i * 12.9898) * 43758.5453) % 1;
      const y = (Math.sin(i * 78.233) * 43758.5453) % 1;
      const px = Math.abs(x) * w, py = Math.abs(y) * h;
      g.fillStyle = i % 2 ? "rgba(255,255,255,0.04)" : "rgba(0,0,0,0.06)";
      g.fillRect(px, py, 2, 2);
    }
    // white border lines along left/right edges
    g.fillStyle = "#e6ece8";
    g.fillRect(0, 0, 18, h);
    g.fillRect(w - 18, 0, 18, h);
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(1, 10);
  return t;
}

export function makeSignTexture(title, subtitle, style = "info") {
  const palettes = {
    warning: { bg: "#eab308", fg: "#111111", border: "#111111", badge: "!" },
    mandatory: { bg: "#1d4ed8", fg: "#f8fafc", border: "#f8fafc", badge: "PPE" },
    danger: { bg: "#dc2626", fg: "#ffffff", border: "#ffffff", badge: "STOP" },
    safe: { bg: "#15803d", fg: "#ffffff", border: "#ffffff", badge: "+" },
    cell: { bg: "#1e293b", fg: "#f8fafc", border: "#eab308", badge: "" },
    info: { bg: "#0f172a", fg: "#e2e8f0", border: "#38bdf8", badge: "" },
  };
  const p = palettes[style] || palettes.info;
  return makeCanvas(512, 256, (g, w, h) => {
    g.fillStyle = p.bg; g.fillRect(0, 0, w, h);
    g.strokeStyle = p.border; g.lineWidth = 14; g.strokeRect(12, 12, w - 24, h - 24);
    let tx = w / 2;
    if (p.badge) {
      g.fillStyle = p.fg;
      g.beginPath(); g.arc(84, h / 2, 48, 0, Math.PI * 2); g.fill();
      g.fillStyle = p.bg; g.font = "bold 38px system-ui, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
      g.fillText(p.badge, 84, h / 2 + 2);
      tx = 315;
    }
    g.fillStyle = p.fg; g.textAlign = "center"; g.textBaseline = "middle";
    g.font = "bold 40px system-ui, sans-serif";
    g.fillText(title, tx, subtitle ? h * 0.38 : h * 0.5, w - (p.badge ? 180 : 60));
    if (subtitle) {
      g.font = "600 24px system-ui, sans-serif";
      g.fillText(subtitle, tx, h * 0.68, w - (p.badge ? 180 : 60));
    }
  });
}

export async function loadMaterials(renderer) {
  const tl = new THREE.TextureLoader();
  const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());

  function loadSet(name, rx, ry) {
    const load = (suf, srgb) => {
      const t = tl.load(`${TEX_BASE}${name}_${suf}.jpg`);
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(rx, ry);
      t.anisotropy = maxAniso;
      if (srgb) t.colorSpace = THREE.SRGBColorSpace;
      return t;
    };
    return { map: load("diff", true), normalMap: load("nor", false), roughnessMap: load("rough", false) };
  }

  // HDRI environment
  const pmrem = new THREE.PMREMGenerator(renderer);
  let envTex;
  try {
    const hdr = await new HDRLoader().loadAsync(HDR_URL);
    envTex = pmrem.fromEquirectangular(hdr).texture;
    hdr.dispose();
  } catch (e) {
    console.warn("HDRI load failed, falling back to RoomEnvironment:", e);
    envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  }
  pmrem.dispose();

  const floorMaps = loadSet("concrete_floor_02", 8, 5.5);
  const dadoMaps = loadSet("concrete_wall_008", 8, 1);
  const wallMaps = loadSet("corrugated_iron_02", 12, 3);
  const metalMaps = loadSet("metal_plate", 2, 2);
  const shutterMaps = loadSet("painted_metal_shutter", 2, 2);

  const wireAlpha = makeWireMeshTextures();
  const hazardTex = makeHazardTapeTexture(16, 1);
  const hazardColTex = makeHazardTapeTexture(3, 1);
  const walkwayTex = makeWalkwayTexture();

  const mats = {
    envTex,
    concreteFloor: new THREE.MeshStandardMaterial({ ...floorMaps, color: 0xd6d9dc, roughness: 0.72, metalness: 0.05 }),
    epoxyCell: new THREE.MeshStandardMaterial({ ...floorMaps, color: 0x8b959e, roughness: 0.42, metalness: 0.08 }),
    walkway: new THREE.MeshStandardMaterial({ map: walkwayTex, roughness: 0.55, metalness: 0.05 }),
    hazardTape: new THREE.MeshStandardMaterial({ map: hazardTex, roughness: 0.5, metalness: 0.05 }),
    hazardCol: new THREE.MeshStandardMaterial({ map: hazardColTex, roughness: 0.45, metalness: 0.1 }),
    dadoWall: new THREE.MeshStandardMaterial({ ...dadoMaps, color: 0x9ca3af, roughness: 0.85, metalness: 0.05 }),
    upperWall: new THREE.MeshStandardMaterial({ ...wallMaps, color: 0xdce2e8, roughness: 0.62, metalness: 0.25 }),
    roofDeck: new THREE.MeshStandardMaterial({ color: 0x4b5563, roughness: 0.8, metalness: 0.3 }),
    skylight: new THREE.MeshStandardMaterial({ color: 0xe6f2ff, emissive: 0xcbe4ff, emissiveIntensity: 1.4, roughness: 0.2 }),
    steelBlue: new THREE.MeshStandardMaterial({ ...metalMaps, color: 0x1d4e89, roughness: 0.45, metalness: 0.55 }),
    steelTruss: new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.5, metalness: 0.6 }),
    steelDark: new THREE.MeshStandardMaterial({ ...metalMaps, color: 0x262b33, roughness: 0.5, metalness: 0.65 }),
    galvMetal: new THREE.MeshStandardMaterial({ ...metalMaps, color: 0xb8c0c8, roughness: 0.38, metalness: 0.8 }),
    safetyYellow: new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.38, metalness: 0.25 }),
    wireMesh: new THREE.MeshStandardMaterial({ color: 0x181b20, alphaMap: wireAlpha, alphaTest: 0.35, transparent: false, side: THREE.DoubleSide, roughness: 0.5, metalness: 0.6 }),
    polyGuard: new THREE.MeshPhysicalMaterial({ color: 0xe6f2ff, transparent: true, opacity: 0.14, roughness: 0.08, metalness: 0.05, depthWrite: false, side: THREE.DoubleSide }),
    airPipeBlue: new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.35, metalness: 0.55 }),
    shutter: new THREE.MeshStandardMaterial({ ...shutterMaps, color: 0xb8c0c6, roughness: 0.55, metalness: 0.4 }),
    cabinetGrey: new THREE.MeshStandardMaterial({ color: 0xcbd0d6, roughness: 0.42, metalness: 0.25 }),
    rubberMat: new THREE.MeshStandardMaterial({ color: 0x1a1c20, roughness: 0.92, metalness: 0.02 }),
    palletWood: new THREE.MeshStandardMaterial({ color: 0xa67c52, roughness: 0.88, metalness: 0.0 }),
    woodBench: new THREE.MeshStandardMaterial({ color: 0x8f6640, roughness: 0.75, metalness: 0.05 }),
    kltBlue: new THREE.MeshStandardMaterial({ color: 0x1e40af, roughness: 0.45, metalness: 0.05 }),
    kltGrey: new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.48, metalness: 0.05 }),
    fireRed: new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.32, metalness: 0.3 }),
    firstAidGreen: new THREE.MeshStandardMaterial({ color: 0x16a34a, roughness: 0.35, metalness: 0.1 }),
    ledHighBay: new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xf8fbff, emissiveIntensity: 3.2, roughness: 0.15 }),
    windowGlass: new THREE.MeshStandardMaterial({ color: 0xcce4ff, emissive: 0xaed2f7, emissiveIntensity: 0.85, roughness: 0.15, metalness: 0.1 }),
    rackOrange: new THREE.MeshStandardMaterial({ color: 0xea580c, roughness: 0.45, metalness: 0.35 }),
  };

  return mats;
}
