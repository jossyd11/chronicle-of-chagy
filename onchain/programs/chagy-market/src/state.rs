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
    /// Commons in a row; at 20 the next bubble is Rare or better (TM-R3).
    pub dry: u8,
    /// The UTC day of the last daily (rent-only) bubble (TM-R4).
    pub free_day: u32,
    /// The UTC day `paid_today` counts, and the paid cracks made that day (TM-R13).
    pub paid_day: u32,
    pub paid_today: u8,
    /// The UTC day of the last fragment bubble (6 run fragments from the game, TM-T12).
    pub fragment_day: u32,
}

/// One per player. Delegated to an Ephemeral Rollup while the chase (Outrun MARU) is played.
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
    /// Reward bubbles earned by outrunning MARU (the gap reached 100).
    pub rewards: u32,
    /// Distance between CHAGY and MARU, 0 to 100, starting at 50.
    pub gap: u8,
    /// The last UTC day with a settled call, the day streak, and the week the free missed day was last used (TM-R10).
    pub day: u32,
    pub day_streak: u16,
    pub grace_week: u32,
    /// Settled calls in `week`, which Mend the Dome adds up across players (TM-R11).
    pub week: u32,
    pub week_calls: u32,
}

/// A relic for sale. The program holds the asset until it is bought or withdrawn.
#[account]
#[derive(InitSpace)]
pub struct Listing {
    pub seller: Pubkey,
    pub asset: Pubkey,
    pub price: u64,
}
