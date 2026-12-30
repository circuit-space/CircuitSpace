# Design notes

CircuitSpace should feel like a well-made school tool: clear, calm and accurate. The 3D view carries the color and the detail, and the interface around it stays plain.

## Principles

- The build, rocket and flight views share one 3D space. Switching between them moves the camera, so people always know where their design is.
- Parts are drawn at their real size in millimeters. If a part looks too large for the tube, it is.
- Every problem explains what is wrong, why it matters and how to fix it. A button is offered when the fix is clear.
- The two eggs react to the state of the design. They are the only playful element.

## Themes and colors

There are six themes, three light (White, Paper, Gray) and three dark (Dim, Dark, Black), and six accent colors. The theme sets the backgrounds and text. The accent sets the mat, the buttons, the links and the logo. Both are defined at the top of `src/index.css` and listed in `src/theme.ts`, and a test keeps the two in step.

Orange always means that something is powered or moving. Yellow is for warnings and red is for errors, and these do not change with the accent.

## Type

Archivo is used throughout. Body text and small headings are slightly narrower than its normal width, and large headings are set at about the normal width so that they do not look thin. B612 Mono is used for the live readouts in the flight view. Spacing follows a 4 px grid, and all motion uses one easing curve and respects the reduced motion setting.

## Motion

The home page is one continuous 3D scene that follows the scroll position. The rocket opens, the sled is built, a mistake is found and fixed, the power comes on and the finished rocket launches. Every number in it is calculated from a real template by the same code that the app uses.

The page ends on a launch field where one flight repeats. Two eggs climb aboard, the rocket launches, its parachute opens near the top and it comes back down onto the rail it left. All of its parts share one 22 second clock in `src/App.css`, and it pauses when it is out of view.

Links and the header borrow from the logo. A trace draws itself under a footer link and ends in a solder pad, and the same trace runs along the bottom of the header to show how far down the page you are. The header's highlight follows the pointer and the section being read. When someone follows a link, it goes straight to that section.

In the app, motion shows what changed. A design puts itself together once when it is opened, new parts drop into place, new wires draw themselves between their pins, and switches slide to the chosen option. Frequent actions finish in about 200 ms so that they never slow anyone down.

People who ask their device for reduced motion see the final state of every animation right away. Computers that cannot show 3D see still pictures of the same scenes (`public/shots/still-*.webp`). `src/scene/Steady.tsx` keeps the 3D scenes at full sharpness and only lowers it on computers where that makes them smoother.

## Logo

The logo is a C for CircuitSpace, drawn as a circuit trace that ends in a solder pad, with a slim rocket leaving through its opening. The pad also reads as a planet in orbit. In the header it stands on its own without a tile: the trace takes the accent color and the rocket is orange. The browser tab and phone icons place it on the green mat color, and the smallest sizes use slightly thicker lines so that they stay clear. The shapes are in `src/components/bits.tsx` and `public/favicon.svg`.

## Writing

Headlines, buttons, links and labels use sentence case, as OnePrep, Khan Academy, Brilliant, Linear and Notion do for their headlines. They do not end with a period. Only names are capitalized, such as CircuitSpace, Chute Release and the names of templates.

Write in complete, natural sentences, the way a good teacher would explain something. Use a heading that says what people can do, followed by one or two sentences that explain it. Avoid slogans, sentence fragments, rows of very short sentences and dots between words. Buttons say what will happen, and the message that follows uses the same word. Do not use exclamation marks.

## Scope

The app covers sensing, recording, telemetry, power and servos. It has no igniters, deployment charges or firing circuits, as described in the README.
