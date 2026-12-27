# Production Hall: Bay 01

**A walkable, first-person 3D factory hall in the browser.** Two automated manufacturing cells run inside it. You can operate each one from its HMI pedestal, trip the safety interlocks, and open its full engineering control panel.

### [▶ Launch the live demo](https://ghadeerhabib334-pixel.github.io/Factory01/)

> The first visit downloads about 20 MB of 3D models, so it can take a few seconds. A desktop browser with a mouse and keyboard works best.

![Production hall entrance with both cells](docs/images/entrance.jpg)

| Cell 01: press-fit and leak test | Cell 02: inspect and sort |
| --- | --- |
| ![Cell 01](docs/images/press-cell.jpg) | ![Cell 02](docs/images/m1-cell.jpg) |
| **Operator HMI** | **Full control panel** |
| ![HMI pedestal](docs/images/hmi.jpg) | ![Engineering control panel](docs/images/control-panel.jpg) |

## Purpose

Cell simulations are usually viewed from an orbiting camera. This project puts two of them in a realistic hall at human scale, so you can see how an operator would approach, run, stop and restart them.

## Who made what

| Part | Author |
| --- | --- |
| Production hall, first-person player, HMI pedestals, safety interlocks, audio, minimap and cell integration (`factory/`) | This repository |
| Both machine cells and their simulators (`press-leak-cell/`, `m1-epson-t3/`) | [Sergiu-Dan Stan](https://github.com/sergiudanstan), MIT License |
| Machine models, robot CAD, textures, Three.js | See [credits](factory/CREDITS.md) |

## Features

- **First-person movement** with walking, crouching, collision, and auto-walk to each cell
- **Working HMI pedestals** with Start, Stop, Reset and E-Stop
- **Interlocked guard gates** that stop the cell when opened
- **Simulated fault runs**, such as leaking parts or low air supply
- **Post-processed rendering**: ambient occlusion, bloom, anti-aliasing and PBR materials, with a quality toggle

## How it works

```mermaid
flowchart LR
    P[Player and collision] --> I[Interaction]
    I --> H[HMI pedestal and guard gate]
    H --> S[Safety state machine]
    S -->|run or freeze| C1[Cell 01 simulator]
    S -->|run or freeze| C2[Cell 02 simulator]
    C1 --> R[Three.js scene and post-processing]
    C2 --> R
```

### Safety logic

A stopped cell never restarts by itself. The operator has to clear the cause, press **Reset**, then press **Start**.

```mermaid
stateDiagram-v2
    [*] --> AUTO
    AUTO --> PSTOP: gate opened
    AUTO --> ESTOP: E-Stop pressed
    PSTOP --> RESET_REQ: gate closed
    ESTOP --> RESET_REQ: E-Stop released
    RESET_REQ --> IDLE: Reset
    IDLE --> AUTO: Start
```

## Controls

| Input | Action |
| --- | --- |
| `W` `A` `S` `D` / arrows | Walk (`Shift` faster, `C` crouch) |
| Mouse | Look around (click to lock, `Esc` to release) |
| `E` | Use an HMI button, a gate or the full control panel |
| `Q` | Cycle fault runs while aiming at an HMI |
| `1` / `2` / `0` | Auto-walk to Cell 01, Cell 02 or the entrance |
| `F1` / `M` / `H` | Graphics quality / mute / help |

## Results

Checked on 27 December 2026:

| Check | Result |
| --- | --- |
| Hall browser test: loading, interlocks, collisions, pose match with the original cells | All passed, no runtime errors |
| Cell 01 simulator checks | 40 / 40 |
| Cell 02 simulator checks | 29 / 29 |

## Run locally

The app loads modules and models, so it needs a local server.

```bash
python -m http.server 8800 --bind 127.0.0.1
```

Then open `http://127.0.0.1:8800/`. On Windows you can double-click `start-factory.bat` instead (it also needs Python).

**Run the checks** (Node.js, plus Chrome or Edge on Windows for the hall test):

```bash
node press-leak-cell/tests/run.mjs
node m1-epson-t3/tests/run.mjs
cd factory/tools && npm ci && node check.mjs
```

## Project structure

```text
index.html          Hall entry point
factory/            Hall, player, interaction, audio, materials and cell integration
press-leak-cell/    Cell 01 and its standalone control panel
m1-epson-t3/        Cell 02 and its standalone control panel
docs/images/        README screenshots
```

## Built with

JavaScript (ES modules), Three.js r181, WebGL, Playwright

## Limits

This is a visual and teaching simulation, not a validated machine or safety design.
