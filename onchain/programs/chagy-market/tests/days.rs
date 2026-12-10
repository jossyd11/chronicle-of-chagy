//! Writes day, week and day-streak vectors to `tests/fixtures/market-days.json`.
//! `tests/days.test.ts` replays them through the TypeScript rules.

use chagy_market::days::{count_call, day_of, touch, week_of, Streak, WeekCalls};

fn splitmix(state: &mut u64) -> u64 {
    *state = state.wrapping_add(0x9E37_79B9_7F4A_7C15);
    let mut z = *state;
    z = (z ^ (z >> 30)).wrapping_mul(0xBF58_476D_1CE4_E5B9);
    z = (z ^ (z >> 27)).wrapping_mul(0x94D0_49BB_1331_11EB);
    z ^ (z >> 31)
}

#[test]
fn write_days() {
    // timestamps around UTC midnights and Monday starts: seconds, day, week
    let mut stamps = Vec::new();
    let monday: i64 = 19_723 * 86_400; // 2024-01-01 00:00:00 UTC
    for base in [0i64, monday, monday + 7 * 86_400, monday + 400 * 86_400] {
        for offset in [-1i64, 0, 1, 86_399, 86_400, 6 * 86_400 + 86_399, 7 * 86_400 - 1, 7 * 86_400] {
            let t = (base + offset).max(-5);
            stamps.push(format!("    [{t}, {}, {}]", day_of(t), week_of(day_of(t))));
        }
    }

    // random runs of active days: each row is [first day, then the gaps], with the state after every step
    let mut seed = 20_261_210u64;
    let mut runs = Vec::new();
    for _ in 0..50 {
        let start = 19_000 + (splitmix(&mut seed) % 900) as u32;
        let mut today = start;
        let mut s = Streak { day: 0, streak: 0, grace_week: 0 };
        let mut steps = Vec::new();
        for _ in 0..30 {
            let gap = match splitmix(&mut seed) % 10 {
                0 => 0,
                1..=5 => 1,
                6..=7 => 2,
                8 => 3,
                _ => 5,
            };
            today += gap;
            s = touch(s, today);
            steps.push(format!("[{today}, {}, {}, {}]", s.day, s.streak, s.grace_week));
        }
        runs.push(format!("    [{}]", steps.join(", ")));
    }

    // runs of calls: each step is [day of the call, week, calls that week]
    let mut counts = Vec::new();
    for _ in 0..40 {
        let mut today = 19_700 + (splitmix(&mut seed) % 900) as u32;
        let mut w = WeekCalls { week: 0, calls: 0 };
        let mut steps = Vec::new();
        for _ in 0..30 {
            today += (splitmix(&mut seed) % 4) as u32 * ((splitmix(&mut seed) % 3) as u32);
            w = count_call(w, today);
            steps.push(format!("[{today}, {}, {}]", w.week, w.calls));
        }
        counts.push(format!("    [{}]", steps.join(", ")));
    }

    let path = concat!(env!("CARGO_MANIFEST_DIR"), "/../../../tests/fixtures/market-days.json");
    let body = format!("{{\n  \"stamps\": [\n{}\n  ],\n  \"runs\": [\n{}\n  ],\n  \"counts\": [\n{}\n  ]\n}}\n", stamps.join(",\n"), runs.join(",\n"), counts.join(",\n"));
    std::fs::write(path, body).unwrap();
}
