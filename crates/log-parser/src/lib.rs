use nom::{
    bytes::complete::{tag, take_until},
    character::complete::digit1,
    IResult,
};
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

#[derive(Debug, Default, Serialize, Deserialize)]
pub struct Dataset {
    pub schema_version: u8,
    pub version: String,
    pub seed: String,
    pub settings: String,
    pub game: String,
    pub pokemon: Vec<Pokemon>,
    pub encounters: Vec<Encounter>,
    pub trainers: Vec<Trainer>,
    pub shops: Vec<Shop>,
    pub items: Vec<Item>,
    pub evolutions: Vec<String>,
    pub starters: Vec<String>,
    pub statics: Vec<Replacement>,
    pub trades: Vec<String>,
    pub tutors: Vec<Replacement>,
    pub notes: Vec<String>,
    pub warnings: Vec<Warning>,
    pub unparsed: Vec<RawSection>,
}
#[derive(Debug, Default, Serialize, Deserialize)]
pub struct Pokemon {
    pub id: u16,
    pub name: String,
    pub types: Vec<String>,
    /// HP, Attack, Defense, Special Attack, Special Defense, Speed. Never infer from SPD.
    pub stats: [u16; 6],
    pub abilities: Vec<String>,
    pub held_items: Vec<HeldItem>,
    pub moves: Vec<LearnedMove>,
    pub machines: Vec<String>,
    pub evolves_to: Vec<String>,
}
#[derive(Debug, Serialize, Deserialize)]
pub struct HeldItem {
    pub name: String,
    pub frequency: String,
}
#[derive(Debug, Serialize, Deserialize)]
pub struct LearnedMove {
    pub name: String,
    pub level: Option<u16>,
    pub method: String,
}
#[derive(Debug, Serialize, Deserialize)]
pub struct Encounter {
    pub id: u16,
    pub location: String,
    pub method: String,
    pub rate: u16,
    pub slots: Vec<Slot>,
}
#[derive(Debug, Serialize, Deserialize)]
pub struct Slot {
    pub pokemon: String,
    pub min: u16,
    pub max: u16,
}
#[derive(Debug, Serialize, Deserialize)]
pub struct Trainer {
    pub id: u16,
    pub name: String,
    pub team: Vec<TeamMember>,
}
#[derive(Debug, Serialize, Deserialize)]
pub struct TeamMember {
    pub pokemon: String,
    pub level: u16,
    pub ability: String,
    pub item: Option<String>,
    pub moves: Vec<String>,
}
#[derive(Debug, Serialize, Deserialize)]
pub struct Shop {
    pub name: String,
    pub location: String,
    pub items: Vec<String>,
}
#[derive(Debug, Default, Serialize, Deserialize)]
pub struct Item {
    pub name: String,
    pub category: String,
    pub move_name: Option<String>,
    pub sources: Vec<ItemSource>,
}
#[derive(Debug, Serialize, Deserialize)]
pub struct ItemSource {
    pub kind: String,
    pub target: String,
    pub detail: String,
}
#[derive(Debug, Serialize, Deserialize)]
pub struct Replacement {
    pub original: String,
    pub replacement: String,
}
#[derive(Debug, Serialize, Deserialize)]
pub struct Warning {
    pub line: usize,
    pub section: String,
    pub message: String,
}
#[derive(Debug, Serialize, Deserialize)]
pub struct RawSection {
    pub name: String,
    pub lines: Vec<String>,
}

fn number(s: &str) -> Result<u16, String> {
    s.trim().parse().map_err(|_| format!("Invalid number: {s}"))
}
fn words(s: &str, delimiter: char) -> Vec<String> {
    s.split(delimiter)
        .map(str::trim)
        .filter(|s| !s.is_empty() && *s != "-")
        .map(str::to_owned)
        .collect()
}
fn named_id(s: &str) -> Result<(u16, &str), String> {
    let (id, name) = s
        .trim()
        .split_once(char::is_whitespace)
        .ok_or("Expected ID and name")?;
    Ok((number(id)?, name.trim()))
}
fn level_prefix(input: &str) -> IResult<&str, (&str, &str)> {
    let (input, name) = take_until(" Lv")(input)?;
    let (input, _) = tag(" Lv")(input)?;
    let input = input.strip_prefix("s ").unwrap_or(input);
    let (input, level) = digit1(input)?;
    Ok((input, (name, level)))
}
fn encounter_header(input: &str) -> IResult<&str, (&str, &str, &str)> {
    let (input, _) = tag("Set #")(input)?;
    let (input, id) = digit1(input)?;
    let (input, _) = tag(" - ")(input)?;
    let (input, label) = take_until(" (rate=")(input)?;
    let (input, _) = tag(" (rate=")(input)?;
    let (input, rate) = digit1(input)?;
    let (input, _) = tag(")")(input)?;
    Ok((input, (id, label, rate)))
}
fn location_method(label: &str) -> (String, String) {
    for method in [
        "Night Fishing Replacement",
        "Hoenn/Sinnoh Radio",
        "Fishing Swarm",
        "Grass/Cave (Morning)",
        "Grass/Cave (Day)",
        "Grass/Cave (Night)",
        "Grass/Cave",
        "Surfing",
        "Old Rod",
        "Good Rod",
        "Super Rod",
        "Swarms",
        "Rock Smash",
        "Headbutt (Special)",
        "Headbutt",
    ] {
        if let Some(location) = label.strip_suffix(&format!(" {method}")) {
            return (location.into(), method.into());
        }
    }
    // Preserve unfamiliar labels instead of guessing where a location name ends.
    (label.into(), "Other encounter table".into())
}
fn shop_location(name: &str) -> String {
    for (prefix, city) in [
        ("New Bark", "New Bark Town"),
        ("Cherrygrove", "Cherrygrove City"),
        ("Violet", "Violet City"),
        ("Azalea", "Azalea Town"),
        ("Goldenrod", "Goldenrod City"),
        ("Ecruteak", "Ecruteak City"),
        ("Olivine", "Olivine City"),
        ("Cianwood", "Cianwood City"),
        ("Mahogany", "Mahogany Town"),
        ("Blackthorn", "Blackthorn City"),
        ("Pewter", "Pewter City"),
        ("Cerulean", "Cerulean City"),
        ("Vermilion", "Vermilion City"),
        ("Lavender", "Lavender Town"),
        ("Celadon", "Celadon City"),
        ("Fuchsia", "Fuchsia City"),
        ("Saffron", "Saffron City"),
        ("Viridian", "Viridian City"),
    ] {
        if name.starts_with(prefix) {
            return city.into();
        }
    }
    name.into()
}
fn item<'a>(items: &'a mut BTreeMap<String, Item>, name: &str) -> &'a mut Item {
    items.entry(name.to_string()).or_insert_with(|| Item {
        name: name.into(),
        category: if name.starts_with("TM") {
            "TM"
        } else if name.starts_with("HM") {
            "HM"
        } else if name.ends_with(" Berry") {
            "Berry"
        } else {
            "Other item"
        }
        .into(),
        ..Item::default()
    })
}
fn source(
    items: &mut BTreeMap<String, Item>,
    name: &str,
    kind: &str,
    target: String,
    detail: String,
) {
    item(items, name).sources.push(ItemSource {
        kind: kind.into(),
        target,
        detail,
    });
}
fn replacement(s: &str, sep: &str) -> Result<Replacement, String> {
    let (a, b) = s.split_once(sep).ok_or("Expected replacement arrow")?;
    Ok(Replacement {
        original: a.trim().into(),
        replacement: b.trim().into(),
    })
}

fn trainer_member(line: &str) -> Result<TeamMember, String> {
    let (rest, (name_item, level)) =
        level_prefix(line.trim()).map_err(|_| "Expected trainer Pokémon and level")?;
    let (name, held) = name_item
        .split_once('@')
        .map(|(name, held)| (name.trim(), Some(held.trim())))
        .unwrap_or((name_item.trim(), None));
    if name.is_empty() || held == Some("") {
        return Err("Missing Pokémon or held item name".into());
    }
    let rest = rest.trim();
    let (ability, moves) = if rest.is_empty() {
        ("", "")
    } else if let Some(details) = rest.strip_prefix(", Ability: ") {
        details.split_once(" - ").unwrap_or((details, ""))
    } else if let Some(moves) = rest.strip_prefix("- ") {
        ("", moves)
    } else {
        return Err("Unexpected text after trainer Pokémon level".into());
    };
    Ok(TeamMember {
        pokemon: name.into(),
        level: number(level)?,
        ability: ability.trim().into(),
        item: held.map(str::to_owned),
        moves: words(moves, ','),
    })
}

fn add_trainer_member(
    trainer: &mut Trainer,
    member: TeamMember,
    items: &mut BTreeMap<String, Item>,
) {
    if let Some(held) = &member.item {
        source(
            items,
            held,
            "trainer",
            trainer.id.to_string(),
            format!("Held by {}; not an obtainable item source", member.pokemon),
        );
    }
    trainer.team.push(member);
}

pub fn parse(text: &str) -> Result<Dataset, String> {
    if text.len() > 32 * 1024 * 1024 {
        return Err("Log exceeds the 32 MB import limit".into());
    }
    let mut data = Dataset {
        schema_version: 1,
        ..Dataset::default()
    };
    let mut items = BTreeMap::new();
    let mut pokemon_ids = BTreeMap::new();
    let mut section = String::new();
    let mut current_pokemon = None;
    let mut current_trainer = None;
    let mut pickup_level = String::new();
    for (line_index, raw) in text.trim_start_matches('\u{feff}').lines().enumerate() {
        let line = raw.trim();
        if line.is_empty() {
            continue;
        }
        if line.starts_with("--") && line.ends_with("--") && line.chars().any(|c| c != '-') {
            section = line.trim_matches('-').into();
            current_pokemon = None;
            current_trainer = None;
            continue;
        }
        if line.chars().all(|c| c == '-') {
            section = "Summary".into();
            continue;
        }
        if let Some(value) = line.strip_prefix("Randomizer Version: ") {
            data.version = value.into();
            continue;
        }
        if let Some(value) = line.strip_prefix("Random Seed: ") {
            data.seed = value.into();
            continue;
        }
        if let Some(value) = line.strip_prefix("Settings String: ") {
            data.settings = value.into();
            continue;
        }
        if let Some(value) = line.strip_prefix("Randomization of ") {
            data.game = value.trim_end_matches(" completed.").into();
            continue;
        }
        let result: Result<(), String> = (|| {
            match section.as_str() {
                "Pokemon Base Stats & Types" => {
                    if line.starts_with("NUM|") {
                        return Ok(());
                    }
                    let cols: Vec<_> = line.split('|').map(str::trim).collect();
                    if cols.len() < 11 {
                        return Err("Expected a base-stat row".into());
                    }
                    let mut stats = [0; 6];
                    for i in 0..6 {
                        stats[i] = number(cols[i + 3])?;
                    }
                    let id = number(cols[0])?;
                    if pokemon_ids.contains_key(&id) {
                        return Err(format!("Duplicate Pokémon ID {id}"));
                    }
                    let mut held = Vec::new();
                    if let Some(field) = cols.last().filter(|_| cols.len() >= 12) {
                        for entry in field.split(',').map(str::trim).filter(|e| !e.is_empty()) {
                            let (name, frequency) = entry
                                .rsplit_once(" (")
                                .map(|(a, b)| (a, b.trim_end_matches(')')))
                                .unwrap_or((entry, "not recorded"));
                            source(
                                &mut items,
                                name,
                                "pokemon",
                                cols[1].into(),
                                frequency.into(),
                            );
                            held.push(HeldItem {
                                name: name.into(),
                                frequency: frequency.into(),
                            });
                        }
                    }
                    pokemon_ids.insert(id, data.pokemon.len());
                    data.pokemon.push(Pokemon {
                        id,
                        name: cols[1].into(),
                        types: words(cols[2], '/'),
                        stats,
                        abilities: cols[9..cols.len() - 1]
                            .iter()
                            .filter(|s| !s.is_empty() && **s != "-")
                            .map(|s| s.to_string())
                            .collect(),
                        held_items: held,
                        ..Pokemon::default()
                    });
                }
                "Pokemon Movesets" => {
                    if line.as_bytes()[0].is_ascii_digit() {
                        let (id, name_evos) = named_id(line)?;
                        let idx = *pokemon_ids
                            .get(&id)
                            .ok_or(format!("Moveset references missing Pokémon {id}"))?;
                        current_pokemon = Some(idx);
                        if let Some((_, evos)) = name_evos.split_once(" -> ") {
                            data.pokemon[idx].evolves_to = words(evos, ',');
                        }
                    } else if let Some(value) = line.strip_prefix("Level ") {
                        let idx = current_pokemon.ok_or("Move without Pokémon header")?;
                        let (level, name) = value.split_once(':').ok_or("Expected level: move")?;
                        data.pokemon[idx].moves.push(LearnedMove {
                            name: name.trim().into(),
                            level: Some(number(level)?),
                            method: "Level up".into(),
                        });
                    } else if let Some(name) = line.strip_prefix("- ") {
                        let idx = current_pokemon.ok_or("Egg move without Pokémon header")?;
                        data.pokemon[idx].moves.push(LearnedMove {
                            name: name.into(),
                            level: None,
                            method: "Egg".into(),
                        });
                    } else if line != "Egg Moves:"
                        && !["HP ", "ATK ", "DEF ", "SPA ", "SPD ", "SPE "]
                            .iter()
                            .any(|p| line.starts_with(p))
                    {
                        return Err("Unrecognized moveset record".into());
                    }
                }
                "TM Moves" => {
                    let (machine, name) = line.split_once(' ').ok_or("Expected TM and move")?;
                    item(&mut items, machine).move_name = Some(name.trim().into());
                }
                "TM Compatibility" => {
                    let mut cols = line.split('|');
                    let (id, _) = named_id(cols.next().unwrap_or_default())?;
                    let idx = *pokemon_ids
                        .get(&id)
                        .ok_or(format!("Compatibility references missing Pokémon {id}"))?;
                    for col in cols
                        .map(str::trim)
                        .filter(|s| s.starts_with("TM") || s.starts_with("HM"))
                    {
                        let (machine, name) =
                            col.split_once(' ').ok_or("Expected machine and move")?;
                        data.pokemon[idx].machines.push(machine.into());
                        item(&mut items, machine).move_name = Some(name.trim().into());
                    }
                }
                "Trainers Pokemon" => {
                    if let Some(header) = line.strip_prefix('#') {
                        current_trainer = None;
                        let (id, name) = header
                            .split_once(" (")
                            .ok_or("Expected trainer ID and name")?;
                        let (name, compact_team) =
                            if let Some((name, team)) = name.rsplit_once(") - ") {
                                (name, Some(team))
                            } else {
                                (
                                    name.strip_suffix(')')
                                        .ok_or("Expected closing trainer name parenthesis")?,
                                    None,
                                )
                            };
                        data.trainers.push(Trainer {
                            id: number(id)?,
                            name: name.trim().into(),
                            team: Vec::new(),
                        });
                        current_trainer = Some(data.trainers.len() - 1);
                        if let Some(team) = compact_team {
                            let trainer = data.trainers.last_mut().unwrap();
                            let mut errors = Vec::new();
                            for (i, entry) in team.split(',').enumerate() {
                                match trainer_member(entry) {
                                    Ok(member) => add_trainer_member(trainer, member, &mut items),
                                    Err(error) => {
                                        errors.push(format!("Team member {}: {error}", i + 1))
                                    }
                                }
                            }
                            if !errors.is_empty() {
                                return Err(errors.join("; "));
                            }
                        }
                    } else {
                        let index = current_trainer.ok_or("Team member without trainer")?;
                        let member = trainer_member(line)?;
                        add_trainer_member(&mut data.trainers[index], member, &mut items);
                    }
                }
                "Wild Pokemon" => {
                    if line.starts_with("Set #") {
                        let (_, (id, label, rate)) =
                            encounter_header(line).map_err(|_| "Invalid encounter header")?;
                        let (location, method) = location_method(label);
                        data.encounters.push(Encounter {
                            id: number(id)?,
                            location,
                            method,
                            rate: number(rate)?,
                            slots: Vec::new(),
                        });
                    } else {
                        let (rest, (name, level)) =
                            level_prefix(line).map_err(|_| "Invalid encounter slot")?;
                        let min = number(level)?;
                        let max = if let Some(range) = rest.strip_prefix('-') {
                            number(
                                range
                                    .split_whitespace()
                                    .next()
                                    .ok_or("Missing maximum level")?,
                            )?
                        } else {
                            min
                        };
                        data.encounters
                            .last_mut()
                            .ok_or("Slot without encounter header")?
                            .slots
                            .push(Slot {
                                pokemon: name.into(),
                                min,
                                max,
                            });
                    }
                }
                "Shops" => {
                    if let Some(name) = line.strip_prefix('-') {
                        let name = name.trim();
                        let shop = data.shops.last_mut().ok_or("Item without shop")?;
                        shop.items.push(name.into());
                        source(
                            &mut items,
                            name,
                            "shop",
                            shop.location.clone(),
                            shop.name.clone(),
                        );
                    } else {
                        data.shops.push(Shop {
                            name: line.into(),
                            location: shop_location(line),
                            items: Vec::new(),
                        });
                    }
                }
                "Pickup Items" => {
                    if let Some(level) = line.strip_prefix("Level ") {
                        pickup_level = level.into();
                    } else {
                        let (chance, names) = line
                            .split_once(':')
                            .ok_or("Expected Pickup chance and items")?;
                        for name in words(names, ',') {
                            source(
                                &mut items,
                                &name,
                                "pickup",
                                pickup_level.clone(),
                                format!("{chance} per listed item in the Pickup table"),
                            );
                        }
                    }
                }
                "Removing Impossible Evolutions"
                | "Making Evolutions Easier"
                | "Removing Timed-Based Evolutions" => data.evolutions.push(line.into()),
                "Random Starters" => {
                    if let Some((_, name)) = line.split_once(" to ") {
                        data.starters.push(name.into());
                    } else {
                        data.notes.push(line.into());
                    }
                }
                "Static Pokemon" => data.statics.push(replacement(line, "=>")?),
                "In-Game Trades" => data.trades.push(line.into()),
                "Move Tutor Moves" => data.tutors.push(replacement(line, "->")?),
                "Updating Type Effectiveness" => data.notes.push(line.into()),
                "Summary" | "ROM Diagnostics" => {}
                _ => {
                    if let Some(raw) = data.unparsed.iter_mut().find(|s| s.name == section) {
                        raw.lines.push(line.into());
                    } else {
                        data.unparsed.push(RawSection {
                            name: section.clone(),
                            lines: vec![line.into()],
                        });
                    }
                }
            }
            Ok(())
        })();
        if let Err(message) = result {
            data.warnings.push(Warning {
                line: line_index + 1,
                section: section.clone(),
                message: format!("{message}: {line}"),
            });
        }
    }
    if data.version.is_empty() || data.pokemon.is_empty() {
        return Err("No supported Pokémon data found. Import a ZX log with the Pokémon Base Stats & Types section.".into());
    }
    if data.version != "4.6.1" {
        data.warnings.push(Warning {
            line: 1,
            section: "Version".into(),
            message: format!(
                "Version {} has not been validated; this PoC targets ZX 4.6.1.",
                data.version
            ),
        });
    }
    data.items = items.into_values().collect();
    Ok(data)
}

#[cfg(test)]
mod tests {
    use super::*;
    const HEADER: &str = "Randomizer Version: 4.6.1\n--Pokemon Base Stats & Types--\n1|BULBASAUR|GRASS/POISON|48|27|118|67|38|21|Effect Spore|Heatproof|TM90 (rare)\n";
    #[test]
    fn contextual_stats_unicode_and_machine_links() {
        let text = format!("{HEADER}--Pokemon Movesets--\n001 BULBASAUR -> IVYSAUR\nSPD 38\nSPE 21\nLevel 1 : Heal Block\nEgg Moves:\n - Ice Punch\n--TM Compatibility--\n1 BULBASAUR |TM90 Discharge |HM01 Cut | - |\n");
        let data = parse(&text.replace('\n', "\r\n")).unwrap();
        assert!(data.warnings.is_empty());
        assert_eq!(data.pokemon[0].stats, [48, 27, 118, 67, 38, 21]);
        assert_eq!(data.pokemon[0].moves[1].method, "Egg");
        assert_eq!(
            data.items
                .iter()
                .find(|i| i.name == "TM90")
                .unwrap()
                .move_name
                .as_deref(),
            Some("Discharge")
        );
    }
    #[test]
    fn slot_ranges_and_trainer_item_are_not_conflated() {
        let text = format!("{HEADER}--Trainers Pokemon--\n#1 (Leader)\nNIDORAN♂@Sitrus Berry Lv17, Ability: Klutz - Weather Ball, Fling\n--Wild Pokemon--\nSet #1 - New Bark Town Surfing (rate=15)\nBULBASAUR Lvs 15-25 HP 48\nBULBASAUR Lv10 HP 48\n");
        let data = parse(&text).unwrap();
        assert!(data.warnings.is_empty());
        assert_eq!(data.trainers[0].team[0].pokemon, "NIDORAN♂");
        assert_eq!(data.trainers[0].team[0].ability, "Klutz");
        assert_eq!(data.trainers[0].team[0].moves, ["Weather Ball", "Fling"]);
        assert_eq!(
            data.trainers[0].team[0].item.as_deref(),
            Some("Sitrus Berry")
        );
        assert_eq!(data.encounters[0].location, "New Bark Town");
        assert_eq!(data.encounters[0].slots.len(), 2);
        assert_eq!(data.encounters[0].slots[0].max, 25);
    }
    #[test]
    fn compact_trainer_header_separates_name_and_team() {
        let text = format!("{HEADER}--Trainers Pokemon--\n#8 (Youngster Joey) - TOGEKISS Lv4\n#1 (Rival Silver) - SMOOCHUM Lv14, SHELLDER Lv16, CACNEA Lv18\n");
        let data = parse(&text).unwrap();
        assert!(data.warnings.is_empty());
        assert_eq!(data.trainers[0].id, 8);
        assert_eq!(data.trainers[0].name, "Youngster Joey");
        assert_eq!(data.trainers[0].team.len(), 1);
        let member = &data.trainers[0].team[0];
        assert_eq!(member.pokemon, "TOGEKISS");
        assert_eq!(member.level, 4);
        assert!(member.ability.is_empty());
        assert!(member.moves.is_empty());
        assert!(member.item.is_none());
        assert_eq!(data.trainers[1].name, "Rival Silver");
        assert_eq!(data.trainers[1].team.len(), 3);
        assert_eq!(data.trainers[1].team[2].pokemon, "CACNEA");
        assert_eq!(data.trainers[1].team[2].level, 18);
    }
    #[test]
    fn compact_teams_preserve_unicode_repeated_species_and_item_sources() {
        let text = format!("{HEADER}--Trainers Pokemon--\n#20 (Leader (Rematch)) - NIDORAN♂@Sitrus Berry Lv17, MR. MIME Lv20, HO-OH@King’s Rock Lv41, MR. MIME Lv21\n");
        let data = parse(&text.replace('\n', "\r\n")).unwrap();
        assert!(data.warnings.is_empty());
        let trainer = &data.trainers[0];
        assert_eq!(trainer.name, "Leader (Rematch)");
        assert_eq!(trainer.team.len(), 4);
        assert_eq!(trainer.team[0].pokemon, "NIDORAN♂");
        assert_eq!(trainer.team[2].item.as_deref(), Some("King’s Rock"));
        let item = data
            .items
            .iter()
            .find(|i| i.name == "Sitrus Berry")
            .unwrap();
        assert_eq!(item.sources[0].kind, "trainer");
        assert_eq!(item.sources[0].target, "20");
    }
    #[test]
    fn compact_and_detailed_trainers_can_share_a_log() {
        let text = format!("{HEADER}--Trainers Pokemon--\n#8 (Youngster Joey) - TOGEKISS Lv4\n#9 (Leader (Rematch))\nNIDORAN♀@Sitrus Berry Lv17, Ability: Klutz - Weather Ball, Fling\n#10 (Twins Amy & Mimi) - GASTLY Lv10, PONYTA Lv10\n");
        let data = parse(&text).unwrap();
        assert!(data.warnings.is_empty());
        assert_eq!(
            data.trainers
                .iter()
                .map(|t| t.team.len())
                .collect::<Vec<_>>(),
            [1, 1, 2]
        );
        assert_eq!(data.trainers[1].name, "Leader (Rematch)");
        assert_eq!(data.trainers[1].team[0].ability, "Klutz");
        assert!(data.trainers[2].team[0].moves.is_empty());
    }
    #[test]
    fn damaged_trainers_warn_without_attaching_members_to_previous_battle() {
        let text = format!("{HEADER}--Trainers Pokemon--\n#8 (Youngster Joey) - TOGEKISS Lv4\n#bad header\nBULBASAUR Lv5, Ability: Heatproof - Ice Punch\n#10 (Twins) - GASTLY Lv10, malformed, PONYTA Lv10\n");
        let data = parse(&text).unwrap();
        assert_eq!(data.warnings.len(), 3);
        assert_eq!(data.trainers[0].team.len(), 1);
        assert_eq!(data.trainers[1].name, "Twins");
        assert_eq!(data.trainers[1].team.len(), 2);
    }
    #[test]
    fn damaged_records_warn_and_unknown_sections_survive() {
        let data = parse(&format!("{HEADER}garbage\n--Future Section--\nkeep this\n")).unwrap();
        assert_eq!(data.warnings[0].line, 4);
        assert_eq!(data.unparsed[0].lines, ["keep this"]);
        assert!(parse("not a log").is_err());
    }
}
