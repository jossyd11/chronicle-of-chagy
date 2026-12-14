//! YAWA ZONE on Solana: the RIFT ORACLE (docs/proposals/MAGICBLOCK_INTEGRATION.md, M1).
//!
//! Each Daily Challenge world is drawn by MagicBlock's verifiable randomness (VRF): the studio's
//! rift authority requests the draw for a day up to three days ahead, MagicBlock's oracle answers
//! with a proof the VRF program checks, and the callback stores the 32 random bytes in that day's
//! account. A day is drawn once and can never be changed, so nobody, the studio included, chose
//! the world. The game turns the bytes into its seed (`src/core/social/dailySeed.ts`).
//!
//! The program holds no funds. Its only signer is the rift authority set by the upgrade authority.

use anchor_lang::prelude::*;
use ephemeral_rollups_sdk::anchor::{vrf, vrf_callback};
use ephemeral_rollups_sdk::vrf::{
    self,
    consts::program_identity_pubkey,
    instructions::{create_request_randomness_ix_const, RequestRandomnessParams},
    types::SerializableAccountMeta,
};

declare_id!("3czGc4RuKEviFKwxHLjNcS4wBUNwvgoajpjnjsLM68j4");

/// The identity PDA this program signs randomness requests with, derived at compile time.
const PROGRAM_IDENTITY: Pubkey = program_identity_pubkey(&crate::ID);

pub const CONFIG_SEED: &[u8] = b"config";
pub const DAY_SEED: &[u8] = b"day";
const SECONDS_PER_DAY: i64 = 86_400;
/// A day can be drawn from this many days before it (phones cache two days ahead).
pub const MAX_DAYS_AHEAD: u32 = 3;
/// An unanswered request can be purged after about 120 s; retry only after that.
pub const RETRY_AFTER_SECONDS: i64 = 150;

pub const STATUS_PENDING: u8 = 1;
pub const STATUS_DRAWN: u8 = 2;

#[program]
pub mod yawa_rift {
    use super::*;

    /// Once, by the program's upgrade authority: who may request draws.
    pub fn initialize(ctx: Context<Initialize>, authority: Pubkey) -> Result<()> {
        let c = &mut ctx.accounts.config;
        c.authority = authority;
        c.bump = ctx.bumps.config;
        msg!("rift authority {}", authority);
        Ok(())
    }

    /// The current authority hands over to a new key (key rotation).
    pub fn set_authority(ctx: Context<SetAuthority>, authority: Pubkey) -> Result<()> {
        ctx.accounts.config.authority = authority;
        msg!("rift authority {}", authority);
        Ok(())
    }

    /// Ask the oracle to draw `day` (days since 1970-01-01 UTC). Today up to MAX_DAYS_AHEAD.
    pub fn request_day(ctx: Context<RequestDay>, day: u32) -> Result<()> {
        let clock = Clock::get()?;
        let today = (clock.unix_timestamp / SECONDS_PER_DAY) as u32;
        require!(day >= today && day <= today + MAX_DAYS_AHEAD, RiftError::DayOutOfRange);

        let d = &mut ctx.accounts.rift_day;
        require!(d.status != STATUS_DRAWN, RiftError::AlreadyDrawn);
        if d.status == STATUS_PENDING {
            require!(clock.unix_timestamp - d.requested_at >= RETRY_AFTER_SECONDS, RiftError::StillPending);
        }
        d.day = day;
        d.status = STATUS_PENDING;
        d.attempt = d.attempt.wrapping_add(1);
        d.requested_at = clock.unix_timestamp;
        d.bump = ctx.bumps.rift_day;
        let attempt = d.attempt;

        // the seed only has to be unique per request; the oracle's proof makes the output unpredictable
        let mut caller_seed = [0u8; 32];
        caller_seed[..9].copy_from_slice(b"YAWA-RIFT");
        caller_seed[9..13].copy_from_slice(&day.to_le_bytes());
        caller_seed[13] = attempt;
        caller_seed[14..22].copy_from_slice(&clock.slot.to_le_bytes());

        let mut args = day.to_le_bytes().to_vec();
        args.push(attempt);
        let params = RequestRandomnessParams {
            payer: ctx.accounts.authority.key(),
            oracle_queue: ctx.accounts.oracle_queue.key(),
            callback_program_id: ID,
            callback_discriminator: instruction::CallbackDay::DISCRIMINATOR.to_vec(),
            caller_seed,
            accounts_metas: Some(vec![SerializableAccountMeta {
                pubkey: ctx.accounts.rift_day.key(),
                is_signer: false,
                is_writable: true,
            }]),
            callback_args: Some(args),
            ..Default::default()
        };
        let ix = create_request_randomness_ix_const(params, PROGRAM_IDENTITY);
        ctx.accounts.invoke_signed_vrf(&ctx.accounts.authority.to_account_info(), &ix)?;
        msg!("rift day {} requested (attempt {})", day, attempt);
        Ok(())
    }

    /// The oracle's answer (only the VRF program can sign it). Stale or repeated answers are refused.
    pub fn callback_day(ctx: Context<CallbackDay>, randomness: [u8; 32], day: u32, attempt: u8) -> Result<()> {
        let d = &mut ctx.accounts.rift_day;
        require!(d.status == STATUS_PENDING, RiftError::NotPending);
        require!(d.day == day && d.attempt == attempt, RiftError::StaleAnswer);
        let clock = Clock::get()?;
        d.randomness = randomness;
        d.status = STATUS_DRAWN;
        d.drawn_at = clock.unix_timestamp;
        d.drawn_slot = clock.slot;
        msg!("rift day {} drawn", day);
        Ok(())
    }
}

#[derive(Accounts)]
pub struct Initialize<'info> {
    #[account(mut)]
    pub payer: Signer<'info>,
    #[account(init, payer = payer, space = 8 + RiftConfig::INIT_SPACE, seeds = [CONFIG_SEED], bump)]
    pub config: Account<'info, RiftConfig>,
    /// Only the upgrade authority may initialize (no one can front-run the setup).
    #[account(constraint = program.programdata_address()? == Some(program_data.key()) @ RiftError::NotUpgradeAuthority)]
    pub program: Program<'info, crate::program::YawaRift>,
    #[account(constraint = program_data.upgrade_authority_address == Some(payer.key()) @ RiftError::NotUpgradeAuthority)]
    pub program_data: Account<'info, ProgramData>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct SetAuthority<'info> {
    pub authority: Signer<'info>,
    #[account(mut, seeds = [CONFIG_SEED], bump = config.bump, has_one = authority @ RiftError::NotAuthority)]
    pub config: Account<'info, RiftConfig>,
}

#[vrf]
#[derive(Accounts)]
#[instruction(day: u32)]
pub struct RequestDay<'info> {
    #[account(mut)]
    pub authority: Signer<'info>,
    #[account(seeds = [CONFIG_SEED], bump = config.bump, has_one = authority @ RiftError::NotAuthority)]
    pub config: Account<'info, RiftConfig>,
    #[account(init_if_needed, payer = authority, space = 8 + RiftDay::INIT_SPACE, seeds = [DAY_SEED, &day.to_le_bytes()], bump)]
    pub rift_day: Account<'info, RiftDay>,
    /// CHECK: one of MagicBlock's oracle queues (base layer; mainnet and devnet share it)
    #[account(mut, constraint = oracle_queue.key() == vrf::consts::DEFAULT_QUEUE || oracle_queue.key() == vrf::consts::DEFAULT_TEST_QUEUE @ RiftError::BadQueue)]
    pub oracle_queue: UncheckedAccount<'info>,
    pub system_program: Program<'info, System>,
}

/// Kept small: a callback has a tight compute budget, so the day is checked by its fields, not by
/// re-deriving its address.
#[vrf_callback]
#[derive(Accounts)]
pub struct CallbackDay<'info> {
    #[account(mut)]
    pub rift_day: Account<'info, RiftDay>,
}

#[account]
#[derive(InitSpace)]
pub struct RiftConfig {
    pub authority: Pubkey,
    pub bump: u8,
}

#[account]
#[derive(InitSpace)]
pub struct RiftDay {
    /// Days since 1970-01-01 UTC.
    pub day: u32,
    /// 0 new, 1 pending, 2 drawn (final).
    pub status: u8,
    pub attempt: u8,
    pub randomness: [u8; 32],
    pub requested_at: i64,
    pub drawn_at: i64,
    pub drawn_slot: u64,
    pub bump: u8,
}

#[error_code]
pub enum RiftError {
    #[msg("Only the program's upgrade authority can initialize")]
    NotUpgradeAuthority,
    #[msg("Not the rift authority")]
    NotAuthority,
    #[msg("A day can be drawn from today to three days ahead")]
    DayOutOfRange,
    #[msg("This day is already drawn")]
    AlreadyDrawn,
    #[msg("A request for this day is still pending")]
    StillPending,
    #[msg("No request is pending for this day")]
    NotPending,
    #[msg("The answer is for an older request")]
    StaleAnswer,
    #[msg("Not a MagicBlock oracle queue")]
    BadQueue,
}
