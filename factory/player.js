// First-person human controller: pointer lock, mouse look, WASD/arrows walk, Shift brisk walk, C crouch,
// circle-vs-AABB sliding collision, subtle head bob, and smooth auto-walk to cell presets (1 / 2 / 0).
import * as THREE from "three";

const EYE_STAND = 1.65;
const EYE_CROUCH = 1.10;
const RADIUS = 0.32;
const WALK_SPEED = 1.45;
const BRISK_SPEED = 2.45;

export function createPlayer(camera, domElement, { getColliders, onStep, onLockChange } = {}) {
  const pos = new THREE.Vector3(0, EYE_STAND, 6.2);
  let yaw = 0;       // 0 = looking North (-Z)
  let pitch = -0.05;
  let eyeH = EYE_STAND;
  let bobPhase = 0;
  let lastBobSign = 0;
  let locked = false;
  let paused = false;
  const keys = new Set();
  let autoWalk = null; // { waypoints: [{x,z}], targetYaw, targetPitch }

  camera.rotation.order = "YXZ";
  camera.fov = 70;
  camera.near = 0.05;
  camera.far = 80;
  camera.updateProjectionMatrix();

  function syncCamera(bobOffset = 0) {
    camera.position.set(pos.x, eyeH + bobOffset, pos.z);
    camera.rotation.y = yaw;
    camera.rotation.x = pitch;
    camera.rotation.z = 0;
  }

  function resolveCollisions(x, z) {
    const boxes = getColliders ? getColliders() : [];
    let rx = x, rz = z;
    // Two passes handle corners cleanly
    for (let pass = 0; pass < 2; pass++) {
      for (const b of boxes) {
        if (b.disabled) continue;
        const cx = Math.max(b.minX, Math.min(rx, b.maxX));
        const cz = Math.max(b.minZ, Math.min(rz, b.maxZ));
        const dx = rx - cx, dz = rz - cz;
        const d2 = dx * dx + dz * dz;
        if (d2 < RADIUS * RADIUS) {
          if (d2 > 1e-8) {
            const d = Math.sqrt(d2);
            const push = RADIUS - d;
            rx += (dx / d) * push;
            rz += (dz / d) * push;
          } else {
            // Centre is inside box: push out along nearest edge
            const dl = Math.abs(rx - b.minX), dr = Math.abs(b.maxX - rx);
            const dt = Math.abs(rz - b.minZ), db = Math.abs(b.maxZ - rz);
            const m = Math.min(dl, dr, dt, db);
            if (m === dl) rx = b.minX - RADIUS;
            else if (m === dr) rx = b.maxX + RADIUS;
            else if (m === dt) rz = b.minZ - RADIUS;
            else rz = b.maxZ + RADIUS;
          }
        }
      }
    }
    return [rx, rz];
  }

  function onMouseMove(e) {
    if (!locked || paused) return;
    autoWalk = null;
    yaw -= e.movementX * 0.0022;
    pitch = Math.max(-1.35, Math.min(1.35, pitch - e.movementY * 0.0022));
  }
  function onKeyDown(e) {
    if (paused) return;
    keys.add(e.code);
    if (["KeyW", "KeyA", "KeyS", "KeyD", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.code)) {
      autoWalk = null;
    }
  }
  function onKeyUp(e) { keys.delete(e.code); }
  function onPointerLockChange() {
    locked = document.pointerLockElement === domElement;
    if (!locked) keys.clear();
    if (onLockChange) onLockChange(locked);
  }

  document.addEventListener("mousemove", onMouseMove);
  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("keyup", onKeyUp);
  document.addEventListener("pointerlockchange", onPointerLockChange);

  function lock() {
    if (paused) return;
    try { domElement.requestPointerLock?.(); } catch { /* ignore */ }
  }
  function unlock() {
    if (document.pointerLockElement) document.exitPointerLock?.();
  }

  function walkTo(waypoints, targetYaw, targetPitch = -0.08) {
    autoWalk = { waypoints: waypoints.map((w) => ({ ...w })), targetYaw, targetPitch };
  }

  function setPose(x, z, newYaw, newPitch = -0.05) {
    autoWalk = null;
    const [rx, rz] = resolveCollisions(x, z);
    pos.x = rx; pos.z = rz;
    if (newYaw !== undefined) yaw = newYaw;
    if (newPitch !== undefined) pitch = newPitch;
    syncCamera(0);
  }

  function update(dt) {
    if (paused) return;
    const targetH = keys.has("KeyC") ? EYE_CROUCH : EYE_STAND;
    eyeH += (targetH - eyeH) * Math.min(1, dt * 10);

    let vx = 0, vz = 0;
    let moving = false;

    if (autoWalk) {
      const wp = autoWalk.waypoints[0];
      const dx = wp.x - pos.x, dz = wp.z - pos.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 0.08) {
        autoWalk.waypoints.shift();
        if (!autoWalk.waypoints.length) {
          yaw = autoWalk.targetYaw;
          pitch = autoWalk.targetPitch;
          autoWalk = null;
        }
      } else {
        const spd = Math.min(BRISK_SPEED, Math.max(0.8, dist * 2.5));
        vx = (dx / dist) * spd;
        vz = (dz / dist) * spd;
        moving = true;
        // Turn smoothly toward movement or final target
        const desiredYaw = autoWalk.waypoints.length === 1 && dist < 1.2 ? autoWalk.targetYaw : Math.atan2(-dx, -dz);
        let diff = desiredYaw - yaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        yaw += diff * Math.min(1, dt * 5);
        pitch += (autoWalk.targetPitch - pitch) * Math.min(1, dt * 5);
      }
    } else if (locked || keys.size > 0) {
      const fwd = (keys.has("KeyW") || keys.has("ArrowUp") ? 1 : 0) - (keys.has("KeyS") || keys.has("ArrowDown") ? 1 : 0);
      const str = (keys.has("KeyD") || keys.has("ArrowRight") ? 1 : 0) - (keys.has("KeyA") || keys.has("ArrowLeft") ? 1 : 0);
      if (fwd || str) {
        const len = Math.hypot(fwd, str);
        const f = fwd / len, s = str / len;
        const spd = (keys.has("ShiftLeft") || keys.has("ShiftRight")) ? BRISK_SPEED : WALK_SPEED;
        const sin = Math.sin(yaw), cos = Math.cos(yaw);
        vx = (-sin * f + cos * s) * spd;
        vz = (-cos * f - sin * s) * spd;
        moving = true;
      }
    }

    if (moving) {
      const [nx, nz] = resolveCollisions(pos.x + vx * dt, pos.z + vz * dt);
      const moved = Math.hypot(nx - pos.x, nz - pos.z);
      pos.x = nx; pos.z = nz;
      if (moved > 1e-4) {
        bobPhase += moved * 3.4;
        const s = Math.sin(bobPhase);
        if (lastBobSign >= 0 && s < 0 && onStep) onStep();
        lastBobSign = s;
      }
    }
    const bob = moving ? Math.sin(bobPhase) * 0.022 : 0;
    syncCamera(bob);
  }

  syncCamera(0);
  return {
    pos,
    get yaw() { return yaw; },
    get pitch() { return pitch; },
    get locked() { return locked; },
    set paused(v) { paused = v; if (v) keys.clear(); },
    get paused() { return paused; },
    lock, unlock, walkTo, setPose, update, keys,
    stepMove(dx, dz) {
      const [nx, nz] = resolveCollisions(pos.x + dx, pos.z + dz);
      pos.x = nx; pos.z = nz; syncCamera(0);
    },
  };
}
