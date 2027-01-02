//! `createHash("sha1")`, written here: names of files and of systemd units hold its first digits, and a wrong digit loses a
//! record. Checked on the published vectors (tests.rs).

/// The 40 hex digits of SHA-1.
pub fn sha1_hex(data: &[u8]) -> String {
    let mut h: [u32; 5] = [0x6745_2301, 0xefcd_ab89, 0x98ba_dcfe, 0x1032_5476, 0xc3d2_e1f0];
    let mut message = data.to_vec();
    let bits = (data.len() as u64).wrapping_mul(8);
    message.push(0x80);
    while message.len() % 64 != 56 {
        message.push(0);
    }
    message.extend_from_slice(&bits.to_be_bytes());
    for block in message.chunks_exact(64) {
        let mut w = [0u32; 80];
        for (slot, four) in w.iter_mut().zip(block.chunks_exact(4)) {
            *slot = four.iter().fold(0, |v, &b| (v << 8) | u32::from(b));
        }
        for i in 16..80 {
            let at = |back: usize| w.get(i - back).copied().unwrap_or(0);
            let v = (at(3) ^ at(8) ^ at(14) ^ at(16)).rotate_left(1); // no panic: an integer's rotation, no slice's
            if let Some(slot) = w.get_mut(i) {
                *slot = v;
            }
        }
        let [mut a, mut b, mut c, mut d, mut e] = h;
        for (i, &word) in w.iter().enumerate() {
            let (f, k) = match i {
                0..=19 => ((b & c) | (!b & d), 0x5a82_7999),
                20..=39 => (b ^ c ^ d, 0x6ed9_eba1),
                40..=59 => ((b & c) | (b & d) | (c & d), 0x8f1b_bcdc),
                _ => (b ^ c ^ d, 0xca62_c1d6),
            };
            let next = a.rotate_left(5).wrapping_add(f).wrapping_add(e).wrapping_add(k).wrapping_add(word); // no panic: an integer's rotation, no slice's
            e = d;
            d = c;
            c = b.rotate_left(30); // no panic: an integer's rotation, no slice's
            b = a;
            a = next;
        }
        for (total, v) in h.iter_mut().zip([a, b, c, d, e]) {
            *total = total.wrapping_add(v);
        }
    }
    h.iter().map(|v| format!("{v:08x}")).collect()
}
