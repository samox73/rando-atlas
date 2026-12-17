//! Decodes Gen IV party Pokémon (236-byte encrypted PKM records).
//!
//! Layout, block shuffle and XOR stream: https://projectpokemon.org/home/docs/gen-4/pkm-structure-r65/
//! and pret/pokeheartgold `include/pokemon_types_def.h`.

use serde::Serialize;

pub const SIZE: usize = 236;
const BOXED: std::ops::Range<usize> = 8..136;
const BLOCK: usize = 32;
/// Position of blocks A, B, C, D within the stored data for each shuffle value.
const ORDER: [[u8; 4]; 24] = [
    *b"ABCD", *b"ABDC", *b"ACBD", *b"ACDB", *b"ADBC", *b"ADCB",
    *b"BACD", *b"BADC", *b"BCAD", *b"BCDA", *b"BDAC", *b"BDCA",
    *b"CABD", *b"CADB", *b"CBAD", *b"CBDA", *b"CDAB", *b"CDBA",
    *b"DABC", *b"DACB", *b"DBAC", *b"DBCA", *b"DCAB", *b"DCBA",
];

#[derive(Debug, PartialEq, Serialize)]
pub struct PartyMon {
    pub species: u16,
    pub form: u8,
    pub level: u8,
    /// Gen IV move numbers; 0 is an empty slot.
    pub moves: [u16; 4],
    /// HP, Attack, Defense, Speed, Sp. Atk, Sp. Def.
    pub ivs: [u8; 6],
}

fn u16_at(b: &[u8], at: usize) -> u16 {
    u16::from_le_bytes([b[at], b[at + 1]])
}
fn u32_at(b: &[u8], at: usize) -> u32 {
    u32::from_le_bytes([b[at], b[at + 1], b[at + 2], b[at + 3]])
}

/// XORs 16-bit words with the game's LCG stream started from `seed`.
fn crypt(data: &mut [u8], mut seed: u32) {
    for word in data.chunks_exact_mut(2) {
        seed = seed.wrapping_mul(0x41C6_4E6D).wrapping_add(0x6073);
        let key = (seed >> 16) as u16;
        let value = u16::from_le_bytes([word[0], word[1]]) ^ key;
        word.copy_from_slice(&value.to_le_bytes());
    }
}

/// None for empty slots, eggs, bad eggs and anything that fails validation
/// (e.g. a record read while the game was rewriting it).
pub fn decode(raw: &[u8; SIZE]) -> Option<PartyMon> {
    let mut bytes = *raw;
    let pid = u32_at(&bytes, 0);
    let flags = u16_at(&bytes, 4);
    let checksum = u16_at(&bytes, 6);
    if flags & 0b100 != 0 {
        return None; // bad egg
    }
    if flags & 0b10 == 0 {
        crypt(&mut bytes[BOXED], checksum as u32);
    }
    if flags & 0b1 == 0 {
        crypt(&mut bytes[136..], pid);
    }
    let sum = bytes[BOXED]
        .chunks_exact(2)
        .fold(0u16, |s, w| s.wrapping_add(u16::from_le_bytes([w[0], w[1]])));
    if sum != checksum || bytes[BOXED].iter().all(|&b| b == 0) {
        return None;
    }
    let order = ORDER[((pid >> 13) & 31) as usize % 24];
    let block = |letter: u8| {
        let i = order.iter().position(|&l| l == letter).expect("all letters");
        &bytes[BOXED.start + i * BLOCK..][..BLOCK]
    };
    let (a, b) = (block(b'A'), block(b'B'));
    let iv_bits = u32_at(b, 16);
    if iv_bits >> 30 & 1 == 1 {
        return None; // egg
    }
    let mon = PartyMon {
        species: u16_at(a, 0),
        form: b[24] >> 3,
        level: bytes[140],
        moves: [0, 2, 4, 6].map(|i| u16_at(b, i)),
        ivs: [0, 5, 10, 15, 20, 25].map(|s| (iv_bits >> s & 31) as u8),
    };
    let valid = (1..=493).contains(&mon.species)
        && (1..=100).contains(&mon.level)
        && mon.moves.iter().all(|&m| m <= 467)
        && mon.moves.iter().any(|&m| m != 0);
    valid.then_some(mon)
}

#[cfg(test)]
pub mod tests {
    use super::*;

    /// Builds an encrypted record the way the game stores it.
    pub fn encode(pid: u32, mon: &PartyMon) -> [u8; SIZE] {
        let mut plain = [[0u8; BLOCK]; 4];
        plain[0][0..2].copy_from_slice(&mon.species.to_le_bytes());
        for (i, m) in mon.moves.iter().enumerate() {
            plain[1][i * 2..i * 2 + 2].copy_from_slice(&m.to_le_bytes());
        }
        let ivs = mon.ivs.iter().enumerate().fold(0u32, |v, (i, &iv)| v | (iv as u32) << (i * 5));
        plain[1][16..20].copy_from_slice(&ivs.to_le_bytes());
        plain[1][24] = mon.form << 3;
        let order = ORDER[((pid >> 13) & 31) as usize % 24];
        let mut bytes = [0u8; SIZE];
        bytes[0..4].copy_from_slice(&pid.to_le_bytes());
        for (i, letter) in order.iter().enumerate() {
            let src = &plain[(letter - b'A') as usize];
            bytes[8 + i * BLOCK..][..BLOCK].copy_from_slice(src);
        }
        let sum = bytes[BOXED]
            .chunks_exact(2)
            .fold(0u16, |s, w| s.wrapping_add(u16::from_le_bytes([w[0], w[1]])));
        bytes[6..8].copy_from_slice(&sum.to_le_bytes());
        bytes[140] = mon.level;
        crypt(&mut bytes[BOXED], sum as u32);
        crypt(&mut bytes[136..], pid);
        bytes
    }

    pub fn sample() -> PartyMon {
        PartyMon {
            species: 292,
            form: 0,
            level: 31,
            moves: [53, 247, 0, 237],
            ivs: [31, 2, 17, 30, 9, 0],
        }
    }

    #[test]
    fn round_trips_every_block_order() {
        for shuffle in 0..32u32 {
            let pid = shuffle << 13 | 0x1234_0007;
            let mon = PartyMon { form: 2, ..sample() };
            assert_eq!(decode(&encode(pid, &mon)), Some(mon), "shuffle {shuffle}");
        }
    }

    #[test]
    fn rejects_empty_corrupt_and_egg_records() {
        assert_eq!(decode(&[0; SIZE]), None);
        let mut corrupt = encode(0xDEAD_BEEF, &sample());
        corrupt[20] ^= 0xFF;
        assert_eq!(decode(&corrupt), None);
        let egg = PartyMon { ivs: [0; 6], ..sample() };
        let mut bytes = encode(7, &egg);
        // Set the egg bit (IV word bit 30) by re-encoding with it present.
        let mut plain = bytes;
        let sum = u16_at(&plain, 6);
        crypt(&mut plain[BOXED], sum as u32);
        let order = ORDER[((7u32 >> 13) & 31) as usize % 24];
        let b = 8 + order.iter().position(|&l| l == b'B').unwrap() * BLOCK;
        plain[b + 19] |= 0x40;
        let new_sum = plain[BOXED]
            .chunks_exact(2)
            .fold(0u16, |s, w| s.wrapping_add(u16::from_le_bytes([w[0], w[1]])));
        plain[6..8].copy_from_slice(&new_sum.to_le_bytes());
        crypt(&mut plain[BOXED], new_sum as u32);
        bytes[..136].copy_from_slice(&plain[..136]);
        assert_eq!(decode(&bytes), None);
    }
}
