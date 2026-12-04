---
inclusion: always
---
# Art direction

Mood: a haunted, glitching future city at dusk. Calm teal when stable, a sickly red rot as debt rises.

## Palette
| Role | Hex |
|---|---|
| Void | `#05070d` |
| Teal (world, HUD) | `#19e3c9` |
| Echo cyan (shadow, player shots) | `#6ff7ff` |
| Amber (warnings, scatter) | `#ffb347` |
| MARU red (enemies, danger) | `#ff3b5c` |
| Lance violet | `#b18cff` |

## Debt drives the look (one `HauntPass`, `src/render/haunt.ts`)
| Stage | World | Screen | HUD | Audio |
|---|---|---|---|---|
| STABLE 0-24 | teal grid, calm | clean | steady | slow pulse |
| FLICKER 25-49 | towers flicker | slight chromatic split | rare jitter | whispers begin |
| FRACTURE 50-74 | fog and rim shift red, lamp flickers | band glitch, desaturation, ghost echo at 1.0 s | frequent jitter | detuned drone, heartbeat |
| COLLAPSE 75-100 | red cast, tight vignette | heavy glitch and grain | constant jitter | dissonance, loud whispers |

Backlash: white strobe inversion, screen warp, slow motion for 1 s.

## Type
Orbitron (display), Rajdhani (body). Both OFL, bundled via `@fontsource`.
## Rules
- Neon values above 1.0 so bloom picks them up. Keep bloom moderate; the rim must not blow out.
- Enemies are dark metal with red emissive. Player-side effects are cyan/white. Never mix them up: colour tells you who owns a bullet.
- Respect `prefers-reduced-motion` for HUD jitter and title animation.
