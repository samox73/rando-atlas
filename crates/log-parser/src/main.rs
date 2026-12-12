fn main() {
    let result = (|| -> Result<(), Box<dyn std::error::Error>> {
        let path = std::env::args()
            .nth(1)
            .ok_or("Usage: rando-log <randomizer.log> [output.json]")?;
        let text = std::fs::read_to_string(path)?;
        let data = rando_log::parse(&text)?;
        let json = serde_json::to_string_pretty(&data)?;
        if let Some(output) = std::env::args().nth(2) {
            std::fs::write(output, json)?;
        } else {
            println!("{json}");
        }
        eprintln!(
            "Parsed {} Pokémon, {} encounter tables, {} trainers, {} items; {} warnings",
            data.pokemon.len(),
            data.encounters.len(),
            data.trainers.len(),
            data.items.len(),
            data.warnings.len()
        );
        Ok(())
    })();
    if let Err(error) = result {
        eprintln!("{error}");
        std::process::exit(1);
    }
}
