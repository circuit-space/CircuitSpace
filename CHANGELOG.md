# Changelog

## 2.0.0 (2026-12-30)

CircuitSpace is rebuilt from the ground up as a 3D design tool with accounts and teams, at [circuitspace.vercel.app](https://circuitspace.vercel.app).

### New

- A 3D editor where you place parts on a sled at their real size, with power, ground and data wires connected for you.
- A rocket view with adjustable tubes, fins and vent holes, and live mass, center of gravity, center of pressure and stability.
- A flight simulator with 43 motors, your own weather and field elevation, three cameras and tuning for a target altitude and time.
- Checks for the American Rocketry Challenge 2027 rules, along with the predicted score.
- Accounts with email or Google, and designs that are saved online.
- Teams with roles, invitation links, live editing and notes on parts.
- Public links that anyone can open without an account.
- A PDF build sheet with the schematic, wire cutting list, parts list and launch checklist, and a PNG of the 3D view.
- Three guided tutorials for people who have never built a circuit.
- Six themes and six accent colors.
- Rename a design from the dashboard.
- See how much each part adds to the total mass and how much of the mass limit is left.

### Changed

- The parts library grew from 57 to 73 parts, in groups that are easier to browse.
- There are 43 checks instead of 30, and many of them can fix the problem with one click.
- The interface, logo and home page are new.
- The schematic is redrawn with cleaner symbols and wire routes, and the SVG file is named after the design.
- Repeated parts are counted together in the parts list, with their combined mass.
- Copies of a design are numbered, so each one can be told apart.
- An account is required to create, edit or copy a design. Designs saved in the browser move into the account when they are opened.
- CircuitSpace is now copyrighted, with all rights reserved.

### Fixed

- Deleting a design asks for confirmation first.
- Saved designs can be opened with the keyboard.
- Parts that are not in the library are listed as unknown instead of counting as zero grams.
- The exported schematic includes wires that run past the outermost part.

## 1.0.0

The original CircuitSpace, a two-dimensional schematic editor with 57 parts, 30 electrical checks, live power and mass analysis, and 8 templates.
