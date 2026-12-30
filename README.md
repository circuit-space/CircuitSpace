# CircuitSpace

CircuitSpace is an online tool for designing and testing model rocket electronics in 3D. It is made for student rocketry teams, especially those competing in the [American Rocketry Challenge](https://rocketrychallenge.org/).

You can use it at [circuitspace.vercel.app](https://circuitspace.vercel.app/) with a free account.

![The CircuitSpace editor with a wired flight recorder on the sled](public/og.jpg)

## Features

### Build a circuit in 3D

Choose from 73 parts and place them on a sled at their real size. CircuitSpace connects the power, ground and data wires for you, and you can move anything or draw your own wires. When you turn on the power, you can see which parts are running and how much current they use. The schematic is drawn as you work, and you can edit the circuit from either view.

### Check your design

CircuitSpace runs 44 checks on your wiring, voltages, current, battery life, fit, stability, descent speed and ARC 2027 rules. Each problem comes with an explanation, and many can be fixed with one click.

### Fit it into a rocket and fly it

Change the tubes, fins, vent holes and eggs, and see how the center of gravity, the center of pressure and the stability margin respond. Then simulate a launch with any of 43 motors in your own wind, temperature and field elevation. CircuitSpace can find the ballast, delay and parachute size that bring the rocket closest to your target, and you can record real flights next to the prediction.

### Take it to the workshop

Export a PDF build sheet with the schematic, wire cutting list, parts list and launch checklist. You can also download a 3D picture, an SVG schematic, a CSV parts list, a CSV netlist or the design file.

### Work as a team

Create a team for your school or club and invite people with a link. Admins manage the team, editors change designs, and viewers can look at designs and leave notes. Several people can edit the same design at the same time, and changes made offline are combined when the connection returns.

You can also share a single design with a public link. Anyone can open the link, turn on the power and run a flight without an account. Making a copy requires an account.

### Learn how it works

CircuitSpace includes 8 templates that are already wired and 3 tutorials for people who have never built a circuit.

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

## Development

```bash
npm install
npm run dev
```

| Command | What it does |
| --- | --- |
| `npm run dev` | Starts the app at a local address |
| `npm test` | Runs the circuit, design, flight and merging tests |
| `npm run dev:emulators` | Starts a local version of Firebase, which requires Java |
| `npm run dev:local` | Starts the app with the local version of Firebase, so test accounts never reach the real project |
| `npm run test:rules` | Tests the access rules |
| `npm run deploy:rules` | Publishes `firestore.rules` to the Firebase project |
| `npm run build` | Type-checks and builds into `dist` |

Built with React, TypeScript, Vite, Zustand, three.js and Firebase.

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
| `src/electrical` | Circuit solver, auto-wiring, layout and wire lengths |
| `src/rocket` | Motors, stability, flight simulation and preflight checklist |
| `src/validation` | Every check, and the fixes behind its buttons |
| `src/scene` | The 3D build, rocket and flight views |
| `src/cloud` | Accounts, teams, sharing and live sync |

After changing a part or a template, run `npm run dev` and open `/#shots` to redraw its picture. The visual design is described in [docs/design.md](docs/design.md).

## Accounts and data

Accounts and designs are stored in the Firebase project `circuitspace`, which uses Authentication and Firestore. An account is required to create, edit, import or copy a design. Firebase is loaded the first time it is needed, so the home page opens without it.

Access is controlled by `firestore.rules` and tested in `src/cloud/__tests__/access.rules.ts`. The settings in `src/cloud/firebase.ts` only identify the project and are meant to be public.

## Copyright

© 2026 CircuitSpace. All rights reserved. This code may not be copied, modified, distributed or used without written permission.
