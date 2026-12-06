# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project uses
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.1.0] - 2026-12-06

First release: a bushing press-fit and pressure-decay leak-test cell with an Epson T3-401S (dual tool), the FabKit M1 pneumatic gantry, a 3-position shuttle, a C-frame press, a bushing escapement, an upward camera and a light curtain on a 1.6 × 0.8 m table. Published at https://sergiudanstan.github.io/press-leak-cell/.

### Added
- Simulator of three PLC sequences, the robot program, 13 valves and their actuators, the analog leak test and the parts; five runs (normal, leaking housings, low air, empty bushing magazine, light curtain).
- 3D replay with air and electrical views, ISO 1219 diagram and P&ID generated from the valve list, PLC / robot I/O, SPEL+ listing, leak-test chart, quiz and run log.
- Tools that fetch the FabKit parts, build the station model and plan the robot paths; 40 checks, a perturbed run that must fail and a headless page test; CI, CodeQL, OpenSSF Scorecard, a tag-triggered release with build provenance and Dependabot.

[Unreleased]: https://github.com/sergiudanstan/press-leak-cell/compare/v0.1.0...HEAD
[0.1.0]: https://github.com/sergiudanstan/press-leak-cell/releases/tag/v0.1.0
