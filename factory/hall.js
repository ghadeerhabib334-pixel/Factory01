// Industrial production hall (24 x 16 x 7.5 m): concrete floor, steel columns & roof trusses, walls with clerestory
// windows, overhead cable tray & compressed-air main, high-bay LEDs, floor walkways, pallet racking, workbench, signs.
import * as THREE from "three";
import { makeSignTexture } from "./materials.js";

export const HALL = { W: 24, D: 16, H: 7.5 };

export function buildHall(scene, mats, cellPositions) {
  const root = new THREE.Group();
  root.name = "factory_hall";
  scene.add(root);

  const colliders = []; // { minX, maxX, minZ, maxZ, label }
  const addCollider = (cx, cz, sx, sz, label = "prop") => {
    colliders.push({ minX: cx - sx / 2, maxX: cx + sx / 2, minZ: cz - sz / 2, maxZ: cz + sz / 2, label });
  };
  const addBox = (w, h, d, m, x, y, z, shadow = true) => {
    const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
    o.position.set(x, y, z);
    o.castShadow = shadow;
    o.receiveShadow = true;
    root.add(o);
    return o;
  };
  const addCyl = (r, len, m, x, y, z, rotAxis = null, seg = 16) => {
    const o = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, seg), m);
    if (rotAxis === "x") o.rotation.z = Math.PI / 2;
    else if (rotAxis === "z") o.rotation.x = Math.PI / 2;
    o.position.set(x, y, z);
    o.castShadow = false;
    o.receiveShadow = true;
    root.add(o);
    return o;
  };

  const { W, D, H } = HALL;

  // ------------------------------------------------------------------ floor & markings
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, D), mats.concreteFloor);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  root.add(floor);

  // Expansion joint saw-cuts every 6 m
  const jointMat = new THREE.MeshBasicMaterial({ color: 0x3b4046 });
  for (const x of [-6, 0, 6]) {
    const j = new THREE.Mesh(new THREE.PlaneGeometry(0.018, D), jointMat);
    j.rotation.x = -Math.PI / 2; j.position.set(x, 0.002, 0); root.add(j);
  }
  for (const z of [-4, 0, 4]) {
    const j = new THREE.Mesh(new THREE.PlaneGeometry(W, 0.018), jointMat);
    j.rotation.x = -Math.PI / 2; j.position.set(0, 0.002, z); root.add(j);
  }

  // Green pedestrian walkway: East-West main aisle at z = +2.3, plus entrance spur at x = 0
  const mainWalk = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 20), mats.walkway);
  mainWalk.rotation.x = -Math.PI / 2; mainWalk.rotation.z = Math.PI / 2;
  mainWalk.position.set(0, 0.004, 2.3); mainWalk.receiveShadow = true; root.add(mainWalk);

  const spurTex = mats.walkway.map.clone(); spurTex.needsUpdate = true; spurTex.repeat.set(1, 2.5);
  const spurMat = new THREE.MeshStandardMaterial({ map: spurTex, roughness: 0.55, metalness: 0.05 });
  const spur = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 4.7), spurMat);
  spur.rotation.x = -Math.PI / 2; spur.position.set(0, 0.003, 5.35); spur.receiveShadow = true; root.add(spur);

  // ------------------------------------------------------------------ walls (dado + corrugated upper + clerestory windows)
  const dadoH = 1.4, upperH = H - dadoH;
  const wallT = 0.2;
  // North (-Z) & South (+Z)
  for (const sz of [-1, 1]) {
    const z = sz * (D / 2 + wallT / 2);
    addBox(W + wallT * 2, dadoH, wallT, mats.dadoWall, 0, dadoH / 2, z, false);
    addBox(W + wallT * 2, upperH, wallT, mats.upperWall, 0, dadoH + upperH / 2, z, false);
  }
  // West (-X) & East (+X)
  for (const sx of [-1, 1]) {
    const x = sx * (W / 2 + wallT / 2);
    addBox(wallT, dadoH, D, mats.dadoWall, x, dadoH / 2, 0, false);
    addBox(wallT, upperH, D, mats.upperWall, x, dadoH + upperH / 2, 0, false);
  }
  // Wall inner colliders
  const pad = 0.15;
  colliders.push(
    { minX: -W / 2 - 1, maxX: W / 2 + 1, minZ: -D / 2 - 1, maxZ: -D / 2 + pad, label: "north wall" },
    { minX: -W / 2 - 1, maxX: W / 2 + 1, minZ: D / 2 - pad, maxZ: D / 2 + 1, label: "south wall" },
    { minX: -W / 2 - 1, maxX: -W / 2 + pad, minZ: -D / 2 - 1, maxZ: D / 2 + 1, label: "west wall" },
    { minX: W / 2 - pad, maxX: W / 2 + 1, minZ: -D / 2 - 1, maxZ: D / 2 + 1, label: "east wall" },
  );

  // Clerestory windows high on North, West, East walls
  for (const x of [-9, -3, 3, 9]) addBox(4.4, 1.2, 0.06, mats.windowGlass, x, 5.6, -D / 2 + 0.04, false);
  for (const z of [-4.5, 0, 4.5]) {
    addBox(0.06, 1.2, 3.4, mats.windowGlass, -W / 2 + 0.04, 5.6, z, false);
    addBox(0.06, 1.2, 3.4, mats.windowGlass, W / 2 - 0.04, 5.6, z, false);
  }

  // Industrial roller shutter door & personnel door on South wall
  addBox(3.8, 3.6, 0.14, mats.shutter, -6.5, 1.8, D / 2 - 0.04, false);
  addBox(4.0, 0.14, 0.2, mats.safetyYellow, -6.5, 3.67, D / 2 - 0.05, false);
  for (const sx of [-1, 1]) addBox(0.14, 3.6, 0.2, mats.hazardCol, -6.5 + sx * 1.97, 1.8, D / 2 - 0.05, false);

  // Personnel door at entrance (x = 0, z = +D/2)
  addBox(1.1, 2.2, 0.1, mats.steelDark, 0, 1.1, D / 2 - 0.04, false);
  addBox(0.45, 0.65, 0.12, mats.windowGlass, 0, 1.55, D / 2 - 0.04, false);
  const exitSign = new THREE.Mesh(new THREE.PlaneGeometry(0.55, 0.24), new THREE.MeshBasicMaterial({ map: makeSignTexture("EXIT", "", "safe") }));
  exitSign.rotation.y = Math.PI; exitSign.position.set(0, 2.48, D / 2 - 0.03); root.add(exitSign);

  // ------------------------------------------------------------------ steel structure (HEA columns, roof trusses, deck, skylights)
  for (const x of [-11.8, -6, 0, 6, 11.8]) {
    for (const sz of [-1, 1]) {
      const z = sz * (D / 2 - 0.18);
      addBox(0.28, H, 0.28, mats.steelBlue, x, H / 2, z, false);
      addBox(0.32, 0.9, 0.32, mats.hazardCol, x, 0.45, z, false);
      addCollider(x, z, 0.36, 0.36, "column");
    }
    // Roof truss spanning North-South
    addBox(0.16, 0.18, D, mats.steelTruss, x, H - 0.2, 0, false);
    addBox(0.14, 0.14, D, mats.steelTruss, x, H - 1.1, 0, false);
    for (let z = -6.5; z <= 6.5; z += 2.6) {
      addBox(0.1, 0.9, 0.1, mats.steelTruss, x, H - 0.65, z, false);
    }
  }
  // Purlins + roof deck + skylight strips
  for (const z of [-6, -2, 2, 6]) addBox(W, 0.12, 0.12, mats.steelTruss, 0, H - 0.08, z, false);
  const roof = new THREE.Mesh(new THREE.PlaneGeometry(W, D), mats.roofDeck);
  roof.rotation.x = Math.PI / 2; roof.position.set(0, H, 0); root.add(roof);
  for (const z of [-3.5, 3.5]) {
    const sky = new THREE.Mesh(new THREE.PlaneGeometry(18, 1.1), mats.skylight);
    sky.rotation.x = Math.PI / 2; sky.position.set(0, H - 0.02, z); root.add(sky);
  }

  // ------------------------------------------------------------------ LED high-bay luminaires & lighting
  const bayCoords = [
    [-7.5, -2.5], [-2.5, -2.5], [2.5, -2.5], [7.5, -2.5],
    [-7.5, 2.8], [-2.5, 2.8], [2.5, 2.8], [7.5, 2.8],
  ];
  for (const [bx, bz] of bayCoords) {
    addBox(0.55, 0.12, 0.55, mats.steelDark, bx, 6.45, bz, false);
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.04, 16), mats.ledHighBay);
    disc.position.set(bx, 6.38, bz); root.add(disc);
  }

  // Main lighting rig
  scene.add(new THREE.HemisphereLight(0xdfe9f5, 0x3b3f45, 0.7));

  const sun = new THREE.DirectionalLight(0xfff8ee, 1.65);
  sun.position.set(7, 11, 5);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.near = 1; sun.shadow.camera.far = 30;
  sun.shadow.camera.left = -10; sun.shadow.camera.right = 10;
  sun.shadow.camera.top = 8; sun.shadow.camera.bottom = -8;
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.02;
  scene.add(sun);

  // Soft overhead work lights above each cell
  const bayLights = [];
  for (const cp of cellPositions) {
    const pl = new THREE.PointLight(0xf4f8ff, 14, 11, 1.8);
    pl.position.set(cp.x, 4.6, cp.z + 0.4);
    scene.add(pl);
    bayLights.push(pl);
  }

  // ------------------------------------------------------------------ overhead services (cable ladder + blue compressed-air main)
  const trayY = 4.3, trayZ = -3.1;
  addBox(22, 0.08, 0.06, mats.galvMetal, 0, trayY, trayZ - 0.18, false);
  addBox(22, 0.08, 0.06, mats.galvMetal, 0, trayY, trayZ + 0.18, false);
  for (let x = -10.5; x <= 10.5; x += 0.75) addBox(0.04, 0.03, 0.36, mats.galvMetal, x, trayY - 0.02, trayZ, false);
  // Blue aluminium compressed air header
  addCyl(0.038, 22, mats.airPipeBlue, 0, 4.05, -3.45, "x");
  // Drops down to each cell
  for (const cp of cellPositions) {
    // Power conduit drop
    addCyl(0.028, trayY - 1.5, mats.galvMetal, cp.x + 1.15, (trayY + 1.5) / 2, cp.z - 1.15);
    addBox(0.05, 0.05, Math.abs(trayZ - (cp.z - 1.15)), mats.galvMetal, cp.x + 1.15, trayY, (trayZ + cp.z - 1.15) / 2, false);
    // Air drop
    addCyl(0.02, 4.05 - 1.35, mats.airPipeBlue, cp.x - 1.15, (4.05 + 1.35) / 2, cp.z - 1.15);
    addCyl(0.02, Math.abs(-3.45 - (cp.z - 1.15)), mats.airPipeBlue, cp.x - 1.15, 4.05, (-3.45 + cp.z - 1.15) / 2, "z");
    // Isolation ball valve (red handle)
    addBox(0.08, 0.08, 0.08, mats.steelDark, cp.x - 1.15, 1.55, cp.z - 1.15, false);
    addBox(0.14, 0.03, 0.03, mats.fireRed, cp.x - 1.08, 1.58, cp.z - 1.15, false);
  }

  // ------------------------------------------------------------------ pallet racking (NW wall)
  function buildRack(cx, cz, bays = 2) {
    const bw = 2.4, depth = 1.05, rh = 3.4;
    const totalW = bw * bays;
    for (let i = 0; i <= bays; i++) {
      const x = cx - totalW / 2 + i * bw;
      for (const sz of [-1, 1]) addBox(0.09, rh, 0.09, mats.steelBlue, x, rh / 2, cz + sz * (depth / 2 - 0.05));
      for (const y of [0.8, 1.8, 2.8]) addBox(0.04, 0.04, depth, mats.steelBlue, x, y, cz, false);
    }
    for (const ly of [0.16, 1.25, 2.35]) {
      for (const sz of [-1, 1]) addBox(totalW, 0.1, 0.06, mats.rackOrange, cx, ly, cz + sz * (depth / 2 - 0.05), false);
      // Pallets + KLT boxes
      for (let b = 0; b < bays; b++) {
        for (const ox of [-0.58, 0.58]) {
          const px = cx - totalW / 2 + b * bw + bw / 2 + ox;
          addBox(1.0, 0.13, 0.85, mats.palletWood, px, ly + 0.115, cz);
          for (const bx of [-0.26, 0.26]) for (const bz of [-0.2, 0.2]) {
            const kltMat = ((b + (bx > 0 ? 1 : 0) + (ly > 1 ? 1 : 0)) % 2 === 0) ? mats.kltBlue : mats.kltGrey;
            addBox(0.42, 0.28, 0.32, kltMat, px + bx, ly + 0.32, cz + bz);
          }
        }
      }
    }
    addCollider(cx, cz, totalW + 0.12, depth + 0.12, "pallet rack");
  }
  buildRack(-7.2, -6.9, 2);
  buildRack(8.4, -6.9, 1);

  // ------------------------------------------------------------------ maintenance workbench (NE wall)
  {
    const bx = 3.4, bz = -7.0;
    addBox(2.2, 0.06, 0.85, mats.woodBench, bx, 0.9, bz);
    for (const sx of [-1.0, 1.0]) for (const sz of [-0.36, 0.36]) addBox(0.06, 0.87, 0.06, mats.steelDark, bx + sx, 0.435, bz + sz);
    addBox(2.05, 0.04, 0.72, mats.steelDark, bx, 0.22, bz, false);
    // Drawer chest under right side
    addBox(0.65, 0.62, 0.72, mats.steelBlue, bx + 0.62, 0.55, bz);
    // Bench vise on left corner
    addBox(0.16, 0.14, 0.24, mats.steelDark, bx - 0.82, 1.0, bz + 0.28);
    // Tool pegboard on wall behind bench
    addBox(2.0, 0.85, 0.04, mats.steelDark, bx, 1.62, -D / 2 + 0.05, false);
    addCollider(bx, bz, 2.3, 0.95, "workbench");
  }

  // ------------------------------------------------------------------ parts carts beside each cell
  for (const cp of cellPositions) {
    const cx = cp.x + (cp.x < 0 ? -2.35 : 2.35), cz = cp.z + 0.4;
    addBox(0.75, 0.04, 0.55, mats.steelDark, cx, 0.82, cz);
    addBox(0.75, 0.04, 0.55, mats.steelDark, cx, 0.25, cz);
    for (const sx of [-0.34, 0.34]) for (const sz of [-0.24, 0.24]) addBox(0.04, 0.8, 0.04, mats.steelDark, cx + sx, 0.42, cz + sz);
    addBox(0.4, 0.24, 0.32, mats.kltBlue, cx - 0.14, 0.96, cz);
    addBox(0.28, 0.18, 0.28, mats.kltGrey, cx + 0.2, 0.93, cz);
    addCollider(cx, cz, 0.85, 0.65, "parts cart");
  }

  // ------------------------------------------------------------------ safety equipment & ISO 7010 signs (South & West walls)
  // Fire extinguisher near entrance
  addBox(0.45, 0.75, 0.03, mats.fireRed, 2.4, 1.25, D / 2 - 0.04, false);
  addCyl(0.09, 0.52, mats.fireRed, 2.4, 0.95, D / 2 - 0.16);
  addBox(0.12, 0.1, 0.06, mats.steelDark, 2.4, 1.26, D / 2 - 0.16, false);

  // First aid box
  addBox(0.42, 0.42, 0.16, mats.firstAidGreen, 3.3, 1.45, D / 2 - 0.09, false);
  addBox(0.22, 0.06, 0.02, mats.ledHighBay, 3.3, 1.45, D / 2 - 0.175, false);
  addBox(0.06, 0.22, 0.02, mats.ledHighBay, 3.3, 1.45, D / 2 - 0.175, false);

  // ISO 7010 wall signs
  const addSign = (title, sub, style, w, h, x, y, z, ry) => {
    const m = new THREE.MeshStandardMaterial({ map: makeSignTexture(title, sub, style), roughness: 0.4, metalness: 0.05 });
    const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.025), m);
    o.position.set(x, y, z); o.rotation.y = ry; root.add(o);
  };
  addSign("SAFETY GLASSES & SHOES", "MANDATORY IN PRODUCTION HALL", "mandatory", 1.3, 0.65, -2.2, 1.85, D / 2 - 0.04, Math.PI);
  addSign("ROBOT CELLS - AUTO MODE", "KEEP OUT OF GUARDED ZONES", "warning", 1.6, 0.75, 0, 2.55, -D / 2 + 0.35, 0);
  addSign("SHOP FLOOR - BAY 01", "PRESS-FIT & M1 SORTING LINE", "info", 2.6, 0.8, 0, 4.1, -D / 2 + 0.35, 0);
  addSign("COMPRESSED AIR 6 BAR", "LOCK OUT BEFORE MAINTENANCE", "warning", 1.2, 0.55, -W / 2 + 0.04, 2.1, -1.2, Math.PI / 2);

  return { root, colliders, sun, bayLights };
}
