//! CHAGY Time Market.
//!
//! - Time Caches: pay, MagicBlock VRF rolls, a Metaplex Core relic is minted to the player.
//! - Relic market: list and buy relics for SOL; the program escrows the asset.
//! - Outrun MARU: calls on a live MagicBlock oracle price (higher or lower, no stake) move a gap between CHAGY and MARU, played in an Ephemeral Rollup.

#![allow(unexpected_cfgs, deprecated)]

use anchor_lang::prelude::*;
use anchor_lang::system_program::{transfer, Transfer};
use ephemeral_rollups_sdk::anchor::{commit, delegate, ephemeral, vrf, vrf_callback};
use ephemeral_rollups_sdk::cpi::DelegateConfig;
use ephemeral_rollups_sdk::ephem::MagicIntentBundleBuilder;
use ephemeral_rollups_sdk::vrf::consts::{DEFAULT_QUEUE, DEFAULT_TEST_QUEUE};
use ephemeral_rollups_sdk::vrf::instructions::{create_request_scoped_randomness_ix, RequestRandomnessParams};
use ephemeral_rollups_sdk::vrf::types::SerializableAccountMeta;
use mpl_core::instructions::{CreateV2CpiBuilder, TransferV1CpiBuilder};
use mpl_core::types::{Attribute, Attributes, Plugin, PluginAuthority, PluginAuthorityPair};

pub mod days;
pub mod oracle;
pub mod rules;
pub mod state;

use rules::Outcome;
pub use state::{Duel, Hunter, Listing};

declare_id!("GuBMwuogGGUSsiwuesBkH7MFRqB64dW9fR6bBrynLeqL");

pub const HUNTER_SEED: &[u8] = b"hunter";
pub const DUEL_SEED: &[u8] = b"duel";
pub const RELIC_SEED: &[u8] = b"relic";
pub const LISTING_SEED: &[u8] = b"listing";
pub const TREASURY_SEED: &[u8] = b"treasury";
/// Update authority of every relic: proof the program minted it.
pub const AUTHORITY_SEED: &[u8] = b"authority";

/// Devnet prices. Both cover the rent of the minted relic.
pub const CACHE_PRICE: u64 = 20_000_000;
pub const REWARD_CACHE_PRICE: u64 = 7_000_000;
/// The daily bubble costs the rent of the minted Memory and nothing more (TM-R4).
pub const DAILY_PRICE: u64 = 3_000_000;
/// After this many slots without a VRF answer the player may ask again.
pub const RETRY_SLOTS: u64 = 600;
pub const CALL_SECONDS: i64 = 30;
pub const SETTLE_WINDOW: i64 = 5;
pub const METADATA_BASE: &str = "https://chronicle-of-chagy.netlify.app/relics/";

#[ephemeral]
#[program]
pub mod chagy_market {
    use super::*;

    pub fn open_cache(ctx: Context<OpenCache>, client_seed: u8) -> Result<()> {
        request_relic(ctx, client_seed, CACHE_PRICE, true)
    }

    /// One rent-only bubble per player per UTC day (TM-R4). It is not a paid crack, so it does not count towards the daily cap.
    pub fn open_daily_cache(ctx: Context<OpenCache>, client_seed: u8) -> Result<()> {
        let today = days::day_of(Clock::get()?.unix_timestamp);
        require!(ctx.accounts.hunter.free_day != today, MarketError::DailyUsed);
        ctx.accounts.hunter.free_day = today;
        request_relic(ctx, client_seed, DAILY_PRICE, false)
    }

    /// A rent-only bubble earned with 6 run fragments from the game. The fragments are counted in the browser and
    /// the program cannot check them, so it only limits this to one per UTC day: a spoofed count buys one rent-only
    /// bubble a day at most. It is not a paid crack, and it cannot get round the daily cap on paid ones.
    pub fn open_fragment_cache(ctx: Context<OpenCache>, client_seed: u8) -> Result<()> {
        let today = days::day_of(Clock::get()?.unix_timestamp);
        require!(ctx.accounts.hunter.fragment_day != today, MarketError::FragmentUsed);
        ctx.accounts.hunter.fragment_day = today;
        request_relic(ctx, client_seed, DAILY_PRICE, false)
    }

    /// A cheaper cache, earned by outrunning MARU (the gap reached 100).
    pub fn open_reward_cache(ctx: Context<OpenCache>, client_seed: u8) -> Result<()> {
        let info = ctx.remaining_accounts.first().ok_or(MarketError::NoReward)?;
        let player = ctx.accounts.player.key();
        let (expected, _) = Pubkey::find_program_address(&[DUEL_SEED, player.as_ref()], &crate::ID);
        require_keys_eq!(*info.key, expected, MarketError::NoReward);
        // While delegated, the last committed copy on Solana is owned by the delegation program.
        require!(
            *info.owner == crate::ID || *info.owner == ephemeral_rollups_sdk::id(),
            MarketError::NoReward
        );
        let duel = Duel::try_deserialize(&mut &info.try_borrow_data()?[..])?;
        require!(duel.rewards > ctx.accounts.hunter.free_used, MarketError::NoReward);
        ctx.accounts.hunter.free_used += 1;
        request_relic(ctx, client_seed, REWARD_CACHE_PRICE, true)
    }

    /// Called by the VRF program only, with proven randomness. Mints the Memory.
    pub fn consume_cache(ctx: Context<ConsumeCache>, randomness: [u8; 32], serial: u64) -> Result<()> {
        let hunter = &mut ctx.accounts.hunter;
        require!(hunter.pending && hunter.serial == serial, MarketError::NothingPending);
        hunter.pending = false;

        // 20 Commons in a row guarantee a Rare or better (TM-R3); the counter lives on the Hunter, on chain
        let memory = &rules::MEMORIES[rules::roll_memory_pity(&randomness, hunter.dry)];
        hunter.dry = rules::next_dry(hunter.dry, memory.rarity);
        let (rarity_slug, _, _) = rules::RARITIES[memory.rarity];

        let player = ctx.accounts.player.key();
        let serial_bytes = serial.to_le_bytes();
        let asset_seeds: &[&[u8]] = &[RELIC_SEED, player.as_ref(), &serial_bytes, &[ctx.bumps.asset]];
        let treasury_seeds: &[&[u8]] = &[TREASURY_SEED, &[ctx.bumps.treasury]];
        let authority_seeds: &[&[u8]] = &[AUTHORITY_SEED, &[ctx.bumps.authority]];

        let attribute = |key: &str, value: &str| Attribute { key: key.into(), value: value.into() };
        let mut attributes = vec![attribute("rarity", rarity_slug)];
        if !memory.set.is_empty() {
            attributes.insert(0, attribute("set", memory.set));
        }
        CreateV2CpiBuilder::new(&ctx.accounts.mpl_core_program.to_account_info())
            .asset(&ctx.accounts.asset.to_account_info())
            .authority(Some(&ctx.accounts.authority.to_account_info()))
            .payer(&ctx.accounts.treasury.to_account_info())
            .owner(Some(&ctx.accounts.player.to_account_info()))
            .update_authority(Some(&ctx.accounts.authority.to_account_info()))
            .system_program(&ctx.accounts.system_program.to_account_info())
            .name(memory.name.to_string())
            .uri(format!("{METADATA_BASE}{}.json", memory.file()))
            .plugins(vec![PluginAuthorityPair {
                plugin: Plugin::Attributes(Attributes {
                    attribute_list: attributes,
                }),
                authority: Some(PluginAuthority::UpdateAuthority),
            }])
            .invoke_signed(&[asset_seeds, treasury_seeds, authority_seeds])?;

        msg!("memory {} {} {}", ctx.accounts.asset.key(), memory.file(), rarity_slug);
        Ok(())
    }

    pub fn list_relic(ctx: Context<ListRelic>, price: u64) -> Result<()> {
        require!(price > 0, MarketError::BadPrice);
        require_relic(&ctx.accounts.asset, ctx.accounts.seller.key)?;
        let listing = &mut ctx.accounts.listing;
        listing.seller = ctx.accounts.seller.key();
        listing.asset = ctx.accounts.asset.key();
        listing.price = price;
        TransferV1CpiBuilder::new(&ctx.accounts.mpl_core_program.to_account_info())
            .asset(&ctx.accounts.asset.to_account_info())
            .payer(&ctx.accounts.seller.to_account_info())
            .authority(Some(&ctx.accounts.seller.to_account_info()))
            .new_owner(&ctx.accounts.listing.to_account_info())
            .invoke()?;
        Ok(())
    }

    pub fn cancel_listing(ctx: Context<CancelListing>) -> Result<()> {
        release(
            &ctx.accounts.mpl_core_program,
            &ctx.accounts.asset,
            &ctx.accounts.listing,
            ctx.bumps.listing,
            &ctx.accounts.seller.to_account_info(),
            &ctx.accounts.seller.to_account_info(),
        )
    }

    /// `max_price` stops a seller from re-listing higher in front of a buyer.
    pub fn buy_relic(ctx: Context<BuyRelic>, max_price: u64) -> Result<()> {
        let price = ctx.accounts.listing.price;
        require!(price <= max_price, MarketError::BadPrice);
        transfer(
            CpiContext::new(
                ctx.accounts.system_program.key(),
                Transfer { from: ctx.accounts.buyer.to_account_info(), to: ctx.accounts.seller.to_account_info() },
            ),
            price,
        )?;
        release(
            &ctx.accounts.mpl_core_program,
            &ctx.accounts.asset,
            &ctx.accounts.listing,
            ctx.bumps.listing,
            &ctx.accounts.buyer.to_account_info(),
            &ctx.accounts.buyer.to_account_info(),
        )
    }

    pub fn init_duel(ctx: Context<InitDuel>) -> Result<()> {
        ctx.accounts.duel.owner = ctx.accounts.player.key();
        ctx.accounts.duel.gap = rules::GAP_START;
        Ok(())
    }

    /// Pass the rollup validator's identity as the one remaining account.
    pub fn delegate_duel(ctx: Context<DelegateDuel>) -> Result<()> {
        let validator = ctx.remaining_accounts.first().map(|a| a.key());
        ctx.accounts.delegate_duel(
            &ctx.accounts.player,
            &[DUEL_SEED, ctx.accounts.player.key().as_ref()],
            DelegateConfig { validator, ..Default::default() },
        )?;
        Ok(())
    }

    pub fn open_call(ctx: Context<PlayCall>, up: bool) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let duel = &mut ctx.accounts.duel;
        // an abandoned call counts as lost before a new one starts
        if duel.open {
            require!(now > duel.opened_at + CALL_SECONDS + SETTLE_WINDOW, MarketError::CallOpen);
            record(duel, Outcome::Loss, now);
        }
        duel.open_price = oracle::read_price(&ctx.accounts.price_feed, now)?;
        duel.close_price = 0;
        duel.feed = ctx.accounts.price_feed.key();
        duel.opened_at = now;
        duel.up = up;
        duel.open = true;
        Ok(())
    }

    pub fn settle_call(ctx: Context<PlayCall>) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let duel = &mut ctx.accounts.duel;
        require!(duel.open, MarketError::NoCall);
        require_keys_eq!(ctx.accounts.price_feed.key(), duel.feed, MarketError::UnknownFeed);
        let elapsed = now - duel.opened_at;
        require!(elapsed >= CALL_SECONDS, MarketError::TooEarly);
        let late = elapsed > CALL_SECONDS + SETTLE_WINDOW;
        duel.close_price = if late { 0 } else { oracle::read_price(&ctx.accounts.price_feed, now)? };
        let outcome = rules::judge(duel.up, duel.open_price, duel.close_price, late);
        record(duel, outcome, now);
        Ok(())
    }

    /// Writes the record back to Solana so reward bubbles can be redeemed there.
    pub fn commit_duel(ctx: Context<CommitDuel>) -> Result<()> {
        MagicIntentBundleBuilder::new(
            ctx.accounts.player.to_account_info(),
            ctx.accounts.magic_context.to_account_info(),
            ctx.accounts.magic_program.to_account_info(),
        )
        .commit(&[ctx.accounts.duel.to_account_info()])
        .build_and_invoke()?;
        Ok(())
    }
}

fn record(duel: &mut Duel, outcome: Outcome, now: i64) {
    duel.open = false;
    // a settled call is a day played: the day streak, with one free missed day a week (TM-R10)
    let s = days::touch(days::Streak { day: duel.day, streak: duel.day_streak, grace_week: duel.grace_week }, days::day_of(now));
    (duel.day, duel.day_streak, duel.grace_week) = (s.day, s.streak, s.grace_week);
    // and a call this week, for Mend the Dome (TM-R11)
    let w = days::count_call(days::WeekCalls { week: duel.week, calls: duel.week_calls }, days::day_of(now));
    (duel.week, duel.week_calls) = (w.week, w.calls);
    match outcome {
        Outcome::Win => {
            duel.wins += 1;
            duel.streak += 1;
            duel.best_streak = duel.best_streak.max(duel.streak);
        }
        Outcome::Loss => {
            duel.losses += 1;
            duel.streak = 0;
        }
        Outcome::Tie => duel.ties += 1,
    }
    // the chase: escaping earns a reward bubble; being caught takes nothing (TM-R7)
    let (gap, event) = rules::apply_gap(duel.gap, &outcome);
    duel.gap = gap;
    if event == rules::ChaseEvent::Escaped {
        duel.rewards += 1;
    }
}

/// `paid` cracks count towards the daily cap of 10 (TM-R13); the daily rent-only bubble does not.
fn request_relic(ctx: Context<OpenCache>, client_seed: u8, price: u64, paid: bool) -> Result<()> {
    let clock = Clock::get()?;
    let slot = clock.slot;
    let player = ctx.accounts.player.key();
    let hunter = &mut ctx.accounts.hunter;
    require!(
        !hunter.pending || slot > hunter.requested_slot + RETRY_SLOTS,
        MarketError::CachePending
    );
    if paid {
        let today = days::day_of(clock.unix_timestamp);
        if hunter.paid_day != today {
            hunter.paid_day = today;
            hunter.paid_today = 0;
        }
        require!(hunter.paid_today < days::PAID_CAP_PER_DAY, MarketError::DailyCap);
        hunter.paid_today += 1;
    }
    hunter.owner = player;
    hunter.serial += 1;
    hunter.pending = true;
    hunter.requested_slot = slot;
    let serial = hunter.serial;

    transfer(
        CpiContext::new(
            ctx.accounts.system_program.key(),
            Transfer { from: ctx.accounts.player.to_account_info(), to: ctx.accounts.treasury.to_account_info() },
        ),
        price,
    )?;

    let meta = |pubkey: Pubkey, is_writable: bool| SerializableAccountMeta { pubkey, is_signer: false, is_writable };
    let (asset, _) =
        Pubkey::find_program_address(&[RELIC_SEED, player.as_ref(), &serial.to_le_bytes()], &crate::ID);
    let (authority, _) = Pubkey::find_program_address(&[AUTHORITY_SEED], &crate::ID);
    let ix = create_request_scoped_randomness_ix(RequestRandomnessParams {
        payer: player,
        oracle_queue: ctx.accounts.oracle_queue.key(),
        callback_program_id: crate::ID,
        callback_discriminator: instruction::ConsumeCache::DISCRIMINATOR.to_vec(),
        caller_seed: [client_seed; 32],
        accounts_metas: Some(vec![
            meta(player, false),
            meta(ctx.accounts.hunter.key(), true),
            meta(asset, true),
            meta(ctx.accounts.treasury.key(), true),
            meta(authority, false),
            meta(anchor_lang::system_program::ID, false),
            meta(mpl_core::ID, false),
        ]),
        callback_args: Some(serial.to_le_bytes().to_vec()),
        ..Default::default()
    });
    ctx.accounts.invoke_signed_vrf(&ctx.accounts.player.to_account_info(), &ix)?;
    Ok(())
}

/// A Core asset minted by this program and currently held by `owner`.
fn require_relic(asset: &AccountInfo, owner: &Pubkey) -> Result<()> {
    require_keys_eq!(*asset.owner, mpl_core::ID, MarketError::NotARelic);
    let data = asset.try_borrow_data()?;
    // AssetV1: key (1), owner (32), update authority tag (1 = address), address (32)
    require!(data.len() >= 66 && data[0] == 1 && data[33] == 1, MarketError::NotARelic);
    let (authority, _) = Pubkey::find_program_address(&[AUTHORITY_SEED], &crate::ID);
    require!(data[1..33] == owner.to_bytes(), MarketError::NotARelic);
    require!(data[34..66] == authority.to_bytes(), MarketError::NotARelic);
    Ok(())
}

/// Moves an escrowed relic out and closes its listing. The listing rent goes to `rent_to`.
fn release<'info>(
    core: &UncheckedAccount<'info>,
    asset: &UncheckedAccount<'info>,
    listing: &Account<'info, Listing>,
    bump: u8,
    new_owner: &AccountInfo<'info>,
    payer: &AccountInfo<'info>,
) -> Result<()> {
    let key = asset.key();
    let seeds: &[&[u8]] = &[LISTING_SEED, key.as_ref(), &[bump]];
    TransferV1CpiBuilder::new(&core.to_account_info())
        .asset(&asset.to_account_info())
        .payer(payer)
        .authority(Some(&listing.to_account_info()))
        .new_owner(new_owner)
        .invoke_signed(&[seeds])?;
    Ok(())
}

#[vrf]
#[derive(Accounts)]
pub struct OpenCache<'info> {
    #[account(mut)]
    pub player: Signer<'info>,
    #[account(init_if_needed, payer = player, space = 8 + Hunter::INIT_SPACE, seeds = [HUNTER_SEED, player.key().as_ref()], bump)]
    pub hunter: Account<'info, Hunter>,
    /// CHECK: system-owned PDA that pays the rent of minted relics.
    #[account(mut, seeds = [TREASURY_SEED], bump)]
    pub treasury: UncheckedAccount<'info>,
    /// CHECK: the VRF queue on Solana (devnet or local).
    #[account(mut, constraint = oracle_queue.key() == DEFAULT_QUEUE || oracle_queue.key() == DEFAULT_TEST_QUEUE)]
    pub oracle_queue: UncheckedAccount<'info>,
    pub system_program: Program<'info, System>,
}

#[vrf_callback]
#[derive(Accounts)]
#[instruction(randomness: [u8; 32], serial: u64)]
pub struct ConsumeCache<'info> {
    /// CHECK: receives the relic; tied to `hunter` by its seeds.
    pub player: UncheckedAccount<'info>,
    #[account(mut, seeds = [HUNTER_SEED, player.key().as_ref()], bump)]
    pub hunter: Account<'info, Hunter>,
    /// CHECK: the relic address, created here by Metaplex Core.
    #[account(mut, seeds = [RELIC_SEED, player.key().as_ref(), &serial.to_le_bytes()], bump)]
    pub asset: UncheckedAccount<'info>,
    /// CHECK: pays the relic rent.
    #[account(mut, seeds = [TREASURY_SEED], bump)]
    pub treasury: UncheckedAccount<'info>,
    /// CHECK: update authority of relics.
    #[account(seeds = [AUTHORITY_SEED], bump)]
    pub authority: UncheckedAccount<'info>,
    pub system_program: Program<'info, System>,
    /// CHECK: Metaplex Core.
    #[account(address = mpl_core::ID)]
    pub mpl_core_program: UncheckedAccount<'info>,
}

#[derive(Accounts)]
pub struct ListRelic<'info> {
    #[account(mut)]
    pub seller: Signer<'info>,
    /// CHECK: verified as one of our relics, held by the seller.
    #[account(mut)]
    pub asset: UncheckedAccount<'info>,
    #[account(init, payer = seller, space = 8 + Listing::INIT_SPACE, seeds = [LISTING_SEED, asset.key().as_ref()], bump)]
    pub listing: Account<'info, Listing>,
    pub system_program: Program<'info, System>,
    /// CHECK: Metaplex Core.
    #[account(address = mpl_core::ID)]
    pub mpl_core_program: UncheckedAccount<'info>,
}

#[derive(Accounts)]
pub struct CancelListing<'info> {
    #[account(mut)]
    pub seller: Signer<'info>,
    /// CHECK: pinned by the listing.
    #[account(mut, address = listing.asset)]
    pub asset: UncheckedAccount<'info>,
    #[account(mut, close = seller, has_one = seller, seeds = [LISTING_SEED, asset.key().as_ref()], bump)]
    pub listing: Account<'info, Listing>,
    pub system_program: Program<'info, System>,
    /// CHECK: Metaplex Core.
    #[account(address = mpl_core::ID)]
    pub mpl_core_program: UncheckedAccount<'info>,
}

#[derive(Accounts)]
pub struct BuyRelic<'info> {
    #[account(mut)]
    pub buyer: Signer<'info>,
    /// CHECK: pinned by the listing.
    #[account(mut, address = listing.seller)]
    pub seller: UncheckedAccount<'info>,
    /// CHECK: pinned by the listing.
    #[account(mut, address = listing.asset)]
    pub asset: UncheckedAccount<'info>,
    #[account(mut, close = seller, seeds = [LISTING_SEED, asset.key().as_ref()], bump)]
    pub listing: Account<'info, Listing>,
    pub system_program: Program<'info, System>,
    /// CHECK: Metaplex Core.
    #[account(address = mpl_core::ID)]
    pub mpl_core_program: UncheckedAccount<'info>,
}

#[derive(Accounts)]
pub struct InitDuel<'info> {
    #[account(mut)]
    pub player: Signer<'info>,
    #[account(init, payer = player, space = 8 + Duel::INIT_SPACE, seeds = [DUEL_SEED, player.key().as_ref()], bump)]
    pub duel: Account<'info, Duel>,
    pub system_program: Program<'info, System>,
}

#[delegate]
#[derive(Accounts)]
pub struct DelegateDuel<'info> {
    #[account(mut)]
    pub player: Signer<'info>,
    /// CHECK: the player's duel, handed to the rollup.
    #[account(mut, del, seeds = [DUEL_SEED, player.key().as_ref()], bump)]
    pub duel: UncheckedAccount<'info>,
}

/// Runs inside the rollup, where the player pays no fee and is not writable.
#[derive(Accounts)]
pub struct PlayCall<'info> {
    pub player: Signer<'info>,
    #[account(mut, seeds = [DUEL_SEED, player.key().as_ref()], bump)]
    pub duel: Account<'info, Duel>,
    /// CHECK: address, owner, price and age are checked in `oracle::read_price`.
    pub price_feed: UncheckedAccount<'info>,
}

#[commit]
#[derive(Accounts)]
pub struct CommitDuel<'info> {
    #[account(mut)]
    pub player: Signer<'info>,
    #[account(mut, seeds = [DUEL_SEED, player.key().as_ref()], bump)]
    pub duel: Account<'info, Duel>,
}

#[error_code]
pub enum MarketError {
    #[msg("A Time Cache is already opening")]
    CachePending,
    #[msg("No Time Cache is waiting for this result")]
    NothingPending,
    #[msg("No reward bubble to redeem")]
    NoReward,
    #[msg("That is not a CHAGY relic you hold")]
    NotARelic,
    #[msg("Bad price")]
    BadPrice,
    #[msg("Not a supported price feed")]
    UnknownFeed,
    #[msg("The price is stale")]
    StalePrice,
    #[msg("A call is already open")]
    CallOpen,
    #[msg("No call is open")]
    NoCall,
    #[msg("The call has not run its time")]
    TooEarly,
    #[msg("The daily bubble was already used today")]
    DailyUsed,
    #[msg("The daily limit of paid bubbles is reached")]
    DailyCap,
    #[msg("The fragment bubble was already used today")]
    FragmentUsed,
}
