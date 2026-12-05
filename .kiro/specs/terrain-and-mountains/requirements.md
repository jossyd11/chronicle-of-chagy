# Requirements: Terrain and Mountains

Notation: EARS. "The system" is the game. IDs are stable so tests and tasks can cite them.
Owner decisions (December 2026): walkable slopes and trails (no climbing animation), all four
cinematic moments, phones on `low` must stay smooth.

## Global
- **G1** The system shall keep terrain rules (height, slope, walkability, line of sight) in `src/core/terrain/`, pure and free of Three.js and the DOM.
- **G2** The system shall expose one ground height source, `heightAt(x, z)`, and every system that places or moves something on the ground (player, enemies, allies, vehicles, pickups, effects, camera, grass) shall use it.
- **G3** Outside the terrain features, the ground shall stay flat at height 0, so the existing regions, roads and buildings are unchanged.
- **G4** Terrain feature shapes, heights, trails and balance numbers shall live in config data, not logic.
- **G5** The system shall build the terrain deterministically, so the same build gives the same world.

## Terrain features
- **T1** The system shall provide three mountains, each with a summit platform at least 6 m across, and the tallest shall be at least 30 m high with a snow cap.
- **T2** Each mountain shall have at least one trail from flat ground to its summit whose slope never exceeds the walkable limit.
- **T3** The mountains shall have cliff bands and shelves (plateaus) part-way up, so their silhouettes read as rocky and layered, not as smooth cones.
- **T4** The Mesa shall be a real plateau: flat top, sheer cliff walls on at least three sides, and a walkable ramp.
- **T5** A waterfall shall pour off the Mesa's cliff edge into a pool below, with water that visibly flows down the face, foam and spray at the base, rising mist, and a rippling pool surface. A stream on the plateau shall feed the lip.
- **T6** Terrain features shall not overlap the city (Yawa Zone), campus, dome, Rustworks, winter or the lair, and no generated building, prop or tree shall stand on a slope.
- **T7** Terrain surfaces shall be lit, cast and receive shadows on tiers that have shadows, and be shaded by slope and height (grass low, rock on steep faces and cliff bands, snow high).

## Movement
- **M1** While grounded, CHAGY shall follow the ground height as he walks.
- **M2** If a move would climb a slope steeper than the walkable limit, the system shall stop the uphill part of the move and let CHAGY slide along the slope instead.
- **M3** When CHAGY walks off an edge with a drop larger than the step-down limit, the system shall make him fall, and his landing shall use the drop height for the ground-pound rule.
- **M4** Jump and levitate shall be measured from the ground under CHAGY, not from height 0.
- **M5** While CHAGY is falling with levitate held from more than the glide height above the ground, the system shall glide: slow descent and a forward speed boost.
- **M6** Ground enemies, squirrels, PAKO and vehicles shall stand on the terrain and shall not walk or drive up unwalkable slopes. Flying enemies shall hover above the terrain.
- **M7** Vehicles shall pitch and roll to match the ground under them.

## Combat
- **C1** Aiming shall find the point on the terrain (or the aim plane at the player's height) under the cursor, so CHAGY can aim up and down slopes.
- **C2** Projectiles shall travel in 3D, stop when they hit the terrain, and hit an enemy only when they pass through its body height.
- **C3** An enemy shall only fire at CHAGY when it has terrain line of sight to him.
- **C4** The system shall add a sniper rifle: long range, high damage, slow fire rate, a fast tracer, and a scope mode that pulls the camera out towards the aim point.
- **C5** Shots fired from at least the high-ground height above the target shall deal bonus damage.

## Camera and cinematics
- **K1** The camera shall follow the ground height under its target, smoothly.
- **K2** If terrain blocks the view of CHAGY, the camera shall rise until he is visible again.
- **K3** While CHAGY stands high above the surrounding ground, the camera shall pull back to show the view.
- **K4** The first time CHAGY reaches each summit in a run, the system shall play a summit moment: letterbox, a slow camera orbit, and a banner with the peak's name. Any movement input shall end it early.
- **K5** When a sniper shot kills an enemy from long range or from high ground, the system shall play a long-shot moment: brief slow motion, a camera punch-in and a "LONG SHOT" callout with the distance.
- **K6** When CHAGY drops off a high edge, the system shall widen the camera and add wind streaks for the dive, and a hard landing shall produce a larger impact.
- **K7** When CHAGY drops near the waterfall or lands in the pool, the system shall splash, and moving through the pool shall leave ripples and spray.
- **K8** Where `prefers-reduced-motion` is set, cinematic moments shall skip the orbit and slow motion and keep only the banner and callouts.

## Performance
- **P1** The terrain shall add no more than 12 draw calls and 150k triangles on `high`, and fewer on `low`.
- **P2** Building the heightfield shall take under 150 ms on a typical laptop and shall happen once at load.
- **P3** The existing budgets in `.kiro/steering/quality-bar.md` shall still hold.
