//! Reads the active foe and the player's party from a running emulator's copy
//! of DS main RAM.
//!
//! Supported: DeSmuME on Windows, playing US HeartGold or SoulSilver. Memory
//! locations follow NDS-Ironmon-Tracker's HGSS tables. The emulator is only
//! read, never written.

use crate::pk4::{self, PartyMon};
use serde::Serialize;
use std::sync::{Arc, Mutex};

/// Offset of the cartridge header copy in DS main RAM (0x027FFE00).
const HEADER: u32 = 0x3F_FE00;
const RAM_SIZE: u32 = 0x40_0000;
/// Main RAM offset holding the pointer to the game's global state.
const GLOBAL_POINTER: u32 = 0xBA8;
/// Offset from the global state to the pointer the battle offsets are relative to.
const VERSION_POINTER: u32 = 0x20;
/// First enemy battler (a `BattleMon`), relative to the version pointer.
const ENEMY_MON: u32 = 0x4_9ED4;
// HGSS BattleMon records alternate player / enemy, one 0xC0 stride apart.
// NDS-Ironmon-Tracker's Gen IV stat-stage and personality offsets agree
// with pret/pokeheartgold include/battle/battle.h (0x18 and 0x68).
const MON_SIZE: usize = 0xC0;
const MON_FORM: u32 = 0x26;
const MON_LEVEL: u32 = 0x34;
/// The player's first party Pokémon, relative to the version pointer. It is
/// preceded by the party's capacity (6) and member count, both u32.
const PARTY: u32 = 0xA8;
/// Fixed main RAM offset; 0x2100 and 0x2101 mean a battle is running.
const BATTLE_STATUS: u32 = 0x24_6F48;

pub struct Game {
    pub name: &'static str,
    /// The 12-byte title and 4-byte game code at the start of the cartridge header.
    pub header: &'static [u8; 16],
}

pub const GAMES: [Game; 2] = [
    Game {
        name: "HeartGold (US)",
        header: b"POKEMON HG\0\0IPKE",
    },
    Game {
        name: "SoulSilver (US)",
        header: b"POKEMON SS\0\0IPGE",
    },
];

// Each platform constructs only some of these states.
#[allow(dead_code)]
#[derive(Debug, PartialEq, Serialize)]
#[serde(tag = "state", rename_all = "kebab-case")]
pub enum FoeReading {
    /// Memory reading is not implemented on this platform.
    Unsupported,
    NoEmulator,
    /// DeSmuME is running, but no supported game was found in its memory.
    GameNotFound,
    /// The game is loaded but has not set up its state yet (e.g. title screen).
    GameLoading {
        game: &'static str,
    },
    NotInBattle {
        game: &'static str,
    },
    InBattle {
        game: &'static str,
        species: u16,
        form: u8,
        level: u8,
        #[serde(skip_serializing_if = "Option::is_none")]
        battle: Option<Box<Battle>>,
    },
}

#[derive(Debug, PartialEq, Serialize)]
pub struct Battle {
    player: Battler,
    opponent: Battler,
    #[serde(skip_serializing_if = "Option::is_none")]
    ally: Option<Battler>,
    #[serde(skip_serializing_if = "Option::is_none")]
    opponent2: Option<Battler>,
}

#[derive(Debug, PartialEq, Serialize)]
struct Battler {
    species: u16,
    form: u8,
    level: u8,
    hp: u32,
    // Both arrays follow Atlas display order, with Speed last.
    stats: [u16; 6],
    stages: [i8; 6],
    types: [u8; 2],
    moves: [u16; 4],
    pp: [u8; 4],
    ivs: [u8; 6],
    status: u8,
    ability: u8,
    item: u16,
}

fn battler(raw: &[u8]) -> Option<Battler> {
    let word = |i: usize| u16::from_le_bytes([raw[i], raw[i + 1]]);
    let dword = |i: usize| u32::from(word(i)) | (u32::from(word(i + 2)) << 16);
    let max_hp = dword(0x50);
    let hp = dword(0x4c);
    let species = word(0);
    let level = raw[0x34];
    let moves = [12, 14, 16, 18].map(word);
    let stats = [max_hp as u16, word(2), word(4), word(8), word(10), word(6)];
    let pp = [0x2c, 0x2d, 0x2e, 0x2f].map(|i| raw[i]);
    // Reject transient, partially populated snapshots without losing the
    // simpler opponent reading. Zero current HP is a valid faint.
    if !(1..=493).contains(&species)
        || !(1..=100).contains(&level)
        || hp > max_hp
        || max_hp > 999
        || stats.iter().any(|&v| !(1..=999).contains(&v))
        || raw[0x19..=0x1f].iter().any(|&v| v > 12)
        || moves.iter().any(|&m| m > 467)
        || moves == [0; 4]
        || pp.iter().any(|&v| v > 64)
        || raw[0x27] > 123
        || raw[0x24..=0x25].iter().any(|&v| v > 17)
    {
        return None;
    }
    let ivs = dword(0x14);
    Some(Battler {
        species,
        level,
        hp,
        stats,
        moves,
        pp,
        form: raw[0x26] & 31,
        types: [raw[0x24], raw[0x25]],
        stages: [0, 1, 2, 4, 5, 3].map(|i| if i == 0 { 0 } else { raw[0x18 + i] as i8 - 6 }),
        ivs: [0, 5, 10, 15, 20, 25].map(|shift| ((ivs >> shift) & 31) as u8),
        status: raw[0x6c],
        ability: raw[0x27],
        item: word(0x78),
    })
}

#[allow(dead_code)]
#[derive(Debug, PartialEq, Serialize)]
#[serde(tag = "state", rename_all = "kebab-case")]
pub enum PartyReading {
    Unsupported,
    NoEmulator,
    GameNotFound,
    GameLoading {
        game: &'static str,
    },
    Party {
        game: &'static str,
        /// Party slots the game reports; members holds those that decoded.
        count: u32,
        members: Vec<PartyMon>,
    },
}

/// Why no game could be read.
#[allow(dead_code)]
pub enum Missing {
    Unsupported,
    NoEmulator,
    GameNotFound,
    GameLoading(&'static str),
}

/// Reads `buf.len()` bytes at a DS main RAM offset; false if unreadable.
pub trait Ram {
    fn read(&self, offset: u32, buf: &mut [u8]) -> bool;
}

fn u16_at(ram: &dyn Ram, offset: u32) -> Option<u16> {
    let mut b = [0; 2];
    ram.read(offset, &mut b).then(|| u16::from_le_bytes(b))
}
fn u32_at(ram: &dyn Ram, offset: u32) -> Option<u32> {
    let mut b = [0; 4];
    ram.read(offset, &mut b).then(|| u32::from_le_bytes(b))
}

/// Follows a pointer into main RAM (0x02000000..0x02400000), returning the offset.
fn main_ram_pointer(ram: &dyn Ram, at: u32) -> Option<u32> {
    let value = u32_at(ram, at)?;
    let offset = value & 0xFF_FFFF;
    (value >> 24 == 0x02 && offset < RAM_SIZE).then_some(offset)
}

pub fn header_matches(ram: &dyn Ram, game: &Game) -> bool {
    let mut b = [0; 16];
    ram.read(HEADER, &mut b) && &b == game.header
}

/// Reads the foe from RAM already known to hold `game`. None when the game's
/// pointers are not set up, which also rejects RAM look-alikes.
pub fn read_foe(ram: &dyn Ram, game: &Game) -> Option<FoeReading> {
    let global = main_ram_pointer(ram, GLOBAL_POINTER)?;
    let base = main_ram_pointer(ram, global + VERSION_POINTER)?;
    let status = u16_at(ram, BATTLE_STATUS)?;
    if !matches!(status, 0x2100 | 0x2101) {
        return Some(FoeReading::NotInBattle { game: game.name });
    }
    // HGSS clears BattleContext on creation. Unused battleMons in singles
    // are zeroed and fail battler validation. Never infer slots from the party.
    let mut field = [0u8; MON_SIZE * 4];
    if !ram.read(base + ENEMY_MON - MON_SIZE as u32, &mut field) {
        return None;
    }
    let slot = |i: usize| &field[i * MON_SIZE..(i + 1) * MON_SIZE];
    let foe = slot(1);
    let battle = battler(slot(0)).zip(battler(foe)).map(|(player, opponent)| {
        Box::new(Battle {
            player,
            opponent,
            ally: battler(slot(2)),
            opponent2: battler(slot(3)),
        })
    });
    Some(FoeReading::InBattle {
        game: game.name,
        species: u16::from_le_bytes([foe[0], foe[1]]),
        form: foe[MON_FORM as usize] & 0x1F,
        level: foe[MON_LEVEL as usize],
        battle,
    })
}

/// Reads the party from RAM already known to hold `game`. Eggs and records
/// that fail validation are left out. None when the game is not set up.
pub fn read_party(ram: &dyn Ram, game: &Game) -> Option<PartyReading> {
    let global = main_ram_pointer(ram, GLOBAL_POINTER)?;
    let first = main_ram_pointer(ram, global + VERSION_POINTER)? + PARTY;
    let (capacity, count) = (u32_at(ram, first - 8)?, u32_at(ram, first - 4)?);
    if capacity != 6 || count > 6 {
        return None;
    }
    let mut members = Vec::new();
    for i in 0..count {
        let mut record = [0; pk4::SIZE];
        if !ram.read(first + i * pk4::SIZE as u32, &mut record) {
            return None;
        }
        members.extend(pk4::decode(&record));
    }
    Some(PartyReading::Party {
        game: game.name,
        count,
        members,
    })
}

/// Every offset of `needle` in `haystack`.
pub fn find_all(haystack: &[u8], needle: &[u8]) -> Vec<usize> {
    if needle.is_empty() {
        return Vec::new();
    }
    memchr::memmem::find_iter(haystack, needle).collect()
}

#[derive(Clone, Default)]
pub struct Emulator(pub Arc<Mutex<platform::Attachment>>);

type Reader<T> = dyn Fn(&dyn Ram, &Game) -> Option<T>;

fn with_game<T>(emulator: &Emulator, read: &Reader<T>) -> Result<T, Missing> {
    let mut attachment = match emulator.0.lock() {
        Ok(guard) => guard,
        Err(poisoned) => poisoned.into_inner(),
    };
    platform::with_game(&mut attachment, read)
}

pub fn poll(emulator: &Emulator) -> FoeReading {
    with_game(emulator, &read_foe).unwrap_or_else(|missing| match missing {
        Missing::Unsupported => FoeReading::Unsupported,
        Missing::NoEmulator => FoeReading::NoEmulator,
        Missing::GameNotFound => FoeReading::GameNotFound,
        Missing::GameLoading(game) => FoeReading::GameLoading { game },
    })
}

pub fn poll_party(emulator: &Emulator) -> PartyReading {
    with_game(emulator, &read_party).unwrap_or_else(|missing| match missing {
        Missing::Unsupported => PartyReading::Unsupported,
        Missing::NoEmulator => PartyReading::NoEmulator,
        Missing::GameNotFound => PartyReading::GameNotFound,
        Missing::GameLoading(game) => PartyReading::GameLoading { game },
    })
}

#[cfg(windows)]
mod platform {
    use super::{find_all, header_matches, Missing, Ram, Reader, GAMES, HEADER, RAM_SIZE};
    use std::time::{Duration, Instant};
    use windows_sys::Win32::Foundation::{CloseHandle, HANDLE, INVALID_HANDLE_VALUE};
    use windows_sys::Win32::System::Diagnostics::Debug::ReadProcessMemory;
    use windows_sys::Win32::System::Diagnostics::ToolHelp::{
        CreateToolhelp32Snapshot, Process32FirstW, Process32NextW, PROCESSENTRY32W,
        TH32CS_SNAPPROCESS,
    };
    use windows_sys::Win32::System::Memory::{
        VirtualQueryEx, MEMORY_BASIC_INFORMATION, MEM_COMMIT, PAGE_GUARD, PAGE_NOACCESS,
    };
    use windows_sys::Win32::System::Threading::{
        GetExitCodeProcess, OpenProcess, PROCESS_QUERY_INFORMATION, PROCESS_VM_READ,
    };

    const STILL_ACTIVE: u32 = 259;
    const RESCAN_AFTER: Duration = Duration::from_secs(3);
    const CHUNK: usize = 16 << 20;

    struct Process(HANDLE);
    // The handle is only used behind the attachment's mutex.
    unsafe impl Send for Process {}
    impl Drop for Process {
        fn drop(&mut self) {
            unsafe { CloseHandle(self.0) };
        }
    }
    impl Process {
        fn read(&self, address: usize, buf: &mut [u8]) -> bool {
            let mut read = 0;
            unsafe {
                ReadProcessMemory(
                    self.0,
                    address as *const _,
                    buf.as_mut_ptr().cast(),
                    buf.len(),
                    &mut read,
                ) != 0
                    && read == buf.len()
            }
        }
        fn alive(&self) -> bool {
            let mut code = 0;
            unsafe { GetExitCodeProcess(self.0, &mut code) != 0 && code == STILL_ACTIVE }
        }
    }

    /// DS main RAM inside the emulator process, starting at `base`.
    struct DsRam<'a> {
        process: &'a Process,
        base: usize,
    }
    impl Ram for DsRam<'_> {
        fn read(&self, offset: u32, buf: &mut [u8]) -> bool {
            offset as usize + buf.len() <= RAM_SIZE as usize
                && self.process.read(self.base + offset as usize, buf)
        }
    }

    #[derive(Default)]
    pub struct Attachment {
        process: Option<(u32, Process)>,
        /// Possible main RAM bases and the game whose header was found there.
        candidates: Vec<(usize, usize)>,
        last_scan: Option<Instant>,
    }

    fn find_desmume() -> Option<u32> {
        unsafe {
            let snapshot = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0);
            if snapshot == INVALID_HANDLE_VALUE {
                return None;
            }
            let mut entry: PROCESSENTRY32W = std::mem::zeroed();
            entry.dwSize = std::mem::size_of::<PROCESSENTRY32W>() as u32;
            let mut found = None;
            let mut more = Process32FirstW(snapshot, &mut entry) != 0;
            while more {
                let len = entry.szExeFile.iter().position(|&c| c == 0).unwrap_or(260);
                let name = String::from_utf16_lossy(&entry.szExeFile[..len]).to_lowercase();
                if name.contains("desmume") {
                    found = Some(entry.th32ProcessID);
                    break;
                }
                more = Process32NextW(snapshot, &mut entry) != 0;
            }
            CloseHandle(snapshot);
            found
        }
    }

    /// Finds every copy of a supported cartridge header in the process. The
    /// ROM image holds one too, so candidates are confirmed by `read_foe`.
    fn scan(process: &Process) -> Vec<(usize, usize)> {
        let mut found = Vec::new();
        let mut address = 0usize;
        let mut info: MEMORY_BASIC_INFORMATION = unsafe { std::mem::zeroed() };
        let mut buf = Vec::new();
        while unsafe {
            VirtualQueryEx(
                process.0,
                address as *const _,
                &mut info,
                std::mem::size_of::<MEMORY_BASIC_INFORMATION>(),
            )
        } != 0
        {
            let start = info.BaseAddress as usize;
            let size = info.RegionSize;
            let readable = info.State == MEM_COMMIT
                && info.Protect & (PAGE_GUARD | PAGE_NOACCESS) == 0
                && info.Protect != 0;
            if readable {
                let mut offset = 0;
                while offset < size {
                    // Overlap chunks so a header split across them is still found.
                    let len = (size - offset).min(CHUNK + 15);
                    buf.resize(len, 0);
                    if process.read(start + offset, &mut buf) {
                        for (game, candidate) in GAMES.iter().enumerate() {
                            for hit in find_all(&buf, candidate.header) {
                                let at = start + offset + hit;
                                if let Some(base) = at.checked_sub(HEADER as usize) {
                                    if !found.contains(&(base, game)) {
                                        found.push((base, game));
                                    }
                                }
                            }
                        }
                    }
                    offset += CHUNK;
                }
            }
            match start.checked_add(size) {
                Some(next) if next > address => address = next,
                _ => break,
            }
        }
        found
    }

    fn read_candidates<T>(
        process: &Process,
        candidates: &[(usize, usize)],
        read: &Reader<T>,
    ) -> Option<Result<T, Missing>> {
        let mut loading = None;
        for &(base, game) in candidates {
            let ram = DsRam { process, base };
            let game = &GAMES[game];
            if !header_matches(&ram, game) {
                continue;
            }
            match read(&ram, game) {
                Some(value) => return Some(Ok(value)),
                None => loading = Some(Err(Missing::GameLoading(game.name))),
            }
        }
        loading
    }

    pub fn with_game<T>(at: &mut Attachment, read: &Reader<T>) -> Result<T, Missing> {
        if !matches!(&at.process, Some((_, p)) if p.alive()) {
            *at = Attachment::default();
            let Some(pid) = find_desmume() else {
                return Err(Missing::NoEmulator);
            };
            let handle =
                unsafe { OpenProcess(PROCESS_VM_READ | PROCESS_QUERY_INFORMATION, 0, pid) };
            if handle.is_null() {
                return Err(Missing::NoEmulator);
            }
            at.process = Some((pid, Process(handle)));
        }
        let process = &at.process.as_ref().expect("attached above").1;
        if let Some(result) = read_candidates(process, &at.candidates, read) {
            return result;
        }
        // Scanning takes a moment, so a game that is not loaded yet is
        // looked for again only every few seconds.
        if at.last_scan.is_some_and(|t| t.elapsed() < RESCAN_AFTER) {
            return Err(Missing::GameNotFound);
        }
        at.last_scan = Some(Instant::now());
        at.candidates = scan(process);
        read_candidates(process, &at.candidates, read).unwrap_or(Err(Missing::GameNotFound))
    }
}

#[cfg(not(windows))]
mod platform {
    use super::{Missing, Reader};

    #[derive(Default)]
    pub struct Attachment;

    pub fn with_game<T>(_: &mut Attachment, _: &Reader<T>) -> Result<T, Missing> {
        Err(Missing::Unsupported)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    struct Fake(Vec<u8>);
    impl Ram for Fake {
        fn read(&self, offset: u32, buf: &mut [u8]) -> bool {
            let start = offset as usize;
            match self.0.get(start..start + buf.len()) {
                Some(src) => {
                    buf.copy_from_slice(src);
                    true
                }
                None => false,
            }
        }
    }
    impl Fake {
        fn put(&mut self, offset: u32, bytes: &[u8]) {
            let start = offset as usize;
            self.0[start..start + bytes.len()].copy_from_slice(bytes);
        }
    }

    const GLOBAL: u32 = 0x11_1860;
    const VERSION: u32 = 0x27_C1DC;

    fn hgss_ram(status: u16) -> Fake {
        let mut ram = Fake(vec![0; RAM_SIZE as usize]);
        ram.put(HEADER, GAMES[0].header);
        ram.put(GLOBAL_POINTER, &(0x0200_0000 | GLOBAL).to_le_bytes());
        ram.put(
            GLOBAL + VERSION_POINTER,
            &(0x0200_0000 | VERSION).to_le_bytes(),
        );
        ram.put(BATTLE_STATUS, &status.to_le_bytes());
        let mon = VERSION + ENEMY_MON;
        ram.put(mon, &216u16.to_le_bytes());
        ram.put(mon + MON_FORM, &[0b0100_0010]);
        ram.put(mon + MON_LEVEL, &[17]);
        ram
    }

    #[test]
    fn reads_the_foe_only_during_a_battle() {
        let game = &GAMES[0];
        assert_eq!(
            read_foe(&hgss_ram(0x2800), game),
            Some(FoeReading::NotInBattle { game: game.name })
        );
        assert_eq!(
            read_foe(&hgss_ram(0x2101), game),
            Some(FoeReading::InBattle {
                game: game.name,
                species: 216,
                form: 2,
                level: 17,
                battle: None,
            })
        );
    }

    #[test]
    fn active_pair_is_independent_of_party_order_and_validated() {
        let mut ram = hgss_ram(0x2101);
        let enemy = VERSION + ENEMY_MON;
        let player = enemy - MON_SIZE as u32;
        for (addr, id) in [(player, 94u16), (enemy, 149)] {
            ram.put(addr, &id.to_le_bytes());
            ram.put(addr + 2, &[50, 0, 60, 0, 90, 0, 70, 0, 80, 0]);
            ram.put(addr + 12, &58u16.to_le_bytes());
            ram.put(addr + 0x18, &[6, 5, 6, 8, 7, 6, 6, 6]);
            ram.put(addr + 0x24, &[7, 3, 0, 26]);
            ram.put(addr + 0x2c, &[9]);
            ram.put(addr + 0x34, &[34]);
            ram.put(addr + 0x4c, &87u32.to_le_bytes());
            ram.put(addr + 0x50, &106u32.to_le_bytes());
        }
        let read = |r: &Fake| match read_foe(r, &GAMES[0]) {
            Some(FoeReading::InBattle { battle, .. }) => battle,
            _ => panic!("missing opponent"),
        };
        let battle = read(&ram).unwrap();
        assert_eq!(battle.opponent.species, 149);
        assert_eq!(battle.player.species, 94);
        assert_eq!(battle.player.stats, [106, 50, 60, 70, 80, 90]);
        assert_eq!(battle.player.stages, [0, -1, 0, 1, 0, 2]);
        assert_eq!(battle.player.moves[0], 58);
        assert_eq!(battle.player.pp[0], 9);
        assert!(battle.ally.is_none() && battle.opponent2.is_none());
        let ally = enemy + MON_SIZE as u32;
        let opponent2 = ally + MON_SIZE as u32;
        ram.0.copy_within(player as usize..ally as usize, ally as usize);
        ram.put(ally, &6u16.to_le_bytes());
        ram.put(opponent2, &7u16.to_le_bytes());
        let doubles = read(&ram).unwrap();
        assert_eq!(doubles.ally.unwrap().species, 6);
        assert_eq!(doubles.opponent2.unwrap().species, 7);
        ram.put(opponent2 + 0x4c, &107u32.to_le_bytes());
        assert!(read(&ram).unwrap().opponent2.is_none());
        assert!(read(&ram).unwrap().ally.is_some());
        ram.put(player, &25u16.to_le_bytes());
        ram.put(player + 0x4c, &0u32.to_le_bytes());
        assert_eq!(read(&ram).unwrap().player.species, 25);
        ram.put(player + 0x4c, &107u32.to_le_bytes());
        assert!(read(&ram).is_none());
    }

    #[test]
    fn rejects_memory_without_game_pointers_or_header() {
        let mut ram = hgss_ram(0x2100);
        assert!(header_matches(&ram, &GAMES[0]));
        assert!(!header_matches(&ram, &GAMES[1]));
        ram.put(GLOBAL_POINTER, &0u32.to_le_bytes());
        assert_eq!(read_foe(&ram, &GAMES[0]), None);
        ram.put(GLOBAL_POINTER, &0x0300_0000u32.to_le_bytes());
        assert_eq!(read_foe(&ram, &GAMES[0]), None);
        ram.put(HEADER, b"POKEMON PL\0\0CPUE");
        assert!(!header_matches(&ram, &GAMES[0]));
    }

    #[test]
    fn finds_every_occurrence() {
        assert_eq!(find_all(b"abcabcab", b"abc"), vec![0, 3]);
        assert_eq!(find_all(b"ab", b"abc"), Vec::<usize>::new());
    }

    /// Polls a running DeSmuME: cargo test -- --ignored live_desmume --nocapture
    #[cfg(windows)]
    #[test]
    #[ignore]
    fn live_desmume() {
        let emulator = Emulator::default();
        let start = std::time::Instant::now();
        println!("first poll: {:?} ({:?})", poll(&emulator), start.elapsed());
        for _ in 0..3 {
            let start = std::time::Instant::now();
            println!("poll: {:?} ({:?})", poll(&emulator), start.elapsed());
        }
        println!("party: {:?}", poll_party(&emulator));
    }

    #[test]
    fn reads_the_party_and_skips_invalid_records() {
        let mut ram = hgss_ram(0x2800);
        let first = VERSION + PARTY;
        ram.put(first - 8, &6u32.to_le_bytes());
        ram.put(first - 4, &2u32.to_le_bytes());
        let mon = pk4::tests::sample();
        ram.put(first, &pk4::tests::encode(0x0BAD_F00D, &mon));
        ram.put(first + pk4::SIZE as u32, &[0xAB; pk4::SIZE]);
        assert_eq!(
            read_party(&ram, &GAMES[0]),
            Some(PartyReading::Party {
                game: GAMES[0].name,
                count: 2,
                members: vec![mon]
            })
        );
        ram.put(first - 4, &7u32.to_le_bytes());
        assert_eq!(read_party(&ram, &GAMES[0]), None);
    }

    #[test]
    fn serializes_for_the_frontend() {
        let json = serde_json::to_string(&FoeReading::InBattle {
            game: "HeartGold (US)",
            species: 216,
            form: 0,
            level: 17,
            battle: None,
        })
        .unwrap();
        assert_eq!(
            json,
            r#"{"state":"in-battle","game":"HeartGold (US)","species":216,"form":0,"level":17}"#
        );
    }
}
