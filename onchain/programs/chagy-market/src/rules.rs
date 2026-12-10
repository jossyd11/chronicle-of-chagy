//! Pure game rules: what a bubble rolls and how a call is judged.

/// (slug, name, chance in percent)
pub const RARITIES: [(&str, &str, u8); 4] = [
    ("common", "Common", 60),
    ("rare", "Rare", 28),
    ("epic", "Epic", 10),
    ("legendary", "Legendary", 2),
];

fn word(randomness: &[u8; 32], i: usize) -> u64 {
    u64::from_le_bytes(randomness[i..i + 8].try_into().unwrap())
}

/// Rarity index from the VRF bytes: bytes 8..16 pick a ticket from 0 to 99.
fn rarity_for(randomness: &[u8; 32]) -> usize {
    let mut ticket = (word(randomness, 8) % 100) as u8;
    for (i, (_, _, chance)) in RARITIES.iter().enumerate() {
        if ticket < *chance {
            return i;
        }
        ticket -= chance;
    }
    0
}

/// A Memory. `set` is empty for the Legendary, which sits outside the three sets.
pub struct Memory {
    pub set: &'static str,
    pub slug: &'static str,
    pub name: &'static str,
    /// Index into `RARITIES`.
    pub rarity: usize,
}

impl Memory {
    /// Metadata file stem under `relics/`: `<set>-<slug>`, or just `<slug>` outside the sets.
    pub fn file(&self) -> String {
        if self.set.is_empty() { self.slug.to_string() } else { format!("{}-{}", self.set, self.slug) }
    }
}

const fn m(set: &'static str, slug: &'static str, name: &'static str, rarity: usize) -> Memory {
    Memory { set, slug, name, rarity }
}

/// The 19 Memories. Same order as `src/core/market/memories.ts`; `tests/memories.rs` checks the two agree.
pub const MEMORIES: [Memory; 19] = [
    m("lab", "the-reassembled-glass", "The Reassembled Glass", 0),
    m("lab", "eleven-seconds", "Eleven Seconds", 0),
    m("lab", "the-hairline-crack", "The Hairline Crack", 0),
    m("lab", "the-prototype-lens", "The Prototype Lens", 1),
    m("lab", "lab-ablaze", "Lab Ablaze", 1),
    m("lab", "maru-arrives", "MARU Arrives", 2),
    m("singularity", "bad-spa", "Bad Spa", 0),
    m("singularity", "day-one", "Day One", 0),
    m("singularity", "the-neural-port", "The Neural Port", 0),
    m("singularity", "the-reinforced-frame", "The Reinforced Frame", 1),
    m("singularity", "the-open-cage", "The Open Cage", 1),
    m("singularity", "prime", "Prime", 2),
    m("garage", "christmas-eve", "Christmas Eve", 0),
    m("garage", "the-switch", "The Switch", 0),
    m("garage", "what-was-in-the-garage", "What Was In The Garage", 0),
    m("garage", "stasis-shield", "Stasis Shield", 1),
    m("garage", "mid-detonation", "Mid-Detonation", 1),
    m("garage", "the-thaw", "The Thaw", 2),
    m("", "the-knot", "The Knot", 3),
];

/// After this many Commons in a row the next bubble is Rare or better (TM-R3).
pub const PITY_AFTER: u8 = 20;

/// Picks a Memory of `rarity` with bytes 0..8, uniformly.
fn pick_in(rarity: usize, randomness: &[u8; 32]) -> usize {
    let pool = MEMORIES.iter().filter(|m| m.rarity == rarity).count() as u64;
    let pick = (word(randomness, 0) % pool) as usize;
    MEMORIES.iter().enumerate().filter(|(_, m)| m.rarity == rarity).nth(pick).map(|(i, _)| i).unwrap()
}

/// Rarity first, then one Memory of that rarity, uniformly. Returns an index into `MEMORIES`.
/// Bytes 8..16 pick the rarity, bytes 0..8 pick within it.
pub fn roll_memory(randomness: &[u8; 32]) -> usize {
    pick_in(rarity_for(randomness), randomness)
}

/// The same roll, but after `PITY_AFTER` Commons in a row (`dry`) the rarity is Rare or better:
/// the ticket is spread over the Rare, Epic and Legendary chances (28, 10, 2).
pub fn roll_memory_pity(randomness: &[u8; 32], dry: u8) -> usize {
    if dry < PITY_AFTER {
        return roll_memory(randomness);
    }
    let total: u64 = RARITIES[1..].iter().map(|r| r.2 as u64).sum();
    let mut ticket = word(randomness, 8) % total;
    for (i, (_, _, chance)) in RARITIES.iter().enumerate().skip(1) {
        if ticket < *chance as u64 {
            return pick_in(i, randomness);
        }
        ticket -= *chance as u64;
    }
    pick_in(1, randomness)
}

/// The Commons-in-a-row counter after a crack of `rarity`.
pub fn next_dry(dry: u8, rarity: usize) -> u8 {
    if rarity == 0 {
        dry.saturating_add(1)
    } else {
        0
    }
}

/// The gap between CHAGY and MARU runs from 0 to 100 and starts at 50 (TM-R6).
pub const GAP_START: u8 = 50;
pub const GAP_MAX: u8 = 100;
pub const GAP_STEP: u8 = 10;

/// What a call did to the chase.
#[derive(Debug, PartialEq, Eq, Clone, Copy)]
pub enum ChaseEvent {
    None,
    /// The gap reached 100: one reward bubble, and the gap resets to 50.
    Escaped,
    /// The gap reached 0: MARU caught CHAGY. The gap resets to 50 and nothing else is taken (TM-R7).
    Caught,
}

/// A won call adds a step, a lost call takes one, a tie changes nothing. There is no stake anywhere.
pub fn apply_gap(gap: u8, outcome: &Outcome) -> (u8, ChaseEvent) {
    let next = match outcome {
        Outcome::Win => gap.saturating_add(GAP_STEP).min(GAP_MAX),
        Outcome::Loss => gap.saturating_sub(GAP_STEP),
        Outcome::Tie => gap.min(GAP_MAX),
    };
    match (outcome, next) {
        (Outcome::Win, GAP_MAX) => (GAP_START, ChaseEvent::Escaped),
        (Outcome::Loss, 0) => (GAP_START, ChaseEvent::Caught),
        _ => (next, ChaseEvent::None),
    }
}

#[derive(Debug, PartialEq, Eq)]
pub enum Outcome {
    Win,
    Loss,
    Tie,
}

/// A call settled after its window is a loss, so a losing call cannot be left to expire.
pub fn judge(up: bool, open: i64, close: i64, late: bool) -> Outcome {
    if late {
        Outcome::Loss
    } else if close == open {
        Outcome::Tie
    } else if (close > open) == up {
        Outcome::Win
    } else {
        Outcome::Loss
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rarity_odds_add_up() {
        assert_eq!(RARITIES.iter().map(|r| r.2 as u32).sum::<u32>(), 100);
        let mut seen = [0u32; 4];
        for ticket in 0u64..100 {
            let mut r = [0u8; 32];
            r[8..16].copy_from_slice(&ticket.to_le_bytes());
            seen[rarity_for(&r)] += 1;
        }
        assert_eq!(seen, [60, 28, 10, 2]);
    }

    fn bytes(memory_word: u64, ticket: u64) -> [u8; 32] {
        let mut r = [0u8; 32];
        r[..8].copy_from_slice(&memory_word.to_le_bytes());
        r[8..16].copy_from_slice(&ticket.to_le_bytes());
        r
    }

    #[test]
    fn memories_cover_the_sets() {
        let count = |rarity: usize| MEMORIES.iter().filter(|m| m.rarity == rarity).count();
        assert_eq!([count(0), count(1), count(2), count(3)], [9, 6, 3, 1]);
        assert_eq!(MEMORIES.iter().filter(|m| m.set.is_empty()).count(), 1);
        let mut files: Vec<String> = MEMORIES.iter().map(|m| m.file()).collect();
        files.sort();
        files.dedup();
        assert_eq!(files.len(), MEMORIES.len());
    }

    #[test]
    fn memory_roll_is_rarity_then_uniform() {
        // 18 words is a multiple of every pool size, so each Memory of a rarity is hit equally often.
        let mut hits = [0u32; 19];
        for ticket in 0..100 {
            for w in 0..18 {
                hits[roll_memory(&bytes(w, ticket))] += 1;
            }
        }
        for (i, memory) in MEMORIES.iter().enumerate() {
            let pool = MEMORIES.iter().filter(|o| o.rarity == memory.rarity).count() as u32;
            assert_eq!(hits[i], RARITIES[memory.rarity].2 as u32 * 18 / pool, "{}", memory.name);
        }
    }

    #[test]
    fn pity_guarantees_rare_or_better_after_twenty_commons() {
        // every ticket, every pick: below the threshold the roll is unchanged, at it the rarity is never Common
        for ticket in 0..100u64 {
            for w in 0..18u64 {
                let r = bytes(w, ticket);
                assert_eq!(roll_memory_pity(&r, PITY_AFTER - 1), roll_memory(&r));
                assert!(MEMORIES[roll_memory_pity(&r, PITY_AFTER)].rarity >= 1, "ticket {ticket}");
            }
        }
        // all three better rarities stay reachable, in the 28/10/2 proportion
        let mut seen = [0u32; 4];
        for ticket in 0..40u64 {
            seen[MEMORIES[roll_memory_pity(&bytes(0, ticket), 200)].rarity] += 1;
        }
        assert_eq!(seen, [0, 28, 10, 2]);
        assert_eq!((next_dry(19, 0), next_dry(20, 0), next_dry(255, 0), next_dry(7, 1), next_dry(7, 3)), (20, 21, 255, 0, 0));
    }

    #[test]
    fn gap_moves_by_ten_and_resets_at_the_ends() {
        assert_eq!(apply_gap(50, &Outcome::Win), (60, ChaseEvent::None));
        assert_eq!(apply_gap(50, &Outcome::Loss), (40, ChaseEvent::None));
        assert_eq!(apply_gap(50, &Outcome::Tie), (50, ChaseEvent::None));
        assert_eq!(apply_gap(90, &Outcome::Win), (50, ChaseEvent::Escaped));
        assert_eq!(apply_gap(10, &Outcome::Loss), (50, ChaseEvent::Caught));
        // a tie never ends the chase, even at the edge of the range
        assert_eq!(apply_gap(0, &Outcome::Tie), (0, ChaseEvent::None));
        assert_eq!(apply_gap(100, &Outcome::Tie), (100, ChaseEvent::None));
        // five net wins in a row from the start escape; five net losses are caught
        let run = |outcome: Outcome| (0..5).fold((GAP_START, ChaseEvent::None), |(g, _), _| apply_gap(g, &outcome));
        assert_eq!(run(Outcome::Win).1, ChaseEvent::Escaped);
        assert_eq!(run(Outcome::Loss).1, ChaseEvent::Caught);
    }

    #[test]
    fn judging() {
        assert_eq!(judge(true, 10, 11, false), Outcome::Win);
        assert_eq!(judge(false, 10, 11, false), Outcome::Loss);
        assert_eq!(judge(false, 10, 9, false), Outcome::Win);
        assert_eq!(judge(true, 10, 10, false), Outcome::Tie);
        assert_eq!(judge(true, 10, 11, true), Outcome::Loss);
    }
}
