//! Writes the instruction layout the web client must match to `tests/fixtures/market-layout.json`.
//! `tests/market.test.ts` compares the client's encoder against that file.

use anchor_lang::prelude::*;
use anchor_lang::{Discriminator, InstructionData, ToAccountMetas};
use chagy_market::{accounts, instruction, Duel, Hunter, Listing};

/// A key that spells its account name, so the layout records order as well as flags.
fn named(name: &str) -> Pubkey {
    let mut bytes = [0u8; 32];
    bytes[..name.len().min(32)].copy_from_slice(&name.as_bytes()[..name.len().min(32)]);
    Pubkey::new_from_array(bytes)
}

fn entry(name: &str, data: Vec<u8>, metas: Vec<anchor_lang::solana_program::instruction::AccountMeta>) -> String {
    let flags: Vec<String> = metas
        .iter()
        .map(|m| {
            let name = String::from_utf8_lossy(m.pubkey.as_ref()).trim_end_matches('\0').to_string();
            let signer = if m.is_signer { "s" } else { "-" };
            format!("\"{name}:{signer}{}\"", if m.is_writable { "w" } else { "-" })
        })
        .collect();
    let hex: String = data[..8].iter().map(|b| format!("{b:02x}")).collect();
    format!("  \"{name}\": {{ \"discriminator\": \"{hex}\", \"accounts\": [{}] }}", flags.join(", "))
}

#[test]
fn write_layout() {
    let open = accounts::OpenCache {
        player: named("player"), hunter: named("hunter"), treasury: named("treasury"), oracle_queue: named("oracle_queue"), system_program: named("system_program"), program_identity: named("program_identity"), vrf_program: named("vrf_program"), slot_hashes: named("slot_hashes"),
    };
    let play = accounts::PlayCall {
        player: named("player"), duel: named("duel"), price_feed: named("price_feed"),
    };
    let delegate = accounts::DelegateDuel {
        player: named("player"), buffer_duel: named("buffer_duel"), delegation_record_duel: named("delegation_record_duel"), delegation_metadata_duel: named("delegation_metadata_duel"), duel: named("duel"), owner_program: named("owner_program"), delegation_program: named("delegation_program"), system_program: named("system_program"),
    };
    let commit = accounts::CommitDuel {
        player: named("player"), duel: named("duel"), magic_program: named("magic_program"), magic_context: named("magic_context"),
    };
    let list = accounts::ListRelic {
        seller: named("seller"), asset: named("asset"), listing: named("listing"), system_program: named("system_program"), mpl_core_program: named("mpl_core_program"),
    };
    let cancel = accounts::CancelListing {
        seller: named("seller"), asset: named("asset"), listing: named("listing"), system_program: named("system_program"), mpl_core_program: named("mpl_core_program"),
    };
    let buy = accounts::BuyRelic {
        buyer: named("buyer"), seller: named("seller"), asset: named("asset"), listing: named("listing"), system_program: named("system_program"), mpl_core_program: named("mpl_core_program"),
    };
    let init = accounts::InitDuel {
        player: named("player"), duel: named("duel"), system_program: named("system_program"),
    };

    let mut rows = vec![
        entry("open_cache", instruction::OpenCache { client_seed: 0 }.data(), open.to_account_metas(None)),
        entry("open_daily_cache", instruction::OpenDailyCache { client_seed: 0 }.data(), open.to_account_metas(None)),
        entry("open_fragment_cache", instruction::OpenFragmentCache { client_seed: 0 }.data(), open.to_account_metas(None)),
        entry("open_reward_cache", instruction::OpenRewardCache { client_seed: 0 }.data(), open.to_account_metas(None)),
        entry("list_relic", instruction::ListRelic { price: 1 }.data(), list.to_account_metas(None)),
        entry("cancel_listing", instruction::CancelListing {}.data(), cancel.to_account_metas(None)),
        entry("buy_relic", instruction::BuyRelic { max_price: 1 }.data(), buy.to_account_metas(None)),
        entry("init_duel", instruction::InitDuel {}.data(), init.to_account_metas(None)),
        entry("delegate_duel", instruction::DelegateDuel {}.data(), delegate.to_account_metas(None)),
        entry("open_call", instruction::OpenCall { up: true }.data(), play.to_account_metas(None)),
        entry("settle_call", instruction::SettleCall {}.data(), play.to_account_metas(None)),
        entry("commit_duel", instruction::CommitDuel {}.data(), commit.to_account_metas(None)),
    ];
    for (name, disc) in [("Hunter", Hunter::DISCRIMINATOR), ("Duel", Duel::DISCRIMINATOR), ("Listing", Listing::DISCRIMINATOR)] {
        rows.push(entry(name, disc.to_vec(), vec![]));
    }
    let path = concat!(env!("CARGO_MANIFEST_DIR"), "/../../../tests/fixtures/market-layout.json");
    std::fs::write(path, format!("{{\n{}\n}}\n", rows.join(",\n"))).unwrap();
}
