# Production Hall — Bay 01 (Factory01)

An interactive first-person 3D production hall built with Three.js where you can walk between two automated manufacturing cells, operate them from their HMI pedestals, test interlocked safety guard gates, and open each cell's full engineering control panel.

## Live Demo

**[Launch Production Hall](https://ghadeerhabib334-pixel.github.io/Factory01/)**

> Note: The initial load downloads ~20 MB of 3D `.glb` cell models, so it may take a few seconds on first visit.

## Cells Included

- **Cell 01 — Press-Fit + Leak-Test Cell** (`press-leak-cell/`): Automated press-fit and leak-testing station with interlocked guard gates, HMI controls, and simulated fault runs.
- **Cell 02 — M1 × Epson T3 Station** (`m1-epson-t3/`): FabKit M1 inspect-and-sort cell featuring an Epson T3-401S SCARA robot.

## Controls

| Input | Action |
| --- | --- |
| `W` `A` `S` `D` / Arrow Keys | Walk (`Shift` to walk faster, `C` to crouch) |
| `Mouse` | Look around (click viewport to lock cursor, `Esc` to release) |
| `E` | Operate HMI buttons (Start / Stop / Reset / E-Stop), open/close guard gates, or open the full cell control panel |
| `Q` | Cycle simulated fault runs while aiming at an HMI screen |
| `1` / `2` / `0` | Auto-walk to Cell 01 (Press), Cell 02 (M1), or Entrance |
| `F1` | Toggle graphics quality |
| `M` | Mute / unmute audio |
| `H` | Toggle help overlay |

### Safety Restart Procedure

Opening an interlocked guard gate or pressing E-Stop halts the cell. To resume operation:
1. Close the guard gate / release the E-Stop.
2. Press **Reset** (blue button).
3. Press **Start** (green button).

## Run Locally

Because the app uses ES modules and loads `.glb` / `.hdr` assets, serve it over HTTP rather than opening `index.html` directly from disk.

**Windows:**
Double-click `start-factory.bat` (starts a local server at `http://127.0.0.1:8800/` and opens it in your browser).

**Any OS (Python 3):**
```bash
python -m http.server 8800 --bind 127.0.0.1
```
Then open `http://127.0.0.1:8800/` in your browser.

## Project Structure

```text
.
├── index.html           # Main Production Hall entry point
├── start-factory.bat    # Windows one-click local server launcher
├── factory/             # 3D hall, player controller, audio, materials, cell integrations, PBR assets
├── press-leak-cell/     # Cell 01: Press-fit + leak-test station & standalone control panel
└── m1-epson-t3/         # Cell 02: M1 × Epson T3 station & standalone control panel
```

## Credits & Third-Party Notices

See [factory/CREDITS.md](factory/CREDITS.md) for full licensing and attribution details (Three.js, Poly Haven CC0 textures/HDRI, FabKit M1, Epson T3-401S, and cell simulation code).
