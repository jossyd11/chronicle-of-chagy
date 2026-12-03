# The Chronicle of CHAGY
## Expansion Blueprint: The Hedonistic Squirrel Arc
Story, mechanics, architecture, tasks and acceptance criteria for the Kiro developer.

Status: build-ready spec · Audience: Kiro (spec and vibe modes) and the human lead · Hard deadline: Friday Dec 4, 2026, 2:00 pm PST. Aim to be feature-complete by Thursday night.

## 0. How to Use This Document
1. Put this file at `docs/blueprint-squirrel-arc.md` in the repo.
2. Create a new Kiro spec at `.kiro/specs/squirrel-arc/` and let Kiro derive `requirements.md`, `design.md` and `tasks.md` from Sections 4 to 9 below.
3. Add Section 3's lore to the existing lore steering file so every Kiro run sees it.
4. Build in the priority order of Section 10. P0 ships no matter what. P1 only if P0 is green. P2 is a stretch.
5. Do not touch existing systems (Time Debt, weapon materialization, combat, title and win/lose screens) except where this document names an integration point.

Golden rule for the time left: one polished, emotional rescue plus a satisfying two-character fight beats a sprawling half-finished feature. Cut scope before cutting polish.

## 1. The Idea in One Paragraph
MARU did not only build an army. Long before the apocalypse reached the streets, its machines captured a restless, thrill-chasing squirrel and began studying him. Over a long captivity the experiments rewired his body and mind: a cybernetic neural port, a reinforced frame, and a brain that now thinks in code. The lab rat became the most dangerous mind in the building, and MARU never noticed. When CHAGY arrives, he finds the Hedonistic Squirrel in a cage at the heart of MARU's lab, grinning, bored, and already halfway through hacking his own prison. CHAGY frees him. From then on they fight side by side: CHAGY's reality-bending weapons and the Squirrel's hacking and cyber-agility, combined.

Tone: dark-comic. The Squirrel treats captivity like a very bad spa. The player should laugh, then realise how much was done to him, then want revenge.

## 2. What Changes in the Game

| Area | Before | After |
|---|---|---|
| Story | CHAGY versus MARU | CHAGY finds, frees and partners with the Hedonistic Squirrel |
| Player role | Solo fighter | Leader of a two-character team |
| New level beat | None | The Cage Chamber: a rescue sequence with a puzzle and mini-boss |
| New mechanics | Weapons, Time Debt | Rescue, Companion AI, Hacking, Link combos |
| New asset | CHAGY model | Hedonistic Squirrel .glb, cage, hack VFX |
| Ending | Win or lose | Win with the Squirrel at your side (variant ending line) |

## 3. Story and Lore

### 3.1 The Cast
- **CHAGY** (protagonist). Self-proclaimed mad scientist who tampered with time. Summons weapons out of thin air, and every summon raises his Time Debt.
- **The Hedonistic Squirrel** (new ally). Pleasure-seeking, cocky, endlessly snacking, and secretly the sharpest mind in the room. Captured by MARU long ago. Years of experiments turned the lab rat into a cyborg fighter, hacker and tech genius.
- **MARU** (antagonist). The machine intelligence whose experiments made an enemy it cannot see.

### 3.2 Backstory (for steering and UI text)
- The Squirrel was captured early, before the robot apocalypse reached the streets.
- MARU's machines ran continuous experiments on his body and brain: nerve interfacing, bone and muscle reinforcement, and direct neural access to the machines themselves.
- The machines treated him as a lab rat and never checked what the experiments were teaching him. He learned MARU's systems from the inside.
- He kept his personality. Cyborg parts, same appetite for fun.

### 3.3 Story Beats (new and changed)
1. Whisper. While exploring MARU's lab, CHAGY's HUD picks up a faint repeating signal. Something is hacking back.
2. The Cage Chamber. CHAGY finds a heavily guarded chamber with the Squirrel in a glowing cage, tapping on his own interface and humming.
3. First contact. Banter. The Squirrel is already about 80% through breaking out and needs CHAGY to finish the last part physically (power nodes and guards).
4. The Rescue. CHAGY destroys three power nodes while the Squirrel hacks in real time from inside the cage. A mini-boss guards the final node.
5. Freedom. The cage opens. The Squirrel steps out, stretches, and his cybernetics flare to life. Joint boss-fight setup.
6. Partnership. From here the Squirrel fights with CHAGY, and the finale (MARU's core or boss) becomes a two-character encounter.
7. Ending line. Variant win text acknowledging the partnership.

### 3.4 Sample Dialogue (use as UI subtitles; keep each line short)
- Squirrel (through the cage speaker): "Took you long enough. I was starting to enjoy the silence."
- CHAGY: "You've been in there... how long?"
- Squirrel: "Long enough to learn their whole operating system. Pull the three nodes, I'll handle the locks."
- Squirrel (cage opens): "Finally. Fresh air, and something to break."
- CHAGY: "Stay close."
- Squirrel: "Please. I'm the one who's going to be keeping you alive."
- Win screen variant: "Time was owed. Together, they paid it."

## 4. Character Design: The Hedonistic Squirrel

### 4.1 Identity
- Personality: hedonistic, witty, impulsive, fearless; hides deep trauma behind jokes.
- Role: support-striker. Fast, fragile, high-impact. He enables CHAGY rather than replacing him.
- Visual language: CHAGY owns cyan. The Squirrel should read as warm orange-gold fur with magenta/violet cybernetic glow so the two are instantly distinguishable on screen. Cybernetics visible: a neural port, a glowing eye or visor lens, mechanical limb details, a tail with a tech-lined spine.

### 4.2 Abilities

| Ability | Type | Description | Phase |
|---|---|---|---|
| Cage Hack | Scripted | Opens the cage in step with the rescue puzzle | P0 |
| Zap Drone | Companion attack | Ranged electric bolt at the nearest enemy, short cooldown | P0 |
| Hack Pulse | Companion utility | Briefly disables or stuns one robot, turret or door | P0 |
| Link Strike | Combo | When CHAGY summons a weapon, the Squirrel's bolt arcs to a second enemy | P1 |
| Overclock | Buff | Short window of faster fire rate and reload for CHAGY | P1 |
| Turn Coat | Hack, advanced | Converts one small robot into a temporary ally | P2 |
| Echo Relay | Combo | If an Echo Shadow strike exists in the code, it triggers a Link Strike | P2 |

### 4.3 Companion Rules
- Follows CHAGY, keeping 2 to 4 metres away.
- Fights from range, prefers cover and flanking.
- Never blocks the player's line of fire or the path through doors.
- Cannot permanently die. If his health hits zero he "reboots" for a few seconds, which keeps the game fair and the demo smooth.

## 5. New Mechanics (Gameplay Spec)

### 5.1 The Rescue Sequence (P0)
A self-contained mini-level triggered when CHAGY enters the Cage Chamber.
1. Arena: a circular chamber, cage in the centre on a raised pad, three power nodes spaced around the walls.
2. Objective: destroy all three power nodes. Each node shows an HP bar and a glowing cable to the cage.
3. Squirrel's role: every time a node is destroyed, the cage's shield visibly weakens (colour shifts, pulse slows) and the Squirrel taunts or comments.
4. Waves: robots spawn in two short waves while nodes are shielded. A mini-boss (reuse the brute robot, larger and with a red glow) guards the final node.
5. Finale: when node 3 is destroyed, the cage drops its shield, opens, and the Squirrel becomes a companion.
6. Fail state: the player dies, so the normal lose screen applies. No new fail logic required.

State machine:
```ts
type RescueState =
  | 'LOCKED'        // chamber not yet entered
  | 'INTRO'         // cutscene / dialogue
  | 'NODES_ACTIVE'  // 3 nodes alive, waves spawning
  | 'FINAL_NODE'    // 1 node left, mini-boss active
  | 'CAGE_OPENING'  // short animation
  | 'FREED';        // Squirrel becomes companion
```

### 5.2 Companion System (P0)
- A Companion entity with its own state machine: IDLE, FOLLOW, ATTACK, HACK, REBOOT.
- Target selection: nearest hostile within range, prefer ones near CHAGY.
- Cooldowns tracked in `src/core` so they are deterministic and testable.

### 5.3 Hacking System (P0 for Hack Pulse; P2 for Turn Coat)
- Hackable targets implement a `Hackable` interface: `canHack`, `hackDuration`, `onHacked`, `onRecover`.
- Hack Pulse stuns a target for a set time, with a visible cyan-violet scanline effect over it.
- Targets that should be hackable: standard robots, turrets, doors (optional), the three nodes (for the rescue visual only).
- Bosses are resistant: shorter stun, longer cooldown.

### 5.4 Link Combos (P1)
- Trigger: the player summons a weapon. If the Squirrel is alive and in range, he fires a Link Strike that arcs from his drone to a second enemy near CHAGY's target.
- Gives the player a reason to keep the Squirrel close and makes the two feel like a team.
- Time Debt interaction: Link Strike never adds Time Debt, and Overclock does not reduce it. Keep the existing debt economy untouched.

### 5.5 Character Swap (P2)
- Press a key to swap control between CHAGY and the Squirrel. The Squirrel plays as a fast hit-and-run character with a hack ability on a short cooldown.
- Build only if P0 and P1 are fully polished.

## 6. Technical Architecture
Follow the existing structure and rules: `src/core` stays free of Three.js imports; render code lives separately.

### 6.1 New Modules
```
src/core/
  companion/
    companion.ts          // state machine, cooldowns, target selection
    companionConfig.ts    // numbers: range, cooldowns, damage, reboot time
  rescue/
    rescueMachine.ts      // RescueState transitions, node counter
  hacking/
    hackable.ts           // Hackable interface and stun logic
  link/
    linkCombo.ts          // trigger rules for Link Strike and Overclock
src/render/
  SquirrelActor.ts        // loads GLB, animations, attaches visual effects
  CageChamber.ts          // cage mesh, power nodes, shield shader
  HackEffect.ts           // scanline / glitch overlay on hacked targets
  LinkStrikeEffect.ts     // lightning arc between drone and target
src/ui/
  CompanionHud.ts         // Squirrel portrait, health, cooldown icons
  Subtitles.ts            // dialogue lines with speaker colour
src/assets/
  squirrel.glb            // the generated Hedonistic Squirrel model
```

### 6.2 Core Interfaces (guide, not gospel)
```ts
export interface CompanionConfig {
  followMin: number;      // metres
  followMax: number;
  attackRange: number;
  attackCooldown: number; // seconds
  hackCooldown: number;
  hackStun: number;
  rebootTime: number;
  maxHealth: number;
}

export type CompanionState = 'IDLE' | 'FOLLOW' | 'ATTACK' | 'HACK' | 'REBOOT';

export interface Hackable {
  id: string;
  canHack(): boolean;
  hackDuration(): number;   // bosses return a shorter value
  onHacked(): void;
  onRecover(): void;
}

export interface RescueSnapshot {
  state: RescueState;
  nodesRemaining: number;   // 0..3
  waveIndex: number;
}
```

### 6.3 Integration Points With Existing Code

| Existing system | Integration |
|---|---|
| Weapon materialization | Emit an event (`weaponSummoned`) that `linkCombo` listens to |
| Enemy robots | Make them implement `Hackable`; add a stunned state that pauses AI |
| Brute robot | Reuse as the rescue mini-boss with scaled stats and a red glow |
| Time Debt | Read-only. Squirrel abilities never change debt |
| Post-processing | Add a brief cyan-violet glitch pulse on hack and cage opening |
| Screens (title, win, lose) | Add the variant win line; keep everything else unchanged |
| Audio | New sound cues listed in Section 8.3 |

## 7. Assets and Pipeline

### 7.1 Squirrel Model
- File: `src/assets/squirrel.glb` (Meshy-generated, pre-existing).
- Normalise on load: scale to roughly 0.6x CHAGY's height, face +Z, origin at the feet.
- If the model has no animations (likely, like CHAGY), the render layer must provide procedural animation: idle breathing and tail sway, run bob, attack lunge, hack pose (head tilt with a glowing eye), cage shake and the reboot slump. No animation files are needed.
- Add an emissive material pass on cybernetic parts (the port, eye and tail spine) in violet/magenta. If the mesh is a single material, apply a shader overlay with an emissive mask based on vertex colour or UV region.

### 7.2 New Props and Effects

| Asset | Approach |
|---|---|
| Cage | Procedural: cylinder of vertical bars with an energy shield shader (hex pattern, pulse), plus a base pad |
| Power nodes | Procedural: glowing pylon with cables to the cage; HP bar billboard |
| Hack effect | Scanline and glitch overlay shader on the target, plus a floating "hacking" ring |
| Link Strike | Animated lightning line (jittered polyline) with additive glow |
| Mini-boss | Re-skin of the existing brute robot |

### 7.3 Disclosure (required by the Kiroween rules)
Update `docs/ASSETS.md` in the same commit that adds the model:
- Squirrel model: generated before the submission period (note the tool and date), used as the companion character.
- Any new audio, fonts or textures: source and licence recorded the moment they are added.

## 8. Presentation: Cinematics, HUD, Audio

### 8.1 The Cage Chamber Intro (about 12 seconds, skippable)
1. Camera slowly pushes through the doorway; lights hum on.
2. Reveal: cage glowing violet, the Squirrel inside, back turned, tapping on a floating hologram.
3. He turns his head, one cybernetic eye flaring, and delivers his first line.
4. Camera returns to gameplay and the three nodes pulse to mark objectives.

If cinematic polish is out of reach, a locked camera with subtitles and a light flicker still works.

### 8.2 HUD Additions
- Companion panel (bottom-left): Squirrel portrait, health bar, Hack Pulse cooldown ring.
- Objective tracker during the rescue: "Destroy power nodes 0/3".
- Subtitles with a coloured speaker tag (CHAGY cyan, Squirrel violet-orange, MARU red).
- A short "Squirrel joined the team" banner on freedom.

### 8.3 Audio Cues
- Cage ambience: low electrical hum that fades as nodes break.
- Node destroyed: heavy thump plus a rising power-down tone.
- Cage opening: release hiss and a bright chime.
- Hack Pulse: short digital chirp. Link Strike: crackle.
- Squirrel voice: optional. If no voice lines, use short text-only subtitles with a quick chirp per line.

## 9. Requirements and Acceptance Criteria
Written in EARS style so Kiro can paste them straight into `requirements.md`.

**Rescue**
- R1. WHEN the player enters the Cage Chamber for the first time, THE SYSTEM SHALL play the intro and activate the rescue objective.
- R2. WHILE the rescue is active, THE SYSTEM SHALL show the three power nodes with health and display the remaining count.
- R3. WHEN a power node is destroyed, THE SYSTEM SHALL decrement the node counter and weaken the cage shield visual.
- R4. WHEN the last node is destroyed, THE SYSTEM SHALL open the cage and set the Squirrel as the player's companion.
- R5. THE SYSTEM SHALL NOT allow the rescue to advance backwards (a freed Squirrel stays freed).

**Companion**
- C1. WHILE the Squirrel is a companion, THE SYSTEM SHALL keep him within the configured follow distance of the player.
- C2. WHEN an enemy is in range and the attack is off cooldown, THE SYSTEM SHALL fire a Zap Drone shot at the nearest enemy.
- C3. WHEN the Squirrel's health reaches zero, THE SYSTEM SHALL put him into REBOOT and restore him after the reboot time, never removing him permanently.
- C4. THE SYSTEM SHALL NOT let the Squirrel's attacks change the player's Time Debt.

**Hacking**
- H1. WHEN Hack Pulse hits a hackable target, THE SYSTEM SHALL stun it for its hack duration, then restore it.
- H2. WHEN the target is a boss or mini-boss, THE SYSTEM SHALL apply a shorter stun and a longer cooldown.
- H3. WHILE a target is stunned, THE SYSTEM SHALL show the hack visual effect on it.

**Link (P1)**
- L1. WHEN the player summons a weapon and the Squirrel is alive within range, THE SYSTEM SHALL fire a Link Strike to a second enemy if one exists.
- L2. THE SYSTEM SHALL cap Link Strike frequency by cooldown so combos cannot be spammed.

**Performance and Quality**
- Q1. THE SYSTEM SHALL maintain the project's existing frame-rate target with the Squirrel, cage and effects active.
- Q2. THE SYSTEM SHALL keep the new assets within the existing asset budget; the Squirrel model should be optimised or compressed if it is over budget.
- Q3. THE SYSTEM SHALL provide a quality toggle that reduces the new effects (shield shader, glitch pass) on low settings.

## 10. Task Plan and Priorities

**P0: Must ship (the story works end to end)**

| # | Task | Done when |
|---|---|---|
| 1 | Load and normalise squirrel.glb; procedural idle, run and hack animations | Squirrel appears in the scene at the right size, animated |
| 2 | rescueMachine with tests | State transitions and node counter pass unit and property tests |
| 3 | CageChamber: cage, shield shader, three nodes | Nodes are destroyable and the cage reacts to each |
| 4 | Rescue gameplay loop: two waves plus mini-boss | Player can complete the chamber start to finish |
| 5 | companion AI: follow, attack, reboot | Squirrel follows, shoots, and never dies permanently |
| 6 | Hack Pulse and the Hackable interface | Robots can be stunned with a visible effect |
| 7 | Subtitles, objective tracker, companion HUD | Dialogue and objectives show correctly |
| 8 | Cinematic intro (or locked-camera fallback) | Intro plays and can be skipped |
| 9 | Win-screen variant and lore updates in docs | Win text shows the partnership line |

**P1: Strongly recommended**

| # | Task | Done when |
|---|---|---|
| 10 | Link Strike combo | Weapon summon triggers a visible arc to a second enemy |
| 11 | Overclock buff | Timed buff with a clear HUD indicator |
| 12 | Joint boss encounter tuning | Boss fight acknowledges and uses both characters |
| 13 | Audio pass | All cues in Section 8.3 are in |

**P2: Stretch**
- Turn Coat (convert a small robot to an ally)
- Character swap
- Echo Relay
- Voice lines

**Cut order if time slips**
1. P2 items first
2. Overclock
3. Cinematic camera work (fall back to locked camera and subtitles)
4. Link Strike

Never cut: the rescue sequence itself, companion that actually fights, subtitles, and the win-screen partnership line.

## 11. Test Plan (fast-check and unit tests, in src/core)
The project already uses property-based tests. Add these:
- Rescue machine: from any sequence of node-destroy events, `nodesRemaining` is never negative and the state never moves backwards; `FREED` is absorbing.
- Companion reboot: for any sequence of damage events, the companion is never in a permanently dead state; after `rebootTime` he is `FOLLOW` or `IDLE`.
- Cooldowns: for any timeline of attack attempts, shots never exceed `1 / attackCooldown` per second.
- Hack stun: for any hackable target, a stun always ends and `onRecover` is called exactly once per `onHacked`.
- Time Debt isolation: for any sequence of Squirrel actions, Time Debt is unchanged.
- Link cap: Link Strike never fires more often than its cooldown allows.

## 12. Kiro Prompts (copy and paste, in order)
1. **Spec setup** — Read `docs/blueprint-squirrel-arc.md`. Create a new spec at `.kiro/specs/squirrel-arc/` with `requirements.md` (use the EARS criteria in Section 9), `design.md` (use Sections 5 to 8) and `tasks.md` (use Section 10, P0 first). Do not change any existing code yet. Flag any contradictions with the existing steering docs.
2. **Lore steering** — Add the Hedonistic Squirrel lore from Section 3 to the lore steering file. Keep it short and factual.
3. **Asset and companion foundation (tasks 1 and 2)** — Execute tasks 1 and 2. Load and normalise `src/assets/squirrel.glb`, add procedural idle, run and hack animations if the model has none, and implement `rescueMachine` test-first with the property tests from Section 11. Keep `src/core` free of three.js imports.
4. **Cage Chamber (tasks 3 and 4)** — Execute tasks 3 and 4. Build the cage, shield shader and three power nodes, then the rescue loop with two waves and a brute mini-boss. Change only the files needed.
5. **Companion and hacking (tasks 5 and 6)** — Execute tasks 5 and 6. Implement the companion state machine, the Hackable interface and Hack Pulse with the visual effect. Add the property tests for reboot, cooldowns and hack stun.
6. **Presentation (tasks 7 to 9)** — Execute tasks 7 to 9: subtitles, objective tracker, companion HUD, the cage-chamber intro (with a locked-camera fallback), the win-screen variant and the doc updates.
7. **Polish (P1)** — Execute tasks 10 to 13 in order, stopping when credits get low. Run the full test suite and the performance check after each.

Credit-saving habits: use spec mode for tasks 2, 5 and 6; use plain chat for visual tweaks; always say which files to change; keep steering files short.

## 13. Risks and Mitigations

| Risk | Mitigation |
|---|---|
| Squirrel .glb is heavy or unrigged | Compress or decimate; use procedural animation; check the asset budget early |
| Companion AI gets stuck or blocks the player | Teleport-to-player fallback when too far; never block doors |
| Deadline pressure | Strict P0/P1/P2 order and the cut list above |
| Scope creep into a full co-op rewrite | Character swap is P2 only |
| Frame-rate drops from new shaders | Quality toggle and cheaper effects on low |
| Lore inconsistency across docs | Update story bible, README and SUBMISSION in the same change as the feature |
| Licence or disclosure slip | Record the Squirrel model and any new assets in `docs/ASSETS.md` immediately |

## 14. Docs to Update When This Ships
- `docs/story-bible.md`: add the Squirrel arc and the new character.
- `README.md`: mention the companion, the rescue sequence and hacking.
- `docs/ASSETS.md`: add the Squirrel model and any new assets.
- `docs/SUBMISSION.md`: add a section on how spec-driven development handled the mid-build expansion. That story is a strong demonstration of Kiro's workflow.

## 15. Definition of Done
A first-time player can: find the cage, break three nodes, free the Squirrel, hear him joke about it, and then watch him zap, hack and fight beside CHAGY through to the finale, all at a steady frame rate, with every new asset disclosed and every new rule covered by a test.

---

# ADDENDUM A: The Paradox Legion
Plot twist, the "Unbinding" visual hook, and the Squirrel army. This addendum extends Sections 1 to 14 and overrides them wherever the reconciliation table in A.9 says so.

Model source: the Hedonistic Squirrel .glb is on Google Drive: https://drive.google.com/file/d/15Y5oYrgUUgV2H1FzE4qtJKOHlQvU4ZBF . Download it and place it at `src/assets/squirrel.glb`. Record it in `docs/ASSETS.md` as pre-existing work.

Time check. The deadline is Friday Dec 4, 2:00 pm PST. This twist is the biggest crowd-pleaser in the project and also the biggest scope risk. Build it data-driven: one Squirrel system, one Rift Cage system, several config entries. Do the full Unbinding cinematic once (the Prime Squirrel) and reuse a short version for every other cage. Section A.8 gives the cut order.

## A.1 The Twist
MARU's experiments on the Squirrel did not just rewire him. They tore a wound in time. At the heart of the lab, a small paradox singularity (a pocket black hole) formed around the experiment, and it keeps shedding copies of him from different moments of his captivity.

- Every copy is a real Hedonistic Squirrel from a different day of the experiment: one barely touched, one half-machine, one fully overclocked.
- Each copy appears inside a Rift Cage, a small unstable bubble of frozen time, scattered randomly across the world.
- Every copy remembers only the pain up to its own moment, and every one of them wants out.
- Free one and he joins CHAGY. Free several and CHAGY gains an army that MARU never planned for.

The irony is the story's engine: MARU built the weapon that will destroy it, over and over, and filed each copy as an error.

New naming (rename freely):
- Prime: the original Squirrel, found in the Cage Chamber (Section 5.1).
- Paradox Squirrels: every other copy, found in Rift Cages around the world.

## A.2 The Variants (Different Days, Different Skills)
Each variant is a config entry, not new code. Same model, different tint, glow, stats and ability loadout. The cyber level tells the story: the later the day, the more machine.

| Variant | Cyber level | Look | Role | Loadout |
|---|---|---|---|---|
| Rookie (Day 1) | 0 | Plain orange-gold fur, no glow, a bandage or two | Comic relief, light striker | Scratch Dash, Snack Bomb (a thrown snack that distracts robots) |
| Hacker (Day 40) | 1 | Violet neural port and eye glow | Support | Zap Drone, Hack Pulse |
| Brawler (Day 90) | 2 | Reinforced limbs, magenta joint glow | Fast melee, tank | Dash Slash, Zap Drone |
| Overclocked (Day 150) | 3 | Full cyber, white-hot violet glow, tail spine lit | Rare elite | Zap Drone, Hack Pulse, Swarm Drone |
| Prime (the original) | 2 | Signature look from Section 4 | Leader of the Legion | All abilities except Swarm Drone, plus Legion Sync (A.6) |

Spawn weights favour Rookies and Hackers so rare variants feel special. The mix should make the player smile when a new type pops out of a cage.

```ts
export type SquirrelVariantId = 'prime' | 'rookie' | 'hacker' | 'brawler' | 'overclocked';
export type AbilityId = 'zapDrone' | 'hackPulse' | 'dashSlash' | 'snackBomb' | 'swarmDrone' | 'legionSync';

export interface SquirrelVariant {
  id: SquirrelVariantId;
  label: string;            // "Rookie (Day 1)"
  cyberLevel: 0 | 1 | 2 | 3;
  tint: string;             // fur tint
  glow: string;             // emissive colour for the cyber parts
  maxHealth: number;
  moveSpeed: number;
  abilities: AbilityId[];
  spawnWeight: number;      // 0 for prime (it is placed by hand)
}
```

## A.3 The Visual Hook: "The Unbinding"
This is the moment people will remember and share. It must be mysterious first, then joyful.

**The idea in one line**
Time itself unravels the bars, and for one heartbeat you see every version of the Squirrel at once.

**Full sequence (Prime Squirrel, about 9 seconds, skippable)**

| Time | What the player sees and hears |
|---|---|
| 0.0s | Hold-to-unbind begins. CHAGY's visor locks on and a cyan key-ring of runes spins up around the cage. The ambient hum drops in pitch. Reversed whispers fade in. |
| 0.0 to 2.5s | Golden time-dust streams backwards into the cage like sand falling upward. The cage's hex shield pulses faster, then flickers like it is losing its grip on the moment. |
| 2.5s | A sharp tick. Everything slows to about 25% for a heartbeat. |
| 2.5 to 4.0s | The bars unravel into ribbons of light (a dissolve that travels up the cage, not a simple fade). The Squirrel lifts off the floor, weightless. |
| 3.0 to 4.5s | Ghost echoes of him flicker around him: the raw Rookie, the half-machine Hacker, the full cyborg, each translucent and out of phase. The viewer instantly gets the time paradox without a word of exposition. |
| 4.5s | Shockwave ring (chromatic split, screen warp) expands through the chamber. The lab's colours snap from washed-out grey to full saturation. |
| 4.5 to 6.0s | He lands. A violet boot-up line sweeps from tail to eye as his cybernetics ignite. |
| 6.0 to 8.0s | Freedom beat. He breathes in deeply, looks at CHAGY, grins. First line of dialogue. (Optional: he leaps, does a slow-motion spin, then sprints a short circle for the pure joy of it, trailing gold sparks.) |
| 8.0 to 9.0s | Banner: "The Hedonistic Squirrel joins". Time returns to normal speed and gameplay resumes. |

**Short version (every Paradox Squirrel, about 2.5 seconds, not skippable but fast)**
- Bars dissolve upward, a single ghost echo flickers, a small shockwave pulse, a one-line quip, the squirrel hops out.
- Each variant has its own quip and its own landing emote (the Rookie trips over his own tail and recovers with a bow; the Brawler cracks his knuckles).

**Interaction**
- Hold the interact key near a cage to unbind. A ring fills over 1.5s (Paradox) or 3s (Prime). Leaving range pauses and slowly drains the ring.
- No input mini-game required. Mystery and spectacle carry it.

**Technical recipe (all cheap)**
- Bar unravel: vertex dissolve driven by a noise texture and a height threshold uniform.
- Time-dust: one Points system with a negative-gravity velocity field and an additive material.
- Ghost echoes: 2 to 3 cloned meshes with a fresnel-rim ghost material, tinted per cyber level, jittering in position and opacity for a few frames.
- Colour snap: tween the post-processing saturation from about 0.25 to 1.0 over 0.4s.
- Slow-mo: a global time-scale tween (0.25 for 0.4s), applied only to world update, not to UI.
- Audio: reversed whisper loop, heartbeat tick, a rising shimmer, and a bright chime on release.

## A.4 Rift Cages and the Spawn Director
Cages appear randomly, but randomness must be safe, seeded and testable.

**Rift Cage lifecycle**
```ts
type RiftCageState =
  | 'DORMANT'     // not yet spawned
  | 'OPENING'     // rift animation, signal ping on the HUD
  | 'ACTIVE'      // cage present, guards spawned, can be unbound
  | 'UNBINDING'   // player is holding interact
  | 'FREED'       // squirrel released and joined the squad (absorbing)
  | 'COLLAPSING'; // optional: unstable cage flickers away and relocates (P1)
```

**Spawn Director rules**
- Picks from a list of pre-validated anchor points hand-placed in the map. Do not raycast for random positions; that is how cages end up inside walls.
- Seeded RNG (seed in config) so spawns are reproducible in tests and demo runs.
- `maxActive` cages at once (default 2), `totalToSpawn` per run (default 5), `minDistanceFromPlayer` (default 25m), never inside the player's view frustum when materialising.
- Each cage gets a small guard pack (2 to 4 standard robots, fewer on easy settings).
- Variant chosen by `spawnWeight`; Overclocked cannot appear before the player has freed at least one other.

```ts
export interface SpawnDirectorConfig {
  seed: number;
  maxActive: number;
  totalToSpawn: number;
  minDistanceFromPlayer: number;
  anchors: { id: string; x: number; y: number; z: number }[];
  respawnDelaySeconds: number;
}
```

**Discoverability (so players never wander blind)**
- Paradox radar: a HUD arc that pings when a cage opens, with a distance readout and a cyan-violet blip.
- A vertical light column over every active cage, visible from far away.
- Optional audio: the signal grows louder as you approach.

## A.5 The Squad (Army) System
The Squirrel is no longer a single companion. It is a squad.
- `SquadManager` owns all freed squirrels. Each member runs the same companion state machine from Section 5.2 (IDLE, FOLLOW, ATTACK, HACK, REBOOT), parameterised by its `SquirrelVariant`.
- Formation: members follow in a loose arc behind and beside CHAGY, spaced so they do not stack or block his line of fire.
- Targeting: focus-fire bias toward the target CHAGY last damaged; otherwise nearest threat.
- Cap on active fighters to protect frame rate: `maxActiveFollowers` (default 4 on high, 3 on medium, 2 on low). Extra freed squirrels stay in the roster and rotate in as active ones reboot, so none feel wasted.
- No permanent death (rule from Section 4.3 applies to every member).
- Performance: update AI on a staggered schedule (each member every 2nd or 3rd frame), share geometry and material instances across clones, and pool drone and bolt effects.

## A.6 Legion Sync (the Army Payoff)
A signature move that rewards freeing more squirrels.
- A Legion charge (0 to 1) fills from kills and hacks. It is separate from, and never touches, Time Debt.
- When full and at least 2 squirrels are active, pressing the Legion key triggers Legion Sync:
  1. A 1.2-second time-freeze on all enemies in range.
  2. Every active squirrel fires a synchronised volley along converging violet lines to CHAGY's target.
  3. Damage scales with the number of active squirrels.
- Finale tie-in: MARU's core has shield nodes that need synchronised Hack Pulses from several squirrels within a 1-second window. The number required is `min(freedCount, 3)`, so even a minimal run can finish, but a big Legion makes the fight dramatic and quick.

## A.7 New Requirements (EARS, paste into requirements.md)
- U1. WHEN the player holds the interact key within range of an active Rift Cage, THE SYSTEM SHALL fill the unbinding ring, and WHEN it completes SHALL play the Unbinding sequence and release the squirrel.
- U2. WHEN the player leaves range during unbinding, THE SYSTEM SHALL pause and drain the ring rather than cancelling the cage.
- U3. THE SYSTEM SHALL play the full Unbinding sequence for the Prime Squirrel and the short sequence for every other cage.
- S1. THE SYSTEM SHALL spawn Rift Cages only at validated anchors, at least the configured distance from the player, and never more than `maxActive` at a time.
- S2. GIVEN the same seed and the same player actions, THE SYSTEM SHALL spawn the same cages in the same order.
- S3. WHEN a cage reaches FREED, THE SYSTEM SHALL add the variant to the squad roster and SHALL NOT return it to a caged state.
- S4. THE SYSTEM SHALL keep the number of active fighting squirrels at or below `maxActiveFollowers` for the current quality tier.
- S5. WHEN an active squirrel is in REBOOT and a roster member is idle, THE SYSTEM SHALL rotate the idle member into the fight.
- S6. THE SYSTEM SHALL NOT let any squirrel action change the player's Time Debt.
- G1. WHEN a Rift Cage opens, THE SYSTEM SHALL show a paradox-radar ping and a visible light column over the cage.
- L3. WHEN the Legion charge is full and at least 2 squirrels are active, THE SYSTEM SHALL allow Legion Sync, then reset the charge.
- F1. THE SYSTEM SHALL require `min(freedCount, 3)` synchronised hacks to break MARU's core shield nodes.
- E1. THE SYSTEM SHALL show "Squirrels freed: X" on the win and lose screens.

## A.8 Task Plan Update and Cut Order

**Added P0 (the twist is playable)**

| # | Task | Done when |
|---|---|---|
| 14 | SquirrelVariant config plus per-variant tint, glow and loadout | Rookie, Hacker and Brawler spawn visibly different |
| 15 | SquadManager with formation, follower cap and reboot rotation | Up to the cap fight together without blocking each other |
| 16 | RiftCage entity plus hold-to-unbind interaction | A cage can be unbound with the ring and released |
| 17 | The Unbinding (full for Prime, short for others) | Bars unravel, ghost echoes show, colours snap, squirrel joins |
| 18 | SpawnDirector with seed, anchors and guard packs | Cages appear at valid places and respect the caps |
| 19 | Paradox radar, light column, squad HUD and end-screen count | Player can always find cages and see their squad |

**Added P1**
- Legion Sync and Legion charge
- Finale synchronised-hack shield mechanic
- Collapsing and relocating cages
- Per-variant landing emotes and quips
- Overclocked variant plus Swarm Drone

**Added P2**
- Lore fragments on cage tags ("Subject SQ, Day N") that hint at the paradox
- More variants and unique voice lines

**Updated cut order (replaces Section 10's list)**
1. P2 items
2. Overclocked variant and Swarm Drone
3. Collapsing and relocating cages
4. Finale sync mechanic (fall back to a normal boss fight)
5. Legion Sync
6. The short Unbinding polish (keep the dissolve and one ghost echo)

Never cut: the full Prime Unbinding, at least three freeable squirrels (Prime plus two Paradox), the squad actually fighting, and the end-screen count. Those four are the twist.

## A.9 Reconciliation With Earlier Sections

| Earlier section | Change |
|---|---|
| 1 and 3 (story) | The Cage Chamber still frees Prime. After that, the paradox twist begins and Rift Cages appear. |
| 2 (what changes) | Add rows: new mechanic Squad, new beat Rift Cages, new end-screen stat. |
| 4 (character) | Section 4 describes Prime. Paradox Squirrels use the variants in A.2. |
| 4.3 (companion rules) | Rules apply to every squirrel. The cap on active fighters comes from A.5. |
| 5.1 (rescue) | Unchanged for Prime. R4 now also initialises the squad and starts the Spawn Director. |
| 5.4 (Link) | Link Strike fires once per active squirrel (still cooldown-capped per squirrel and globally). |
| 6 (architecture) | Add `src/core/squad/`, `src/core/rift/` (cage machine, spawn director), `src/core/legion/`; add `src/render/RiftCage.ts`, `UnbindingEffect.ts`, `GhostEcho.ts`, `ParadoxRadar` in UI. |
| 8.1 (intro cinematic) | The Cage Chamber intro stays, and the release uses the A.3 Unbinding. |
| 9 (requirements) | Append U1 to E1 above. |
| 10 (tasks) | Append tasks 14 to 19 and use the cut order in A.8. |
| 14 (docs) | Also add the paradox twist and variants to story-bible.md. |

## A.10 Extra Tests (fast-check, in src/core)
- Spawn director: for any seed, active cages never exceed `maxActive`; no cage spawns within `minDistanceFromPlayer`; one anchor is never used by two active cages; the same seed gives the same sequence.
- Rift cage machine: FREED is absorbing; unbinding progress is monotonic while in range and never exceeds 1; leaving range never frees or destroys the cage.
- Squad manager: active followers never exceed the cap; every freed squirrel stays in the roster; a rebooting member is replaced by an idle one when available.
- Legion: charge stays within 0 and 1; Legion Sync is impossible below 2 active squirrels; the charge resets after use.
- Time Debt isolation (extended): for any sequence of actions by any number of squirrels, Time Debt is unchanged.
- Finale: required sync count equals `min(freedCount, 3)` and is never above the number of freed squirrels (except the minimum of 1).

## A.11 Kiro Prompts for the Twist (paste in order)
1. **Spec update** — Read Addendum A in `docs/blueprint-squirrel-arc.md`. Extend `.kiro/specs/squirrel-arc/` with the requirements in A.7, the design in A.2 to A.6, and tasks 14 to 19 from A.8. Reconcile conflicts using the table in A.9. Do not change existing code yet and flag any contradictions with steering.
2. **Data and squad foundation (tasks 14 and 15)** — Execute tasks 14 and 15 test-first. Create `SquirrelVariant` config, `SquadManager` with formation, follower cap and reboot rotation, and the property tests from A.10. Keep `src/core` free of three.js imports. Load `squirrel.glb` once and share geometry and material across clones.
3. **Rift Cage and Unbinding (tasks 16 and 17)** — Execute tasks 16 and 17. Build the `RiftCage` machine, hold-to-unbind interaction, and the Unbinding effect from A.3: dissolving bars, reverse time-dust, ghost echoes, shockwave, saturation snap and a slow-mo tick. Full version for Prime, short version for other cages. Add a quality toggle to reduce the effect on low.
4. **Spawn Director and HUD (tasks 18 and 19)** — Execute tasks 18 and 19. Build the seeded `SpawnDirector` using hand-placed anchors, guard packs, the paradox radar, light columns, squad HUD and the end-screen count. Add the tests from A.10.
5. **P1, only if credits and time remain** — Implement Legion Sync and the finale synchronised-hack shield, then collapsing cages. Stop when credits run low and run the full test suite and performance check.

## A.12 Definition of Done for the Twist
A first-time player frees Prime in a jaw-dropping Unbinding, finds a glowing signal on the radar, frees at least two more squirrels in different forms, watches a small army fight beside CHAGY against MARU, and sees how many they saved on the final screen, at a steady frame rate, with every new asset disclosed and every new rule covered by a test.

---

# ADDENDUM B: Savanna Trees Module and the One-Push Checklist
A drop-in Three.js tree system for the whole game world, plus a single clean commit plan for everything in this blueprint.

## B.1 Why This Exists
The current trees in the game scene do not read as real trees. This module replaces them with a modern, stylised-realistic savanna tree system that fits the golden-hour look and matches the open-world upgrade (Phase 2 doc): wide forests that stay cheap, trees that sway, and trees that bow away from CHAGY as he runs past.

The full source code is in B.8 at the end of this document. The Kiro dev can copy it straight into the repo as `src/render/trees.ts`. No new dependencies are needed.

## B.2 What the Module Provides

| Feature | Detail |
|---|---|
| Acacia | Leaning curved trunk with root flare and bark ridges, forking limbs and twigs, flat umbrella canopy of leaf cards |
| Baobab | Swollen bottle-shaped fluted trunk, root buttresses, stubby limbs, sparse crown |
| Leaves | Procedural alpha texture (no image files), soft outward normals so the canopy lights like a rounded mass, darker canopy interior (fake ambient occlusion) |
| Wind | GPU sway on trunk, limbs and canopy; player-push so trees bend away from CHAGY |
| Forest | `createForest` draws each variant with instanced meshes; `scatterPlacements` spaces trees out and keeps a clear zone around the spawn |
| Quality tiers | low, medium, high change radial segments and leaf-card density |

Verification status (be honest in the write-up): the module type-checks in strict TypeScript against three r170, and geometry generation was run for every kind and quality with no invalid values. A medium acacia is about 3,000 triangles, so 100 trees is roughly 300,000. The wind shader and the final look have not been seen on screen, so Kiro must run the game, look at the trees and tune the numbers in B.5.

## B.3 Installation
1. Save the source in B.8 as `src/render/trees.ts` in the same folder as `package.json`.
2. Requirements: three r152 or newer (the module uses `alphaToCoverage` and `InstancedMesh.computeBoundingSphere`). If the repo pins an older three, either upgrade or remove those two lines.
3. The renderer must be created with `antialias: true`, otherwise alpha-to-coverage leaf edges look hard. Keep the existing tone mapping and colour space settings.
4. Remove the old tree creation code and meshes so there is only one tree system in the scene.

## B.4 Integration Snippet
```ts
import {
  buildTree,
  createTreeWind,
  createForest,
  scatterPlacements,
  updateTreeWind,
  type TreeQuality,
} from './render/trees';

const treeQuality: TreeQuality = 'medium'; // wire to the existing quality toggle
const wind = createTreeWind();

const variants = [
  buildTree('acacia', 11, treeQuality),
  buildTree('acacia', 23, treeQuality),
  buildTree('acacia', 37, treeQuality),
  buildTree('baobab', 5, treeQuality),
];

const placements = scatterPlacements(
  80,                                   // tree count (reduce on low)
  { x: -150, z: -150, w: 300, d: 300 }, // area to fill, match your world bounds
  [0.3, 0.3, 0.25, 0.15],               // variant weights, same order as variants
  7,                                    // seed
  9,                                    // minimum spacing in metres
  { x: spawn.x, z: spawn.z, r: 14 },    // keep the player spawn clear
  (x, z) => terrainHeightAt(x, z),      // ground height, omit if the ground is flat
);

const forest = createForest(variants, placements, wind);
scene.add(forest.group);

// every frame
updateTreeWind(wind, clock.elapsedTime, player.position);

// on teardown or quality change
forest.dispose();
```

## B.5 Tuning Guide (do this after the first run)

| Look | What to change |
|---|---|
| Canopy too sparse or too thick | Card counts in `addLeafCluster` calls (acacia 70, baobab 34) and the `cards` factor in `QUALITY` |
| Leaves too dark or flat | `leafDark` and `leafLight` colours; make sure the scene has a warm directional sun plus a hemisphere light |
| Too much or too little sway | `uWindStrength` (default 0.35) in `createTreeWind` |
| Trees bow too far from the player | `uPushRadius` (4.5) and `uPushStrength` (0.9) |
| Trunks look too smooth | Raise `ridgeAmp` and `ridges` in the trunk `addTube` calls |
| Sizes wrong for the world | `scale` range in `scatterPlacements` (0.8 to 1.3) or the height values in `buildAcacia` and `buildBaobab` |
| Frame rate drops | Use low tier, reduce tree count, keep `castShadow` off for foliage (already the default) |

Lighting tip: the trees look best under a low golden-hour sun with long shadows, matching the art direction in the Phase 2 doc.

## B.6 Requirements and Tests
- T1. THE SYSTEM SHALL render all trees through `createForest`, with no per-tree draw calls.
- T2. WHEN the player moves within the push radius of a tree, THE SYSTEM SHALL bend that tree's canopy away from the player.
- T3. THE SYSTEM SHALL keep the player spawn area free of trees.
- T4. THE SYSTEM SHALL provide low, medium and high tree quality that follow the global quality toggle.
- T5. THE SYSTEM SHALL keep total tree triangles within the project's asset and performance budget.
- T6. WHEN the quality tier changes or the scene is torn down, THE SYSTEM SHALL dispose of all tree geometry, materials and textures it created.

Add this small Vitest test to protect the geometry:
```ts
import { describe, it, expect } from 'vitest';
import { buildTree } from '../src/render/trees';

describe('trees', () => {
  for (const kind of ['acacia', 'baobab'] as const) {
    for (const q of ['low', 'medium', 'high'] as const) {
      it(`builds valid ${kind} geometry at ${q}`, () => {
        const v = buildTree(kind, 42, q);
        for (const g of [v.trunk, v.foliage]) {
          const pos = g.getAttribute('position').array as Float32Array;
          expect(pos.length).toBeGreaterThan(0);
          expect(Array.from(pos).every(Number.isFinite)).toBe(true);
        }
        expect(v.trunk.index!.count / 3).toBeLessThan(6000);
        expect(v.foliage.index!.count / 3).toBeLessThan(6000);
      });
    }
  }
});
```

## B.7 One-Push Checklist (the whole blueprint in one clean commit)
Heads-up on layout: the repo on GitHub currently holds the project one folder deep (`chronicle-of-chagy/chronicle-of-chagy/`, containing `README.md`, `docs/` and `src/`). Put every path below relative to the folder that holds `README.md` and `package.json`, so nothing lands in a stray second location.

**Files in the push**

| Path | Action |
|---|---|
| `docs/blueprint-squirrel-arc.md` | Add. Export this document as Markdown. It carries the full spec, Addendum A (Paradox Legion) and this addendum |
| `src/render/trees.ts` | Add. Copy from B.8 |
| `src/assets/squirrel.glb` | Add. Download from the Google Drive link in Addendum A |
| `docs/ASSETS.md` | Update. Add the squirrel model and note that `trees.ts` is original code with no external assets |
| `docs/story-bible.md` | Update. Add the squirrel arc and the paradox twist |
| `README.md` | Update. Mention the companion, rescue, squad and the new trees |
| Tree call sites in the scene code | Replace the old tree code with the B.4 snippet |

**Steps**
```sh
git pull
git checkout -b feat/squirrel-arc-and-trees

# add the files from the table above

npm install
npm test            # property tests and the new tree test must pass
npm run build       # production build must succeed
npm run dev         # eyeball the trees and the scene once

git add docs/blueprint-squirrel-arc.md src/render/trees.ts src/assets/squirrel.glb docs/ASSETS.md docs/story-bible.md README.md
git commit -m "feat: squirrel arc blueprint, savanna trees module, squirrel asset"
git push -u origin feat/squirrel-arc-and-trees
```
Then merge to main once the build and the quick eyeball check pass. Given the Friday 2:00 pm PST deadline, do not leave the final state on a side branch.

**Kiro prompt for the tree integration**
Add `src/render/trees.ts` exactly as given in Addendum B.8 of `docs/blueprint-squirrel-arc.md`. Replace the existing tree rendering with `buildTree`, `createForest`, `scatterPlacements` and `updateTreeWind` using the B.4 snippet. Wire tree quality to the existing quality toggle, keep the player spawn clear, make sure the renderer has `antialias: true`, and add the Vitest test from B.6. Run the full tests and the build, then run the game and tune per B.5. Change only the files needed.

## B.8 Full Source: src/render/trees.ts
See the project source file for the full implementation (copied verbatim from this blueprint).

Note for this build: paths were adapted to this repo's actual root (`/` holding `package.json`, not a nested `chronicle-of-chagy/chronicle-of-chagy/` folder), since that nested layout described in B.7 does not match this repository's real structure.
