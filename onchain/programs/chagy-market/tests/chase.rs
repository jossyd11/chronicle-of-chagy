//! Writes the chase rules and the `Duel` account bytes to `tests/fixtures/market-chase.json`.
//! `tests/chase.test.ts` replays the rules through the TypeScript gap and decodes the bytes
//! with the client's `decodeDuel`, so the two sides cannot drift apart.

use anchor_lang::prelude::*;
use anchor_lang::AccountSerialize;
use chagy_market::rules::{apply_gap, ChaseEvent, Outcome, GAP_START};
use chagy_market::{Duel, Hunter};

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
        day: 19_800,
        day_streak: 9,
        grace_week: 2_828,
        week: 2_971,
        week_calls: 23,
    };
    let mut bytes = Vec::new();
    duel.try_serialize(&mut bytes).unwrap();
    let hunter = Hunter {
        owner: Pubkey::new_from_array([3; 32]),
        serial: 5,
        pending: true,
        requested_slot: 123_456,
        free_used: 2,
        dry: 7,
        free_day: 19_800,
        paid_day: 19_801,
        paid_today: 4,
        fragment_day: 19_802,
    };
    let mut hunter_bytes = Vec::new();
    hunter.try_serialize(&mut hunter_bytes).unwrap();

    let body = format!(
        "{{\n  \"start\": {GAP_START},\n  \"rules\": [\n{}\n  ],\n  \"duel\": {{\n    \"hex\": \"{}\",\n    \"owner\": \"01\", \"feed\": \"02\", \"open\": true, \"up\": false, \"openPrice\": -5, \"closePrice\": 7, \"openedAt\": 1700000000,\n    \"wins\": 11, \"losses\": 12, \"ties\": 13, \"streak\": 14, \"bestStreak\": 15, \"rewards\": 16, \"gap\": 70,\n    \"day\": 19800, \"dayStreak\": 9, \"graceWeek\": 2828, \"week\": 2971, \"weekCalls\": 23\n  }},\n  \"hunter\": {{\n    \"hex\": \"{}\",\n    \"serial\": 5, \"pending\": true, \"requestedSlot\": 123456, \"freeUsed\": 2, \"dry\": 7, \"freeDay\": 19800, \"paidDay\": 19801, \"paidToday\": 4, \"fragmentDay\": 19802\n  }}\n}}\n",
        rules.join(",\n"),
        hex(&bytes),
        hex(&hunter_bytes)
    );
    let path = concat!(env!("CARGO_MANIFEST_DIR"), "/../../../tests/fixtures/market-chase.json");
    std::fs::write(path, body).unwrap();
}
