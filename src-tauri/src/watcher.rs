use std::{collections::HashMap, sync::Mutex};
use tauri::{
    AppHandle, Emitter, Manager, WebviewUrl, WebviewWindow, WebviewWindowBuilder, Window,
    WindowEvent,
};

const LABEL: &str = "opponent";

#[derive(Default)]
pub struct Placements(Mutex<HashMap<String, Placement>>);

#[derive(Clone, Copy, Debug, PartialEq)]
struct Placement {
    bounds: [i32; 4],
    maximized: bool,
}

fn parse(text: &str) -> Option<Placement> {
    let values = text
        .split_whitespace()
        .map(str::parse::<i32>)
        .collect::<Result<Vec<_>, _>>()
        .ok()?;
    match values.as_slice() {
        [x, y, w, h] | [x, y, w, h, 0..=1] if *w > 0 && *h > 0 => Some(Placement {
            bounds: [*x, *y, *w, *h],
            maximized: values.get(4) == Some(&1),
        }),
        _ => None,
    }
}

// Keep normal bounds in memory during moves. Avoid writing on every drag event.
fn remember(w: &WebviewWindow, persist: bool) {
    let state = w.state::<Placements>();
    let normal = !w.is_minimized().unwrap_or(true) && w.is_visible().unwrap_or(false);
    let maximized = w.is_maximized().unwrap_or(false);
    let bounds = if normal && !maximized {
        w.outer_position()
            .ok()
            .zip(w.inner_size().ok())
            .filter(|(_, s)| s.width > 0 && s.height > 0)
            .map(|(p, s)| [p.x, p.y, s.width as i32, s.height as i32])
    } else {
        None
    };
    let Ok(mut cache) = state.0.lock() else {
        return;
    };
    if let Some(bounds) = bounds {
        cache.insert(w.label().to_owned(), Placement { bounds, maximized });
    } else if normal && maximized {
        if let Some(saved) = cache.get_mut(w.label()) {
            saved.maximized = true;
        }
    }
    if !persist {
        return;
    }
    let Some(saved) = cache.get(w.label()).copied() else {
        return;
    };
    drop(cache);
    if let Ok(dir) = w.path().app_local_data_dir() {
        let [x, y, width, height] = saved.bounds;
        let _ = std::fs::create_dir_all(&dir);
        let _ = std::fs::write(
            dir.join(format!("{}-placement", w.label())),
            format!("{x} {y} {width} {height} {}", saved.maximized as u8),
        );
    }
}

pub fn show_main(app: &AppHandle) -> tauri::Result<()> {
    if let Some(main) = app.get_webview_window("main") {
        restore(&main, false)?;
    }
    Ok(())
}

// Keep the pop-out independent of main-window minimization. Only the main
// window owns the scanner. Destroying it must also end the companion.
pub fn window_event(window: &Window, event: &WindowEvent) {
    match (window.label(), event) {
        ("main", WindowEvent::Destroyed) => {
            if let Some(panel) = window.get_webview_window(LABEL) {
                let _ = panel.close();
            }
        }
        (LABEL, WindowEvent::Destroyed) => {
            let _ = window.emit_to("main", "opponent-closed", ());
        }
        ("main" | LABEL, WindowEvent::CloseRequested { .. }) => {
            if let Some(w) = window.get_webview_window(window.label()) {
                remember(&w, true);
            }
            if window.label() == "main" {
                if let Some(panel) = window.get_webview_window(LABEL) {
                    remember(&panel, true);
                }
            }
        }
        ("main" | LABEL, WindowEvent::Moved(_) | WindowEvent::Resized(_)) => {
            if let Some(w) = window.get_webview_window(window.label()) {
                remember(&w, false);
            }
        }
        _ => {}
    }
}

// Fixed local URL and instance label. Never grant general window creation
// permissions to the webview.
#[tauri::command]
pub async fn watcher_window(
    app: AppHandle,
    action: String,
    pinned: Option<bool>,
    instance: String,
    wide: Option<bool>,
) -> Result<(), String> {
    if instance.parse::<u128>().is_err() {
        return Err("Invalid companion ID".into());
    }
    let panel = app.get_webview_window(LABEL);
    let wide = wide.unwrap_or(false);
    let (width, height) = if wide { (748., 840.) } else { (356., 720.) };
    match action.as_str() {
        "open" if panel.is_none() => {
            let w = WebviewWindowBuilder::new(
                &app,
                LABEL,
                WebviewUrl::App(format!("index.html#opponent-{instance}").into()),
            )
            .title("Rando Atlas · Battle Assistant")
            .inner_size(width, height)
            .min_inner_size(288., 320.)
            .always_on_top(pinned.unwrap_or(true))
            .focused(false)
            .visible(false)
            .build()
            .map_err(|e| e.to_string())?;
            restore(&w, wide)
        }
        "open" => panel.unwrap().unminimize(),
        "resize" => {
            let w = panel.ok_or("Opponent window closed")?;
            if w.is_maximized().unwrap_or(false) {
                return Ok(());
            }
            if let Ok(Some(m)) = w.current_monitor() {
                let pos = w.outer_position().map_err(|e| e.to_string())?;
                fit(&w, &m, pos, None, wide)
            } else {
                w.set_size(tauri::LogicalSize::new(width, height))
            }
        }
        "close" => panel.map_or(Ok(()), |w| w.close()),
        "pin" => panel
            .ok_or("Opponent window closed")?
            .set_always_on_top(pinned.unwrap_or(true)),
        "atlas" => {
            let main = app.get_webview_window("main").ok_or("Atlas is closed")?;
            main.unminimize().and_then(|_| main.set_focus())
        }
        _ => return Err("Unknown watcher action".into()),
    }
    .map_err(|e| e.to_string())
}

fn restore(w: &WebviewWindow, wide: bool) -> tauri::Result<()> {
    let saved = w.path().app_local_data_dir().ok().and_then(|dir| {
        let read = |file: &str| {
            std::fs::read_to_string(dir.join(file))
                .ok()
                .and_then(|s| parse(&s))
        };
        read(&format!("{}-placement", w.label())).or_else(|| {
            if w.label() == LABEL {
                read("opponent-window")
            } else {
                None
            }
        })
    });
    let prior = saved.and_then(|placement| {
        let [x, y, width, height] = placement.bounds;
        let monitor = w
            .monitor_from_point(x as f64 + 80., y as f64 + 12.)
            .ok()??;
        Some((
            monitor,
            tauri::PhysicalPosition::new(x, y),
            Some((width, height)),
        ))
    });
    if let Some((monitor, pos, size)) = prior.or_else(|| {
        Some((
            w.current_monitor()
                .ok()
                .flatten()
                .or_else(|| w.primary_monitor().ok().flatten())?,
            w.outer_position().ok()?,
            None,
        ))
    }) {
        // An unavailable display or sizing error should never block startup.
        let _ = fit(w, &monitor, pos, size, wide);
    }
    w.show()?;
    remember(w, false);
    if saved.is_some_and(|p| p.maximized) {
        let _ = w.maximize();
    }
    Ok(())
}

// Fit the client area and title bar on the target display, including when
// the previous monitor was removed or the desktop is using DPI scaling.
fn fit(
    w: &tauri::WebviewWindow,
    m: &tauri::Monitor,
    pos: tauri::PhysicalPosition<i32>,
    saved: Option<(i32, i32)>,
    wide: bool,
) -> tauri::Result<()> {
    let area = m.work_area();
    let scaled = |n: f64| (n * m.scale_factor()).round() as u32;
    let (width, height) = saved.unwrap_or_else(|| {
        if w.label() == "main" {
            (scaled(1440.) as i32, scaled(940.) as i32)
        } else if wide {
            (scaled(748.) as i32, scaled(840.) as i32)
        } else {
            (scaled(356.) as i32, scaled(720.) as i32)
        }
    });

    // Move first so the window frame and client size use the destination DPI.
    if saved.is_some() {
        w.set_position(pos)?;
    }
    let outer = w.outer_size()?;
    let inner = w.inner_size()?;
    let frame_x = outer.width.saturating_sub(inner.width);
    let frame_y = outer.height.saturating_sub(inner.height);
    // Windows Snap extends the invisible resize borders outside the work area.
    #[cfg(windows)]
    let border = frame_x / 2;
    #[cfg(not(windows))]
    let border = 0;
    let (min_width, min_height) = if w.label() == "main" {
        (960., 640.)
    } else {
        (288., 320.)
    };
    let (x, width) = fit_axis(
        pos.x,
        width,
        area.position.x,
        area.size.width,
        scaled(min_width),
        frame_x,
        border,
        border,
    );
    let (y, height) = fit_axis(
        pos.y,
        height,
        area.position.y,
        area.size.height,
        scaled(min_height),
        frame_y,
        0,
        border,
    );
    w.set_size(tauri::PhysicalSize::new(width, height))?;
    w.set_position(tauri::PhysicalPosition::new(x, y))
}

fn fit_axis(
    pos: i32,
    size: i32,
    start: i32,
    available: u32,
    min: u32,
    frame: u32,
    before: u32,
    after: u32,
) -> (i32, u32) {
    let space = available
        .saturating_add(before + after)
        .saturating_sub(frame);
    let size = (size.max(0) as u32).max(min).min(space);
    let first = start - before as i32;
    (pos.clamp(first, first + (space - size) as i32), size)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn reads_old_and_new_placements() {
        assert_eq!(
            parse("-922 242 791 840").unwrap().bounds,
            [-922, 242, 791, 840]
        );
        assert!(parse("20 10 1000 800 1").unwrap().maximized);
        assert!(parse("0 10 -30 50").is_none());
        assert!(parse("1 2 3").is_none());
    }
    #[test]
    fn keeps_snapped_edges_and_fits_smaller_displays() {
        assert_eq!(fit_axis(-7, 983, 0, 2560, 960, 14, 7, 7), (-7, 983));
        assert_eq!(fit_axis(1853, 689, 0, 2560, 288, 14, 7, 7), (1853, 689));
        assert_eq!(
            fit_axis(-1500, 1000, -1920, 1920, 960, 14, 7, 7),
            (-1500, 1000)
        );
        assert_eq!(fit_axis(2000, 1440, 0, 1280, 960, 14, 7, 7), (-7, 1280));
        assert_eq!(fit_axis(-10, 1360, 0, 1080, 320, 40, 0, 7), (0, 1047));
    }
}
