//! Reads a MagicBlock real-time price feed (Pyth Lazer data, updated inside the rollup).

use anchor_lang::prelude::*;

use crate::MarketError;

pub const ORACLE_PROGRAM_ID: Pubkey = pubkey!("PriCems5tHihc6UDXDjzjeawomAwBduWMGAi8ZUjppd");
/// Pyth Lazer ids of the feeds a call may use: BTC, ETH, SOL.
pub const FEED_IDS: [&str; 3] = ["1", "2", "6"];
pub const MAX_PRICE_AGE: i64 = 10;
const PRICE_AT: usize = 73;
const PUBLISH_TIME_AT: usize = 93;

pub fn feed_address(id: &str) -> Pubkey {
    Pubkey::find_program_address(&[b"price_feed", b"pyth-lazer", id.as_bytes()], &ORACLE_PROGRAM_ID).0
}

/// Anyone can create a feed account on the oracle program, so the address is pinned too.
pub fn read_price(feed: &AccountInfo, now: i64) -> Result<i64> {
    require!(FEED_IDS.iter().any(|id| feed_address(id) == *feed.key), MarketError::UnknownFeed);
    require_keys_eq!(*feed.owner, ORACLE_PROGRAM_ID, MarketError::UnknownFeed);
    let data = feed.try_borrow_data()?;
    require!(data.len() >= PUBLISH_TIME_AT + 8, MarketError::UnknownFeed);
    let int = |at: usize| i64::from_le_bytes(data[at..at + 8].try_into().unwrap());
    let (price, published) = (int(PRICE_AT), int(PUBLISH_TIME_AT));
    require!(price > 0, MarketError::StalePrice);
    require!(now.saturating_sub(published) <= MAX_PRICE_AGE, MarketError::StalePrice);
    Ok(price)
}
