//! Writes the chase rules and the `Duel` account bytes to `tests/fixtures/market-chase.json`.
//! `tests/chase.test.ts` replays the rules through the TypeScript gap and decodes the bytes
//! with the client's `decodeDuel`, so the two sides cannot drift apart.

use anchor_lang::prelude::*;
use anchor_lang::AccountSerialize;
use chagy_market::rules::{apply_gap, ChaseEvent, Outcome, GAP_START};
use chagy_market::Duel;

fn hex(bytes: &[u8]) -> String {
    bytes.iter().map(|b| format!("{b:02x}")).collect()
}

#[test]
fn write_chase() {
    let name = |e: ChaseEvent| match e {
        ChaseEvent::None => "none",
        ChaseEvent::Escaped => "escaped",
        ChaseEvent::Caught => "caught",
    };
    // every gap from 0 to 100 against every outcome
    let mut rules = Vec::new();
    for gap in 0u8..=100 {
        for (label, outcome) in [("win", Outcome::Win), ("loss", Outcome::Loss), ("tie", Outcome::Tie)] {
            let (next, event) = apply_gap(gap, &outcome);
            rules.push(format!("    [{gap}, \"{label}\", {next}, \"{}\"]", name(event)));
        }
    }

    let duel = Duel {
        owner: Pubkey::new_from_array([1; 32]),
        feed: Pubkey::new_from_array([2; 32]),
        open: true,
        up: false,
        open_price: -5,
        close_price: 7,
        opened_at: 1_700_000_000,
        wins: 11,
        losses: 12,
        ties: 13,
        streak: 14,
        best_streak: 15,
        rewards: 16,
        gap: 70,
    };
    let mut bytes = Vec::new();
    duel.try_serialize(&mut bytes).unwrap();

    let body = format!(
        "{{\n  \"start\": {GAP_START},\n  \"rules\": [\n{}\n  ],\n  \"duel\": {{\n    \"hex\": \"{}\",\n    \"owner\": \"01\", \"feed\": \"02\", \"open\": true, \"up\": false, \"openPrice\": -5, \"closePrice\": 7, \"openedAt\": 1700000000,\n    \"wins\": 11, \"losses\": 12, \"ties\": 13, \"streak\": 14, \"bestStreak\": 15, \"rewards\": 16, \"gap\": 70\n  }}\n}}\n",
        rules.join(",\n"),
        hex(&bytes)
    );
    let path = concat!(env!("CARGO_MANIFEST_DIR"), "/../../../tests/fixtures/market-chase.json");
    std::fs::write(path, body).unwrap();
}
