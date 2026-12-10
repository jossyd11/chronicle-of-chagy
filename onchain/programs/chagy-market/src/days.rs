//! UTC days, the day streak with its free missed day, and the daily limits. Pure.
//! Mirrored in `src/core/market/days.ts`; `tests/days.rs` writes the vectors the TypeScript replays.

pub const SECONDS_PER_DAY: i64 = 86_400;
/// Paid cracks per player per UTC day (TM-R13).
pub const PAID_CAP_PER_DAY: u8 = 10;

/// Day number since the Unix epoch, in UTC.
pub fn day_of(unix_timestamp: i64) -> u32 {
    (unix_timestamp.max(0) / SECONDS_PER_DAY) as u32
}

/// Week number, Monday first: day 0 (1 Jan 1970) was a Thursday.
pub fn week_of(day: u32) -> u32 {
    (day + 3) / 7
}

/// What the Duel remembers of the player's days.
#[derive(Debug, PartialEq, Eq, Clone, Copy)]
pub struct Streak {
    /// The last day with a settled call. 0 means none yet.
    pub day: u32,
    pub streak: u16,
    /// The week in which the free missed day was last used. 0 means never.
    pub grace_week: u32,
}

/// A call settled on `today`. The streak grows by one for each new day. One missed day a week is free:
/// missing exactly one day keeps the streak if that week's free day is unused, otherwise it starts over at 1.
pub fn touch(s: Streak, today: u32) -> Streak {
    if s.day == 0 {
        return Streak { day: today, streak: 1, ..s };
    }
    if today <= s.day {
        return s; // the same day again, or a clock that went backwards
    }
    match today - s.day {
        1 => Streak { day: today, streak: s.streak.saturating_add(1), ..s },
        2 => {
            let missed_week = week_of(today - 1);
            if s.grace_week != missed_week {
                Streak { day: today, streak: s.streak.saturating_add(1), grace_week: missed_week }
            } else {
                Streak { day: today, streak: 1, ..s }
            }
        }
        _ => Streak { day: today, streak: 1, ..s },
    }
}

/// A player's settled calls in one week, for Mend the Dome (TM-R11).
#[derive(Debug, PartialEq, Eq, Clone, Copy)]
pub struct WeekCalls {
    pub week: u32,
    pub calls: u32,
}

/// One more settled call on `today`: the count restarts when the week changes (Monday 00:00 UTC).
pub fn count_call(w: WeekCalls, today: u32) -> WeekCalls {
    let this = week_of(today);
    if w.week == this {
        WeekCalls { week: this, calls: w.calls.saturating_add(1) }
    } else {
        WeekCalls { week: this, calls: 1 }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    // 2024-01-01 was a Monday: day 19723.
    const MONDAY: u32 = 19_723;

    #[test]
    fn days_and_weeks_turn_over_at_utc_midnight_and_monday() {
        assert_eq!(day_of(0), 0);
        assert_eq!(day_of(86_399), 0);
        assert_eq!(day_of(86_400), 1);
        assert_eq!(day_of(-5), 0);
        assert_eq!(week_of(MONDAY), week_of(MONDAY + 6));
        assert_eq!(week_of(MONDAY + 7), week_of(MONDAY) + 1);
        assert_eq!(week_of(MONDAY - 1), week_of(MONDAY) - 1);
    }

    #[test]
    fn streak_grows_by_day_and_one_missed_day_a_week_is_free() {
        let start = Streak { day: 0, streak: 0, grace_week: 0 };
        let a = touch(start, MONDAY);
        assert_eq!((a.streak, a.day), (1, MONDAY));
        assert_eq!(touch(a, MONDAY).streak, 1);
        let b = touch(a, MONDAY + 1);
        assert_eq!(b.streak, 2);
        // miss Wednesday, play Thursday: free
        let c = touch(b, MONDAY + 3);
        assert_eq!(c.streak, 3);
        assert_eq!(c.grace_week, week_of(MONDAY + 2));
        // miss Saturday in the same week: not free any more
        let d = touch(c, MONDAY + 4);
        let e = touch(d, MONDAY + 6);
        assert_eq!(e.streak, 1);
        // two missed days always break it
        assert_eq!(touch(b, MONDAY + 4).streak, 1);
    }

    #[test]
    fn calls_are_counted_per_week_and_start_again_on_monday() {
        let mut w = WeekCalls { week: 0, calls: 0 };
        for _ in 0..3 {
            w = count_call(w, MONDAY + 6); // Sunday
        }
        assert_eq!((w.week, w.calls), (week_of(MONDAY), 3));
        w = count_call(w, MONDAY + 7); // Monday 00:00 UTC: a new week
        assert_eq!((w.week, w.calls), (week_of(MONDAY) + 1, 1));
        w = count_call(w, MONDAY + 7);
        assert_eq!(w.calls, 2);
    }

    #[test]
    fn the_free_day_comes_back_in_a_new_week() {
        let mut s = touch(Streak { day: 0, streak: 0, grace_week: 0 }, MONDAY);
        s = touch(s, MONDAY + 2); // miss Tuesday: free
        assert_eq!(s.streak, 2);
        s = touch(s, MONDAY + 7); // a week on, with a break of several days: starts over
        assert_eq!(s.streak, 1);
        s = touch(s, MONDAY + 9); // miss Wednesday of the next week: free again
        assert_eq!(s.streak, 2);
    }
}
