//! V8's `Array.prototype.sort` (TimSort, third_party/v8/builtins/array-timsort.tq). A comparator that never answers 0
//! (`a.at < b.at ? 1 : -1`) leaves an order that depends on every comparison made: so the same ones are made.
//! V8 asks only whether the comparator is below 0, so a comparator here is `less(a, b)`.

const MIN_GALLOP: usize = 7;

/// `a[to] = a[from]`
fn mv(a: &mut [usize], to: usize, from: usize) {
    let v = get(a, from);
    put(a, to, v);
}

struct Sort<'a> {
    a: Vec<usize>,
    less: &'a dyn Fn(usize, usize) -> bool,
    /// (base, length) of the runs waiting to be merged
    runs: Vec<(usize, usize)>,
    min_gallop: usize,
}

fn get(a: &[usize], i: usize) -> usize {
    a.get(i).copied().unwrap_or(0)
}

fn put(a: &mut [usize], i: usize, v: usize) {
    if let Some(slot) = a.get_mut(i) {
        *slot = v;
    }
}

impl Sort<'_> {
    /// `less(a[i], a[j])`
    fn lt(&self, x: usize, y: usize) -> bool {
        (self.less)(x, y)
    }

    fn run_length(&mut self, low: usize, high: usize) -> usize {
        if low + 1 >= high {
            return 1;
        }
        let mut length = 2;
        let descending = self.lt(get(&self.a, low + 1), get(&self.a, low));
        let mut previous = get(&self.a, low + 1);
        for i in low + 2..high {
            let current = get(&self.a, i);
            if self.lt(current, previous) != descending {
                break;
            }
            previous = current;
            length += 1;
        }
        if descending {
            if let Some(run) = self.a.get_mut(low..low + length) {
                run.reverse();
            }
        }
        length
    }

    /// `[low, start)` is sorted: the rest up to `high` is inserted into it.
    fn insert(&mut self, low: usize, start: usize, high: usize) {
        let from = if low == start { start + 1 } else { start };
        for at in from..high {
            let pivot = get(&self.a, at);
            let (mut left, mut right) = (low, at);
            while left < right {
                let mid = left + ((right - left) >> 1);
                if self.lt(pivot, get(&self.a, mid)) {
                    right = mid;
                } else {
                    left = mid + 1;
                }
            }
            if let Some(run) = self.a.get_mut(left..at + 1) {
                run.rotate_right(1); // no panic: left <= at, so the slice holds one at least
            }
        }
    }

    /// Where `key` goes in the sorted `list[base..base + length]`, before its equals; the search starts at `hint`.
    fn gallop_left(&self, list: &[usize], key: usize, base: usize, length: usize, hint: usize) -> usize {
        let at = |i: isize| get(list, (base as isize + i).max(0) as usize);
        let (hint, length) = (hint as isize, length as isize);
        let (mut last, mut offset) = (0isize, 1isize);
        if self.lt(at(hint), key) {
            let max = length - hint;
            while offset < max {
                if !self.lt(at(hint + offset), key) {
                    break;
                }
                last = offset;
                offset = (offset << 1) + 1;
            }
            offset = offset.min(max);
            last += hint;
            offset += hint;
        } else {
            let max = hint + 1;
            while offset < max {
                if self.lt(at(hint - offset), key) {
                    break;
                }
                last = offset;
                offset = (offset << 1) + 1;
            }
            offset = offset.min(max);
            let t = last;
            last = hint - offset;
            offset = hint - t;
        }
        last += 1;
        while last < offset {
            let mid = last + ((offset - last) >> 1);
            if self.lt(at(mid), key) {
                last = mid + 1;
            } else {
                offset = mid;
            }
        }
        offset.max(0) as usize
    }

    /// The same, after its equals.
    fn gallop_right(&self, list: &[usize], key: usize, base: usize, length: usize, hint: usize) -> usize {
        let at = |i: isize| get(list, (base as isize + i).max(0) as usize);
        let (hint, length) = (hint as isize, length as isize);
        let (mut last, mut offset) = (0isize, 1isize);
        if self.lt(key, at(hint)) {
            let max = hint + 1;
            while offset < max {
                if !self.lt(key, at(hint - offset)) {
                    break;
                }
                last = offset;
                offset = (offset << 1) + 1;
            }
            offset = offset.min(max);
            let t = last;
            last = hint - offset;
            offset = hint - t;
        } else {
            let max = length - hint;
            while offset < max {
                if self.lt(key, at(hint + offset)) {
                    break;
                }
                last = offset;
                offset = (offset << 1) + 1;
            }
            offset = offset.min(max);
            last += hint;
            offset += hint;
        }
        last += 1;
        while last < offset {
            let mid = last + ((offset - last) >> 1);
            if self.lt(key, at(mid)) {
                offset = mid;
            } else {
                last = mid + 1;
            }
        }
        offset.max(0) as usize
    }

    fn copy(from: &[usize], at: usize, to: &mut [usize], dest: usize, n: usize) {
        for i in 0..n {
            put(to, dest + i, get(from, at + i));
        }
    }

    /// Runs `i` and `i + 1` become one.
    fn merge_at(&mut self, i: usize) {
        let (Some(&(mut a, mut na)), Some(&(b, mut nb))) = (self.runs.get(i), self.runs.get(i + 1)) else { return };
        if let Some(run) = self.runs.get_mut(i) {
            *run = (a, na + nb);
        }
        if i + 1 < self.runs.len() {
            self.runs.remove(i + 1); // no panic: the line above
        }
        // what of the first run is already in place, and what of the second
        let k = self.gallop_right(&self.a, get(&self.a, b), a, na, 0);
        a += k;
        na -= k.min(na);
        if na == 0 {
            return;
        }
        nb = self.gallop_left(&self.a, get(&self.a, a + na - 1), b, nb, nb.saturating_sub(1));
        if nb == 0 {
            return;
        }
        if na <= nb {
            self.merge_low(a, na, b, nb);
        } else {
            self.merge_high(a, na, b, nb);
        }
    }

    fn merge_low(&mut self, start_a: usize, mut na: usize, start_b: usize, mut nb: usize) {
        let held: Vec<usize> = self.a.get(start_a..start_a + na).unwrap_or_default().to_vec();
        let (mut dest, mut t, mut b) = (start_a, 0, start_b);
        mv(&mut self.a, dest, b);
        dest += 1;
        b += 1;
        nb -= 1;
        let mut min_gallop = self.min_gallop;
        // the two ways out: `true` is "one element of the first run is left, it goes last"
        let last_of_a = 'merge: {
            if nb == 0 {
                break 'merge false;
            }
            if na == 1 {
                break 'merge true;
            }
            loop {
                let (mut wins_a, mut wins_b) = (0, 0);
                loop {
                    if self.lt(get(&self.a, b), get(&held, t)) {
                        mv(&mut self.a, dest, b);
                        dest += 1;
                        b += 1;
                        wins_b += 1;
                        wins_a = 0;
                        nb -= 1;
                        if nb == 0 {
                            break 'merge false;
                        }
                        if wins_b >= min_gallop {
                            break;
                        }
                    } else {
                        put(&mut self.a, dest, get(&held, t));
                        dest += 1;
                        t += 1;
                        wins_a += 1;
                        wins_b = 0;
                        na -= 1;
                        if na == 1 {
                            break 'merge true;
                        }
                        if wins_a >= min_gallop {
                            break;
                        }
                    }
                }
                min_gallop += 1;
                let mut first = true;
                while wins_a >= MIN_GALLOP || wins_b >= MIN_GALLOP || first {
                    first = false;
                    min_gallop = min_gallop.saturating_sub(1).max(1);
                    self.min_gallop = min_gallop;
                    wins_a = self.gallop_right(&held, get(&self.a, b), t, na, 0);
                    if wins_a > 0 {
                        Self::copy(&held, t, &mut self.a, dest, wins_a);
                        dest += wins_a;
                        t += wins_a;
                        na -= wins_a.min(na);
                        if na == 1 {
                            break 'merge true;
                        }
                        // a comparator that contradicts itself can take the whole run
                        if na == 0 {
                            break 'merge false;
                        }
                    }
                    mv(&mut self.a, dest, b);
                    dest += 1;
                    b += 1;
                    nb -= 1;
                    if nb == 0 {
                        break 'merge false;
                    }
                    wins_b = self.gallop_left(&self.a, get(&held, t), b, nb, 0);
                    if wins_b > 0 {
                        for i in 0..wins_b {
                            mv(&mut self.a, dest + i, b + i);
                        }
                        dest += wins_b;
                        b += wins_b;
                        nb -= wins_b.min(nb);
                        if nb == 0 {
                            break 'merge false;
                        }
                    }
                    put(&mut self.a, dest, get(&held, t));
                    dest += 1;
                    t += 1;
                    na -= 1;
                    if na == 1 {
                        break 'merge true;
                    }
                }
                min_gallop += 1;
                self.min_gallop = min_gallop;
            }
        };
        if last_of_a {
            for i in 0..nb {
                mv(&mut self.a, dest + i, b + i);
            }
            put(&mut self.a, dest + nb, get(&held, t));
        } else if na > 0 {
            Self::copy(&held, t, &mut self.a, dest, na);
        }
    }

    fn merge_high(&mut self, start_a: usize, mut na: usize, start_b: usize, mut nb: usize) {
        let held: Vec<usize> = self.a.get(start_b..start_b + nb).unwrap_or_default().to_vec();
        // cursors that may step below their run: signed
        let mut dest = (start_b + nb) as isize - 1;
        let mut t = nb as isize - 1;
        let mut a = (start_a + na) as isize - 1;
        let u = |i: isize| i.max(0) as usize;
        mv(&mut self.a, u(dest), u(a));
        dest -= 1;
        a -= 1;
        na -= 1;
        let mut min_gallop = self.min_gallop;
        // `true`: one element of the second run is left, it goes first
        let first_of_b = 'merge: {
            if na == 0 {
                break 'merge false;
            }
            if nb == 1 {
                break 'merge true;
            }
            loop {
                let (mut wins_a, mut wins_b) = (0, 0);
                loop {
                    if self.lt(get(&held, u(t)), get(&self.a, u(a))) {
                        mv(&mut self.a, u(dest), u(a));
                        dest -= 1;
                        a -= 1;
                        wins_a += 1;
                        wins_b = 0;
                        na -= 1;
                        if na == 0 {
                            break 'merge false;
                        }
                        if wins_a >= min_gallop {
                            break;
                        }
                    } else {
                        put(&mut self.a, u(dest), get(&held, u(t)));
                        dest -= 1;
                        t -= 1;
                        wins_b += 1;
                        wins_a = 0;
                        nb -= 1;
                        if nb == 1 {
                            break 'merge true;
                        }
                        if wins_b >= min_gallop {
                            break;
                        }
                    }
                }
                min_gallop += 1;
                let mut first = true;
                while wins_a >= MIN_GALLOP || wins_b >= MIN_GALLOP || first {
                    first = false;
                    min_gallop = min_gallop.saturating_sub(1).max(1);
                    self.min_gallop = min_gallop;
                    let k = self.gallop_right(&self.a, get(&held, u(t)), start_a, na, na - 1);
                    wins_a = na - k.min(na);
                    if wins_a > 0 {
                        dest -= wins_a as isize;
                        a -= wins_a as isize;
                        // backwards: the two ranges overlap
                        for i in (0..wins_a).rev() {
                            mv(&mut self.a, u(dest + 1) + i, u(a + 1) + i);
                        }
                        na -= wins_a;
                        if na == 0 {
                            break 'merge false;
                        }
                    }
                    put(&mut self.a, u(dest), get(&held, u(t)));
                    dest -= 1;
                    t -= 1;
                    nb -= 1;
                    if nb == 1 {
                        break 'merge true;
                    }
                    let k = self.gallop_left(&held, get(&self.a, u(a)), 0, nb, nb - 1);
                    wins_b = nb - k.min(nb);
                    if wins_b > 0 {
                        dest -= wins_b as isize;
                        t -= wins_b as isize;
                        Self::copy(&held, u(t + 1), &mut self.a, u(dest + 1), wins_b);
                        nb -= wins_b;
                        if nb == 1 {
                            break 'merge true;
                        }
                        if nb == 0 {
                            break 'merge false;
                        }
                    }
                    mv(&mut self.a, u(dest), u(a));
                    dest -= 1;
                    a -= 1;
                    na -= 1;
                    if na == 0 {
                        break 'merge false;
                    }
                }
                min_gallop += 1;
                self.min_gallop = min_gallop;
            }
        };
        if first_of_b {
            dest -= na as isize;
            a -= na as isize;
            for i in (0..na).rev() {
                mv(&mut self.a, u(dest + 1) + i, u(a + 1) + i);
            }
            put(&mut self.a, u(dest), get(&held, u(t)));
        } else if nb > 0 {
            Self::copy(&held, 0, &mut self.a, u(dest - (nb as isize - 1)), nb);
        }
    }

    fn length_of(&self, i: usize) -> usize {
        self.runs.get(i).map_or(0, |r| r.1)
    }

    fn collapse(&mut self) {
        let invariant = |s: &Sort, n: usize| n < 2 || s.length_of(n - 2) > s.length_of(n - 1) + s.length_of(n);
        while self.runs.len() > 1 {
            let mut n = self.runs.len() - 2;
            if !invariant(self, n + 1) || !invariant(self, n) {
                if n > 0 && self.length_of(n - 1) < self.length_of(n + 1) {
                    n -= 1;
                }
                self.merge_at(n);
            } else if self.length_of(n) <= self.length_of(n + 1) {
                self.merge_at(n);
            } else {
                break;
            }
        }
    }
}

/// The places `0..n` in the order `sort` leaves them.
pub fn order(n: usize, less: &dyn Fn(usize, usize) -> bool) -> Vec<usize> {
    let mut s = Sort { a: (0..n).collect(), less, runs: Vec::new(), min_gallop: MIN_GALLOP };
    if n < 2 {
        return s.a;
    }
    let (mut min_run, mut odd) = (n, 0);
    while min_run >= 64 {
        odd |= min_run & 1;
        min_run >>= 1;
    }
    let min_run = min_run + odd;
    let (mut low, mut left) = (0, n);
    while left != 0 {
        let mut length = s.run_length(low, low + left);
        if length < min_run {
            let forced = min_run.min(left);
            s.insert(low, low + length, low + forced); // no panic: the sort's own insertion, which asks by `get`
            length = forced;
        }
        s.runs.push((low, length));
        s.collapse();
        low += length;
        left -= length.min(left);
    }
    while s.runs.len() > 1 {
        let mut i = s.runs.len() - 2;
        if i > 0 && s.length_of(i - 1) < s.length_of(i + 1) {
            i -= 1;
        }
        s.merge_at(i);
    }
    s.a
}

/// `list.sort(cmp)`, `less(a, b)` being `cmp(a, b) < 0`.
pub fn sort<T>(list: Vec<T>, less: impl Fn(&T, &T) -> bool) -> Vec<T> {
    let order = order(list.len(), &|x, y| match (list.get(x), list.get(y)) {
        (Some(a), Some(b)) => less(a, b),
        _ => false,
    });
    let mut held: Vec<Option<T>> = list.into_iter().map(Some).collect();
    order.into_iter().filter_map(|i| held.get_mut(i).and_then(Option::take)).collect()
}
