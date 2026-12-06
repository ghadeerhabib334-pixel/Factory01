// Crosshair raycast interaction against HMI controls, gates, and screens; opens each cell's original full
// demo inside an overlay iframe while pausing the 3D hall loop.
import * as THREE from "three";

const MAX_DIST = 2.8;

export function createInteractor({ camera, interactables, player, onOverlayChange }) {
  const ray = new THREE.Raycaster();
  ray.far = MAX_DIST;
  const center = new THREE.Vector2(0, 0);

  const promptEl = document.getElementById("prompt");
  const promptTitle = document.getElementById("promptTitle");
  const promptHint = document.getElementById("promptHint");
  const overlayEl = document.getElementById("overlay");
  const overlayTitle = document.getElementById("overlayTitle");
  const overlayFrame = document.getElementById("overlayFrame");
  const overlayClose = document.getElementById("overlayClose");

  let current = null;
  let overlayOpen = false;

  function openOverlay(cell) {
    overlayOpen = true;
    player.unlock();
    player.paused = true;
    overlayTitle.textContent = `${cell.name} — Full Control Panel`;
    if (overlayFrame.dataset.url !== cell.url) {
      overlayFrame.src = cell.url;
      overlayFrame.dataset.url = cell.url;
    }
    overlayEl.classList.remove("hidden");
    promptEl.classList.add("hidden");
    onOverlayChange?.(true);
  }

  function closeOverlay() {
    if (!overlayOpen) return;
    overlayOpen = false;
    overlayEl.classList.add("hidden");
    player.paused = false;
    onOverlayChange?.(false);
  }

  overlayClose.addEventListener("click", closeOverlay);

  window.addEventListener("keydown", (e) => {
    if (overlayOpen) {
      if (e.code === "Escape") { e.preventDefault(); closeOverlay(); }
      return;
    }
    if (e.code === "KeyE" && current) {
      e.preventDefault();
      current.onUse?.({ openOverlay });
    } else if (e.code === "KeyQ" && current?.onAlt) {
      e.preventDefault();
      current.onAlt();
    }
  });

  function update() {
    if (overlayOpen) return;
    ray.setFromCamera(center, camera);
    const hits = ray.intersectObjects(interactables, false);
    const hit = hits.find((h) => h.object.userData?.interact);
    current = hit ? hit.object.userData.interact : null;

    if (current) {
      promptTitle.textContent = typeof current.label === "function" ? current.label() : current.label;
      promptHint.textContent = current.hint || "Press E";
      promptEl.classList.remove("hidden");
    } else {
      promptEl.classList.add("hidden");
    }
  }

  return {
    update,
    openOverlay,
    closeOverlay,
    get current() { return current; },
    get overlayOpen() { return overlayOpen; },
  };
}
