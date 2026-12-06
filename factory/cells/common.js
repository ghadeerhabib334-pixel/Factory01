// Shared helpers for the cell adapters: materials, primitive builders, GLB loading, placing a cell on the hall floor.
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";

export const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
export const mat = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.45, metalness: 0.1, ...o });
export function makeMaterials() {
  return {
    plate: mat(0x6f747a, { metalness: 0.5, roughness: 0.5 }), alu: mat(0xc9ced4, { metalness: 0.6, roughness: 0.35 }), aluDark: mat(0x3a4048, { metalness: 0.5, roughness: 0.4 }),
    t3White: mat(0xe9e8e3, { roughness: 0.5 }), t3Grey: mat(0x9aa0a6), t3Dark: mat(0x1d2125, { roughness: 0.6 }), t3Blue: mat(0x2350d8),
    chrome: mat(0xf2f4f6, { metalness: 1, roughness: 0.15 }), led: mat(0x7a3a05, { emissive: 0xff9020, emissiveIntensity: 0 }),
    brass: mat(0xc9a13b, { metalness: 0.9, roughness: 0.3 }), acrylic: mat(0xdfe9f0, { transparent: true, opacity: 0.25, roughness: 0.05, depthWrite: false }),
    rubber: mat(0x1b1b1b, { roughness: 0.9 }), pom: mat(0xece8e0, { roughness: 0.6 }), pu: mat(0x2f6fd6, { roughness: 0.55 }), puOrange: mat(0xd9771f, { roughness: 0.6 }),
    cable: mat(0x2b2f36, { roughness: 0.7 }), power: mat(0x5b616b, { roughness: 0.7 }), sensor: mat(0x30343a, { metalness: 0.4 }),
  };
}
export function box(w, d, h, m, x, y, z, parent) { const o = new THREE.Mesh(new THREE.BoxGeometry(w, d, h), m); o.position.set(x, y, z); parent.add(o); return o; }
export function cyl(r, z0, z1, m, x, y, parent, seg = 32) { const o = new THREE.Mesh(new THREE.CylinderGeometry(r, r, z1 - z0, seg), m); o.rotation.x = Math.PI / 2; o.position.set(x, y, (z0 + z1) / 2); parent.add(o); return o; }
export function ring(ro, ri, h, m) {
  const sh = new THREE.Shape(); sh.absarc(0, 0, ro, 0, Math.PI * 2); const hole = new THREE.Path(); hole.absarc(0, 0, ri, 0, Math.PI * 2, true); sh.holes.push(hole);
  return new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth: h, bevelEnabled: false, curveSegments: 32 }), m);
}
export function tubeGeo(pts, r, radial = 6) { const c = new THREE.CatmullRomCurve3(pts, false, "centripetal"); return new THREE.TubeGeometry(c, Math.max(24, pts.length * 10), r, radial, false); }

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
export const loadGLB = (url, onProgress) => loader.loadAsync(url, (e) => { if (e.total && onProgress) onProgress(e.loaded / e.total); });

// Names the top-level nodes of the FabKit "ZupToYup" root like the original apps do.
export function nameNodes(gltf) {
  const world = gltf.scene.getObjectByName("ZupToYup"), named = new Map(), jn = gltf.parser.json.nodes;
  for (const o of [...world.children]) {
    const a = gltf.parser.associations.get(o), name = a && a.nodes !== undefined ? jn[a.nodes].name : o.name;
    o.userData.name = name; named.set(name, o);
  }
  return { world, named };
}

// Wraps the loaded station in a Y-up root whose origin is the footprint centre on the floor (y = 0).
// The floor is the lowest point of the nodes whose name matches `floorRe` (legs / table), or of the whole station.
export function placeOnFloor(gltfScene, world, floorRe) {
  const root = new THREE.Group(); root.add(gltfScene);
  gltfScene.updateMatrixWorld(true);
  const bb = new THREE.Box3();
  world.traverse((o) => {
    if (!o.isMesh) return; o.castShadow = true; o.receiveShadow = true;
    const n = (o.parent?.userData?.name || o.userData?.name || "");
    if (!/^line_/.test(n)) bb.expandByObject(o);
  });
  const fb = new THREE.Box3();
  for (const o of world.children) if (floorRe && floorRe.test(o.userData.name || "")) fb.expandByObject(o);
  const floorZ = fb.isEmpty() ? bb.min.y : fb.min.y;
  const c = bb.getCenter(V());
  gltfScene.position.set(-c.x, -floorZ, -c.z);       // machine z -> three y; the ZupToYup node maps (x, y, z) -> (x, z, -y)
  root.updateMatrixWorld(true);
  const size = bb.getSize(V()); size.y = bb.max.y - floorZ;
  return { root, size, floorZ, work: -floorZ };   // work = height of the machine plate top (z = 0) above the floor
}
