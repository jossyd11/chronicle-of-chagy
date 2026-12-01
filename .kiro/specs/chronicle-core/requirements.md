# Requirements: Chronicle of CHAGY core

Written in EARS form. IDs are referenced by `design.md` and `tasks.md`.

## 1. Echo Shadow (a power-up)
1.0 THE Echo Shadow SHALL exist only while the Echo Shadow power-up is active (and on the title screen). WHEN the power-up ends, THE shadow SHALL fade out.
1.1 WHILE the Echo Shadow power-up is active, THE Echo Shadow SHALL show CHAGY's pose from 0.5 s earlier.
1.2 WHEN CHAGY fires a weapon while the power-up is active, THE Echo Shadow SHALL fire the same weapon from its own position in the recorded direction 0.5 s later, at 85% damage.
1.3 WHEN CHAGY dashes while the power-up is active, THE Echo Shadow SHALL perform an Echo Strike 0.5 s later that damages each enemy it touches at most once per dash.
1.4 THE replay buffer SHALL hold a bounded amount of history regardless of run length.

## 2. Time Debt
2.1 WHEN a weapon is materialized, a dash is made, or an echo repeats an action, THE game SHALL add the configured Time Debt.
2.2 THE Time Debt SHALL stay within 0 and 100 at all times.
2.3 WHEN debt has not increased for 2.5 s, THE Time Debt SHALL decay at 3 per second.
2.4 WHEN debt reaches 100, THE game SHALL trigger a Temporal Backlash, reset debt to 45, deal 20 damage, stun CHAGY for 1.1 s and knock back nearby enemies.
2.5 THE debt stage (STABLE, FLICKER, FRACTURE, COLLAPSE at 0, 25, 50, 75) SHALL never decrease as debt increases.
2.6 WHEN CHAGY picks up a Time Shard, THE Time Debt SHALL fall by 10.

## 3. Haunting
3.1 THE renderer SHALL tie chromatic split, glitch, desaturation, grain, vignette, fog colour and bloom to Time Debt.
3.2 WHILE the stage is FLICKER or higher, THE HUD SHALL jitter and whispers SHALL appear on screen and in audio.
3.3 WHILE the stage is FRACTURE or higher on high quality, THE game SHALL render a second, fainter ghost echo 1.0 s behind CHAGY.

## 4. Combat
4.1 THE game SHALL offer four weapons: Chrono Pistol, Scatter Coil, Temporal Lance, Visor Laser (unlocked after wave 2).
4.2 WHEN a weapon runs out of ammo, THE weapon SHALL dematerialize.
4.3 THE game SHALL scale damage dealt (1.0 to 1.4) and damage taken (1.0 to 1.3) and score (1.0 to 2.0) by debt stage.
4.4 THE HP of any entity SHALL never go below zero from damage and damage SHALL never heal.

## 5. Waves and boss
5.1 THE game SHALL run five waves. Wave threat SHALL never decrease from one wave to the next.
5.2 THE boss MARU SHALL appear only on wave 5 and SHALL have three phases triggered at 66% and 33% HP.
5.3 WHEN MARU dies, THE game SHALL show the win screen. WHEN CHAGY's HP reaches zero, THE game SHALL show the lose screen.

## 6. Presentation
6.1 THE game SHALL have designed title, pause, win and lose screens, and a HUD showing HP, dash, weapons, score, wave and Time Debt.
6.2 THE game SHALL offer a quality toggle and a sound toggle.
6.3 THE game SHALL use only original or openly licensed assets listed in `docs/ASSETS.md`.

## 7. Mobile and touch
7.1 WHERE the device has a coarse pointer or the player touches the screen, THE game SHALL show virtual move and aim sticks, four weapon buttons, a dash button and a pause button, and SHALL hide the mouse crosshair.
7.2 WHILE the aim stick is held beyond its threshold, THE game SHALL aim in the stick direction and fire automatically.
7.3 THE touch controls SHALL track each finger independently so that moving, aiming and tapping buttons can happen together.
7.4 WHILE playing on touch, THE page SHALL not scroll, zoom, select text or open the context menu.
7.5 WHEN a phone is held in portrait, THE game SHALL pause and ask the player to rotate to landscape.
7.6 WHERE the device is touch-first, THE game SHALL default to low graphics, and IF the average frame time stays above about 34 ms on high graphics, THEN THE game SHALL switch to low once and tell the player.
7.7 THE touch UI SHALL respect device safe areas (notches, home indicator).
7.8 THE game SHALL be installable (web manifest, icons) and SHALL offer fullscreen where the browser supports it.

## 8. Animation
8.1 THE character animation SHALL be driven by measured motion, so walking, running, stopping and knockback all look correct without extra hooks.
8.2 WHILE moving, THE character SHALL blend from walk to run by speed, with stride length tied to speed, bent knees and elbows, pelvis twist, and a counter-rotating chest.
8.3 WHILE the player aims in one direction and moves in another, THE legs SHALL turn toward the direction of travel and the torso SHALL keep facing the aim. WHEN moving away from the aim direction, THE gait SHALL reverse instead of twisting the spine.
8.4 THE body height SHALL follow foot contact, so deeper strides lower the hips.
8.5 WHEN CHAGY fires, draws a weapon, is hit, dashes, is stunned or dies, THE character SHALL react (recoil per weapon, arm flick, flinch, lunge, crouch, collapse).
8.6 WHEN an enemy is defeated, IT SHALL fall, tumble or break apart before it is removed, and its resources SHALL be freed.
8.7 Enemy gait phase SHALL advance only with movement.

## 9. Power-ups and Flow
9.1 THE game SHALL offer six power-ups: Echo Shadow, Time Dilation, Overclock, Aegis, Slipstream and Chrono Nova (instant).
9.2 WHEN CHAGY touches a power-up orb, THE power-up SHALL activate, and picking up one already active SHALL extend it up to 1.6 times its duration.
9.3 THE active power-up timers SHALL never be negative and SHALL expire exactly once.
9.4 WHILE Time Dilation is active, THE enemies, their bullets and their corpses SHALL run at 45% speed and the player SHALL not.
9.5 WHILE Aegis is active, THE shield SHALL absorb damage before health, reflect hostile bullets that reach it, and end when spent or expired.
9.6 WHILE Overclock is active, THE weapon SHALL cost no ammo and fire 40% faster.
9.7 WHILE Slipstream is active, THE player SHALL move 35% faster, dash cooldown SHALL halve, and dashes SHALL add no Time Debt.
9.8 Kills and Phase dodges made within 3.2 s of each other SHALL build a Flow streak, SHALL raise the score multiplier (up to x1.8), and SHALL earn a power-up every 6 points. WHEN CHAGY takes damage, THE streak SHALL end.
9.9 WHEN CHAGY dashes through an attack that would have hit, THE game SHALL award a Phase.
9.10 THE first Echo Shadow SHALL be granted by the 4th kill of wave 1; brutes, wave clears and boss phases SHALL always drop a power-up; and a pity timer SHALL guarantee a drop after 28 s of kills without one. No more than 3 drop orbs SHALL be on the field at once.
9.11 THE HUD SHALL show each active power-up with its remaining time, and the Flow streak.
