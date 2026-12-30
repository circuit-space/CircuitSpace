<div align="center">

<img src="public/favicon.svg" width="80" alt="CircuitSpace logo" />

# CircuitSpace

### Design and test your rocket’s electronics in 3D

73 parts, 43 automatic checks, 43 motors and 8 wired templates, made for student rocketry teams

[![Start designing](https://img.shields.io/badge/Start_designing-free-175c4c?style=for-the-badge)](https://circuitspace.vercel.app)
[![Browse the templates](https://img.shields.io/badge/Browse_the_templates-all_8-f2541b?style=for-the-badge)](https://circuitspace.vercel.app/#templates)

<a href="https://circuitspace.vercel.app">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/home-dark.webp" />
    <img src="docs/images/home-light.webp" width="100%" alt="The CircuitSpace home page with a rocket opened up to show the electronics, the parachute and the eggs inside" />
  </picture>
</a>

</div>

## What you get

<table>
  <tr><td nowrap><b>73 parts</b></td><td>Altimeters, batteries, flight computers, sensors, radios and connectors, all drawn in 3D at their real size</td></tr>
  <tr><td nowrap><b>43 automatic checks</b></td><td>Wiring, voltage, current, battery life, fit, stability and the ARC 2027 rules, with an explanation for every problem</td></tr>
  <tr><td nowrap><b>Automatic wiring</b></td><td>Power, ground and data wires are connected as you add parts, and you can move or redraw any of them</td></tr>
  <tr><td nowrap><b>Live schematic</b></td><td>A standard circuit diagram that is drawn while you build and can be edited too</td></tr>
  <tr><td nowrap><b>Flight simulator</b></td><td>43 motors, your own wind, temperature and field elevation, and three cameras to watch from</td></tr>
  <tr><td nowrap><b>8 templates</b></td><td>Complete circuits you can start from, including a flight recorder, a GPS tracker and an airbrake</td></tr>
  <tr><td nowrap><b>Teams</b></td><td>Shared designs, invitations by link, roles, notes on parts and live editing with other people</td></tr>
  <tr><td nowrap><b>Build sheets</b></td><td>A PDF with the schematic, wire cutting list, parts list and launch checklist to take to the workshop</td></tr>
</table>

## Build the circuit and turn it on

Place parts on the sled, let CircuitSpace connect them, and turn on the power to see what runs, how much current each part uses and how long the battery will last.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/build-dark.webp" />
  <img src="docs/images/build-light.webp" width="100%" alt="A wired flight recorder on a wooden sled with the power on, next to its battery life and the current used by each part" />
</picture>

## Fit it inside the rocket

Change the tubes, fins and vent holes, and see right away how the mass, the center of gravity, the center of pressure and the stability margin respond.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/rocket-dark.webp" />
  <img src="docs/images/rocket-light.webp" width="100%" alt="A see-through rocket with two eggs, the electronics sled and a parachute inside, next to its mass and stability" />
</picture>

## Fly it before launch day

Simulate the launch in your own weather, and let CircuitSpace find the ballast, ejection delay and parachute size that bring the rocket closest to your target.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/flight-dark.webp" />
  <img src="docs/images/flight-light.webp" width="100%" alt="A rocket coming down under its parachute, next to its predicted ARC score, altitude and flight time" />
</picture>

## Work on it together

Create a team for your school or club, invite people with a link and edit the same design at the same time.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/team-dark.webp" />
  <img src="docs/images/team-light.webp" width="100%" alt="Two people editing one design, with the part that a teammate has selected outlined under their name" />
</picture>

## Everything in it

### Electronics
- **Parts library** in nine groups, with search and a mark on every altimeter that is approved for ARC scoring.
- **3D editor** where you drag parts to their exact position, rotate them, use both sides of the sled and draw wires from pin to pin.
- **Schematic editor** that stays in step with the 3D view, so you can work in either one.
- **Power view** with battery life, regulator load and the current each part draws, all solved from the circuit you built.
- **Checks** that explain each problem in plain language, point to the parts involved and can often fix it with one click.
- **Parts list** with typical prices, how much each part adds to the total mass and how much of your mass limit is left.

### Rocket
- **Airframe settings** for both tubes, the transition, the electronics bay, the nose cone, the fins and the vent holes.
- **See-through, assembled and exploded views** with the center of gravity and the center of pressure marked.
- **Mass summary** that separates the airframe, eggs, electronics, ballast and motor, and compares the total with the limit.

### Flight
- **Simulated launch** seen from the ground, beside the rocket or on board, with altitude, speed and time as it flies.
- **Tuning** for a target altitude and flight time, with the predicted ARC score.
- **Motor ranking** that flies all 43 motors in your rocket and lists the best matches for your target first.
- **Launch checklist** and a **flight log**, so you can compare real flights with the prediction and adjust the drag to match.

### Teams and sharing
- **Teams** where admins manage people, editors change designs, and viewers look at designs and leave notes.
- **Live editing** that shows who is there and what they have selected. Changes made offline are combined when the connection returns.
- **Notes** attached to a part or to the whole design, which can be marked as done.
- **Public links** that let anyone open a design, turn it on and fly it without an account.

### Learning
- **8 templates** that are already wired: ARC Starter, ARC Flight Recorder, ARC Airbrake, Dual-Sensor Recorder, Shared Power Bus, GPS Tracker, Live Telemetry and Ground Station.
- **3 guided tutorials** that begin with a battery, a switch and an LED.

### Export
- A build sheet as a **PDF**, the 3D view as a **PNG**, the schematic as an **SVG**, the parts list and netlist as **CSV** files, and the design itself as a file you can open again.

### Appearance
- Three light themes, three dark themes and six accent colors, which are saved to your account.
- `⌘K` or `Ctrl+K` finds any part, view or command.

---

## Scope and safety

CircuitSpace is designed for safe avionics and telemetry.

> Do **NOT** use this software to model or implement pyrotechnic igniters, deployment-charge firing circuits, explosive devices, propulsion control, or similar hazardous systems.

The app does not include parts, outputs or templates for any of these, and an automated test enforces this. Commercial altimeters are included only as flight recorders.

Always follow the [NAR safety code](https://www.nar.org/model-rocket-safety-code) and the instructions that came with your motor. The simulation helps you plan a flight, but it does not replace test flights or the advice of your mentor.

## Sources and accuracy

| Part of the app | Source |
| --- | --- |
| Contest rules and scoring | [ARC 2027 rules](https://www.rocketrychallenge.org/resource/2027-american-rocketry-challenge-rules/) and [team handbook](https://www.rocketrychallenge.org/resource/2027-team-handbook/) |
| Circuit | DC nodal analysis of the steady state, which does not include switching noise or start-up behavior |
| Stability | Barrowman equations |
| Flight | Two-dimensional simulation with drag, wind and air density |

Some values are estimates. Each part states whether its figures were published by the manufacturer or are typical for that kind of part. Motor thrust curves are shaped to match the published totals, and empty casing masses are estimated. Please confirm important values with your own parts and a scale.

CircuitSpace is not a replacement for a SPICE simulator or a circuit board layout tool.

## Privacy

CircuitSpace has no ads and no tracking cookies. Designs are private until you share them, teammates can see your name but not your email address, and you can delete your account and your designs at any time from Settings.

---

## For developers

[Tech stack](#tech-stack), [getting started](#getting-started), [local accounts](#local-accounts), [project structure](#project-structure), [data model](#data-model), [keyboard shortcuts](#keyboard-shortcuts), [deployment](#deployment) and [changelog](CHANGELOG.md)

### Tech stack

[![React](https://img.shields.io/badge/React-18-149eca?logo=react&logoColor=white)](https://react.dev)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178c6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![three.js](https://img.shields.io/badge/three.js-0.169-000000?logo=threedotjs&logoColor=white)](https://threejs.org/)
[![Vite](https://img.shields.io/badge/Vite-5-646cff?logo=vite&logoColor=white)](https://vitejs.dev/)
[![Firebase](https://img.shields.io/badge/Firebase-Auth%20%7C%20Firestore-ffca28?logo=firebase&logoColor=black)](https://firebase.google.com/)

| Layer | Choice |
| --- | --- |
| Interface | React 18, TypeScript and Zustand |
| 3D | three.js with React Three Fiber and drei |
| Styling | Plain CSS with design tokens in `src/index.css` |
| Accounts and data | Firebase Authentication and Cloud Firestore |
| Export | jsPDF for build sheets, with SVG, PNG and CSV written by the app |
| Build and tests | Vite 5 and Vitest 2 |
| Fonts and icons | Archivo, B612 Mono and Lucide |

### Getting started

You need Node 20 or newer.

```bash
npm install
npm run dev          # http://localhost:5173
npm test             # circuit, design, flight and merging tests
npm run build        # type-check and build into dist/
```

After changing a part or a template, run `npm run dev` and open `/#shots` to redraw its picture. The visual design is described in [docs/design.md](docs/design.md).

### Local accounts

`npm run dev` uses the real Firebase project. To work with test accounts that never reach it, start a local copy of Firebase, which requires Java, and then start the app beside it.

```bash
npm run dev:emulators   # local Authentication and Firestore
npm run dev:local       # http://localhost:5198
npm run test:rules      # tests who can read and change what
npm run deploy:rules    # publishes firestore.rules
```

The settings in `src/cloud/firebase.ts` only identify the project and are meant to be public. Access is controlled by `firestore.rules`, and `src/cloud/__tests__/access.rules.ts` tests it.

### Project structure

```mermaid
graph TD
    UI[Interface] --> Session[Session store: design, undo, autosave]
    Scene[3D scene: build, rocket, flight] --> Session
    Schematic[Schematic editor] --> Session
    Session --> Live[Live sync: merge, presence, notes]
    Live --> Cloud[(Firebase)]
    Session --> Checks[Checks and fixes]
    Checks --> Circuit[Circuit solver]
    Checks --> Flight[Flight simulation and stability]
    Checks --> Rules[ARC 2027 rules]
```

| Folder | Contents |
| --- | --- |
| `src/catalog` | Parts, their pins and their 3D dimensions |
| `src/templates` | The 8 templates |
| `src/electrical` | Circuit solver, automatic wiring, layout, wire lengths and mass |
| `src/rocket` | Motors, stability, flight simulation and launch checklist |
| `src/validation` | Every check and the fixes behind its buttons |
| `src/scene` | The 3D build, rocket and flight views |
| `src/editor` | The schematic, on screen and in exports |
| `src/components` | Home page, dashboard, panels and dialogs |
| `src/cloud` | Accounts, teams, sharing and live sync |
| `src/export` | PDF, PNG, SVG and CSV files |
| `src/state` | The open design, the interface and flight playback |

### Data model

| Path | Contents |
| --- | --- |
| `users/{uid}` | A person’s own settings, which nobody else can read |
| `teams/{id}` | Team name, program, members and their roles |
| `designs/{id}` | One design with its owner, team, roles and public setting |
| `designs/{id}/people/{uid}` | Names of people who were added to that design |
| `designs/{id}/presence/{uid}` | Who has the design open and what they have selected |
| `designs/{id}/notes/{note}` | Notes on the design and its parts |
| `invites/{code}` | An invitation link, its role and when it expires |

Joining with an invitation is recorded in a `joins` collection under the team or design.

### Keyboard shortcuts

| Where | Keys |
| --- | --- |
| Anywhere | `⌘K` or `Ctrl+K` to search, `1` to `4` to change the view, `⌘Z` to undo, `⇧⌘Z` to redo, `?` for help |
| Build and schematic | `R` to rotate, `⌘D` to duplicate, `⌘A` to select everything, `Delete` to remove, `F` to zoom to the selection |
| Build | `P` to turn the power on or off, `B` to flip the sled, `T` for the top view, `H` to reset the view |
| Flight | `Space` to launch or pause |

### Deployment

Vercel builds the `main` branch with `npm run build` and serves `dist`. The addresses in `vercel.json` open the app, and shared designs are kept out of search engines. Firebase is loaded the first time it is needed, so the home page opens without it.

### Feedback

If you find a problem or want a part added, please [open an issue](https://github.com/circuit-space/CircuitSpace/issues).

---

<sub>© 2026 CircuitSpace. All rights reserved. This code may not be copied, modified, distributed or used without written permission. CircuitSpace is an independent, student-built project and is not affiliated with or endorsed by the American Rocketry Challenge or the National Association of Rocketry.</sub>
