# Tasks

- [x] 1. Scaffold Vite + TypeScript (strict) + Three.js + Vitest + fast-check, pinned versions, npm scripts
- [x] 2. Core logic (test first, no three.js)
  - [x] 2.1 ReplayBuffer and EchoEventLog (P1, P2, P3)
  - [x] 2.2 TimeDebt (P4, P5)
  - [x] 2.3 Weapons and Arsenal
  - [x] 2.4 Combat math and waves (P6, P7)
- [x] 3. Render foundation: load `chagy.glb`, procedural animation, cyan Echo Shadow from `readDelayed(0.5)`
- [x] 4. Combat slice: input, dash, four weapons, enemies (scrapper, drone, brute), pickups, `MaterializeEffect`
- [x] 5. Haunting layer: `HauntPass`, stage-driven fog, lights, HUD jitter, whispers, ghost echo, backlash
- [x] 6. Content: five waves, MARU boss with three phases, win and lose screens, procedural audio
- [x] 6.1 Mobile and touch: floating twin sticks, weapon and dash buttons, aim assist, safe areas, rotate prompt, fullscreen, manifest and icons, auto graphics downgrade
- [x] 6.2 Animation pass: skeleton rig with knees, elbows, spine and head; walk/run/strafe/back-pedal; recoil, flinch, dash, stun, death; enemy gait, stagger and death motion
- [ ] 7. Ship
  - [x] 7.1 Performance toggle (high / low), production build, Netlify and Vercel config
  - [ ] 7.2 Deploy a live URL and test in a clean browser
  - [ ] 7.3 Record the demo video (under 3 min)
  - [ ] 7.4 Integrate the Xand3dmachine effect behind `MaterializeEffect` (only after checking its licence)
  - [ ] 7.5 Test on real Android, iPhone and iPad hardware (only emulated viewports and synthetic touches were used so far)
