//! Writes the Memory table and Rust roll results to `tests/fixtures/market-memories.json`.
//! `tests/memories.test.ts` replays them through the TypeScript roll and compares the table.

use chagy_market::rules::{roll_memory, roll_memory_pity, MEMORIES};

/// Deterministic bytes, so the fixture is stable between runs.
fn splitmix(state: &mut u64) -> u64 {
    *state = state.wrapping_add(0x9E37_79B9_7F4A_7C15);
    let mut z = *state;
    z = (z ^ (z >> 30)).wrapping_mul(0xBF58_476D_1CE4_E5B9);
    z = (z ^ (z >> 27)).wrapping_mul(0x94D0_49BB_1331_11EB);
    z ^ (z >> 31)
}

fn hex(bytes: &[u8]) -> String {
    bytes.iter().map(|b| format!("{b:02x}")).collect()
}

#[test]
fn write_memories() {
    let table: Vec<String> = MEMORIES
        .iter()
        .map(|m| format!("    {{ \"set\": \"{}\", \"slug\": \"{}\", \"name\": \"{}\", \"rarity\": {} }}", m.set, m.slug, m.name, m.rarity))
        .collect();

    let mut state = 20_261_210u64;
    let mut rolls = Vec::new();
    for n in 0..400u64 {
        let mut r = [0u8; 32];
        for chunk in r.chunks_mut(8) {
            chunk.copy_from_slice(&splitmix(&mut state).to_le_bytes());
        }
        if n < 100 {
            // every ticket 0..99, with an in-pool word that is not small
            r[8..16].copy_from_slice(&n.to_le_bytes());
        }
        rolls.push(format!("    [\"{}\", {}]", hex(&r), roll_memory(&r)));
    }
    // the same bytes with the pity counter at, below and past the threshold
    let mut pity = Vec::new();
    for n in 0..200u64 {
        let mut r = [0u8; 32];
        for chunk in r.chunks_mut(8) {
            chunk.copy_from_slice(&splitmix(&mut state).to_le_bytes());
        }
        if n < 100 {
            r[8..16].copy_from_slice(&n.to_le_bytes());
        }
        let dry = [0u8, 19, 20, 21, 255][(n % 5) as usize];
        pity.push(format!("    [\"{}\", {dry}, {}]", hex(&r), roll_memory_pity(&r, dry)));
    }
    let path = concat!(env!("CARGO_MANIFEST_DIR"), "/../../../tests/fixtures/market-memories.json");
    let body = format!("{{\n  \"memories\": [\n{}\n  ],\n  \"rolls\": [\n{}\n  ],\n  \"pity\": [\n{}\n  ]\n}}\n", table.join(",\n"), rolls.join(",\n"), pity.join(",\n"));
    std::fs::write(path, body).unwrap();
}
