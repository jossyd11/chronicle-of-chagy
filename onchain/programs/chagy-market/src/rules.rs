//! Pure game rules: what a cache rolls and how a call is judged.

pub const KINDS: [(&str, &str); 6] = [
    ("echo", "Echo Lens"),
    ("dilation", "Dilation Core"),
    ("overclock", "Overclock Coil"),
    ("aegis", "Aegis Plate"),
    ("slipstream", "Slipstream Fin"),
    ("nova", "Nova Shard"),
];

/// (slug, name, chance in percent)
pub const RARITIES: [(&str, &str, u8); 4] = [
    ("common", "Common", 60),
    ("rare", "Rare", 28),
    ("epic", "Epic", 10),
    ("legendary", "Legendary", 2),
];

/// Returns (kind index, rarity index) from the VRF bytes.
pub fn roll(randomness: &[u8; 32]) -> (usize, usize) {
    let word = |i: usize| u64::from_le_bytes(randomness[i..i + 8].try_into().unwrap());
    let kind = (word(0) % KINDS.len() as u64) as usize;
    let mut ticket = (word(8) % 100) as u8;
    for (i, (_, _, chance)) in RARITIES.iter().enumerate() {
        if ticket < *chance {
            return (kind, i);
        }
        ticket -= chance;
    }
    (kind, 0)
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
            seen[roll(&r).1] += 1;
        }
        assert_eq!(seen, [60, 28, 10, 2]);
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
