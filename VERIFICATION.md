# PoC verification

Verified against the supplied HeartGold ZX 4.6.1 log:

- 505 Pokémon/forms, 857 encounter tables, 737 trainers, 309 items, 27 shops.
- No malformed-record warnings on this input.
- Three Rust parser tests and three TypeScript model/schema tests passed.
- TypeScript compilation and Vite production build passed.
- Windows x64 release binary built with cargo-xwin and MSVC target, then tested on Windows through WebView2 using the original `.log` and native Rust command.
- Windows and browser interaction checks passed: all 505 rows, full multi-column sorted order, combined stat filters, Pokémon/machine/location/trainer links, Back navigation, comparison, and remembered import. No page errors.
- Linux x64 release binary built on Ubuntu 26.04.1. Dynamic libraries resolved and the application remained running in an Xvfb startup smoke test. The virtual display emitted GDK/Mesa warnings; full Linux UI interactions were not automated.
- The native save-file export dialog and Linux installer formats were not automated. The CI workflow is provided but has not been run remotely.

Screenshots from UI checks are under `.preview/`. Test profiles and exported user data stay there and are ignored by Git. Development servers and test application processes were stopped after verification.

Build environment added for this task: portable Node under the parent `.rando-tools` folder; Rust and cargo-xwin in the existing WSL Ubuntu user's home; WSL compiler/GTK/WebKit/LLVM/Xvfb packages. The Windows system PATH was not changed.
