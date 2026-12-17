#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod emulator;
mod pk4;
mod watcher;

#[tauri::command]
async fn read_foe(
    state: tauri::State<'_, emulator::Emulator>,
) -> Result<emulator::FoeReading, String> {
    let emulator = state.inner().clone();
    tauri::async_runtime::spawn_blocking(move || emulator::poll(&emulator))
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
async fn read_party(
    state: tauri::State<'_, emulator::Emulator>,
) -> Result<emulator::PartyReading, String> {
    let emulator = state.inner().clone();
    tauri::async_runtime::spawn_blocking(move || emulator::poll_party(&emulator))
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
async fn parse_log(text: String) -> Result<rando_log::Dataset, String> {
    tauri::async_runtime::spawn_blocking(move || rando_log::parse(&text))
        .await
        .map_err(|e| e.to_string())?
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(emulator::Emulator::default())
        .manage(watcher::Placements::default())
        .setup(|app| {
            watcher::show_main(app.handle())?;
            Ok(())
        })
        .on_window_event(watcher::window_event)
        .invoke_handler(tauri::generate_handler![
            watcher::watcher_window,
            parse_log,
            export_json,
            scan_monitors,
            scan_capture,
            read_foe,
            read_party
        ])
        .run(tauri::generate_context!())
        .expect("Unable to start Rando Atlas");
}

#[tauri::command]
async fn scan_monitors() -> Result<Vec<(u32, String)>, String> {
    tauri::async_runtime::spawn_blocking(|| {
        xcap::Monitor::all().map_err(|e| e.to_string())?.iter().map(|m|
            Ok((m.id().map_err(|e|e.to_string())?, m.name().map_err(|e|e.to_string())?))
        ).collect()
    }).await.map_err(|e|e.to_string())?
}
#[tauri::command]
async fn scan_capture(id: u32, region: Option<[u32;4]>) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        use base64::Engine;
        let monitor=xcap::Monitor::all().map_err(|e|e.to_string())?.into_iter().find(|m|m.id().ok()==Some(id)).ok_or("Monitor no longer available")?;
        let image=if let Some([x,y,w,h])=region {
            if w==0 || h==0 || w as u64*h as u64>1_000_000 { return Err("Select a small region around the opponent name".into()); }
            monitor.capture_region(x,y,w,h).map_err(|e|e.to_string())?
        }else{monitor.capture_image().map_err(|e|e.to_string())?};
        let mut bytes=std::io::Cursor::new(Vec::new());
        image.write_to(&mut bytes,xcap::image::ImageFormat::Png).map_err(|e|e.to_string())?;
        Ok(format!("data:image/png;base64,{}",base64::engine::general_purpose::STANDARD.encode(bytes.into_inner())))
    }).await.map_err(|e|e.to_string())?
}

#[tauri::command]
async fn export_json(app: tauri::AppHandle, text: String) -> Result<(), String> {
    use tauri_plugin_dialog::DialogExt;
    tauri::async_runtime::spawn_blocking(move || {
        if let Some(path) = app
            .dialog()
            .file()
            .add_filter("JSON", &["json"])
            .set_file_name("rando-atlas.json")
            .blocking_save_file()
        {
            let path = path.into_path().map_err(|e| e.to_string())?;
            std::fs::write(path, text).map_err(|e| e.to_string())?;
        }
        Ok(())
    })
    .await
    .map_err(|e| e.to_string())?
}
