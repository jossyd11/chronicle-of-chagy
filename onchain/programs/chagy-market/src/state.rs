use anchor_lang::prelude::*;

/// One per player, on Solana. Tracks the Time Cache in flight and the free ones used.
#[account]
#[derive(InitSpace)]
pub struct Hunter {
    pub owner: Pubkey,
    /// Relics requested so far. Also the seed of the next relic's address.
    pub serial: u64,
    pub pending: bool,
    pub requested_slot: u64,
    pub free_used: u32,
}

/// One per player. Delegated to an Ephemeral Rollup while Market Calls are played.
#[account]
#[derive(InitSpace)]
pub struct Duel {
    pub owner: Pubkey,
    pub feed: Pubkey,
    pub open: bool,
    pub up: bool,
    pub open_price: i64,
    pub close_price: i64,
    pub opened_at: i64,
    pub wins: u32,
    pub losses: u32,
    pub ties: u32,
    pub streak: u32,
    pub best_streak: u32,
    /// Discounted caches earned by streaks.
    pub rewards: u32,
}

/// A relic for sale. The program holds the asset until it is bought or withdrawn.
#[account]
#[derive(InitSpace)]
pub struct Listing {
    pub seller: Pubkey,
    pub asset: Pubkey,
    pub price: u64,
}
