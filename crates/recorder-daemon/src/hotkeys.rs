//! Global Win32 hotkey registration and event pumping via `global-hotkey`.
//!
//! Runs a dedicated message-pump thread owning [`GlobalHotKeyManager`] because Windows
//! delivers `WM_HOTKEY` only to the thread that registered the hotkeys.

use core_types::HotkeySettings;
use crossbeam_channel::{bounded, Receiver, Sender};
use global_hotkey::hotkey::HotKey;
use global_hotkey::{GlobalHotKeyEvent, GlobalHotKeyManager, HotKeyState};
use std::collections::HashMap;
use std::str::FromStr;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::thread::{self, JoinHandle};
use std::time::{Duration, Instant};
use tracing::{debug, info, warn};
#[cfg(windows)]
use windows::Win32::UI::WindowsAndMessaging::{
    DispatchMessageW, PeekMessageW, TranslateMessage, MSG, PM_REMOVE,
};

/// Logical action triggered when a user presses a global shortcut.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub enum HotkeyAction {
    SaveClip,
    ToggleSession,
    AddBookmark,
    ToggleMicMute,
    TogglePrivacyMode,
}

/// A hotkey press stamped when the backend received it.
///
/// The daemon can block for minutes while writing a large replay clip; presses that
/// were queued during that time must not fire afterwards as duplicate saves.
#[derive(Debug, Clone, Copy)]
pub struct HotkeyPress {
    pub action: HotkeyAction,
    pub at: Instant,
}

impl HotkeyPress {
    fn now(action: HotkeyAction) -> Self {
        Self {
            action,
            at: Instant::now(),
        }
    }
}

enum HotkeyControl {
    Rebind(HotkeySettings),
    Stop,
}

/// Parses user-friendly hotkey text (e.g., `"F9"`, `"Ctrl+Shift+M"`, `"Ctrl+Shift+P"`) into `HotKey`.
pub fn parse_hotkey_binding(raw: &str) -> Result<HotKey, String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Err("Empty hotkey string".to_string());
    }
    let normalized = trimmed
        .split('+')
        .map(|tok| match tok.trim().to_ascii_lowercase().as_str() {
            "ctrl" => "control".to_string(),
            "win" | "super" => "meta".to_string(),
            other => other.to_string(),
        })
        .collect::<Vec<_>>()
        .join("+");

    HotKey::from_str(&normalized).map_err(|e| format!("Invalid hotkey '{raw}': {e}"))
}

/// Dedicated background hotkey listener delivering [`HotkeyAction`] events.
pub struct GlobalHotkeyService {
    cmd_tx: Sender<HotkeyControl>,
    stop_flag: Arc<AtomicBool>,
    thread: Option<JoinHandle<()>>,
}

impl GlobalHotkeyService {
    /// Starts the global hotkey Win32 message-pump thread and registers `initial` bindings.
    pub fn start(
        initial: HotkeySettings,
        action_tx: Sender<HotkeyPress>,
    ) -> Result<Self, String> {
        let (cmd_tx, cmd_rx) = bounded::<HotkeyControl>(16);
        let stop_flag = Arc::new(AtomicBool::new(false));
        let stop_clone = Arc::clone(&stop_flag);

        let thread = thread::Builder::new()
            .name("rustclip-hotkeys".to_string())
            .spawn(move || run_hotkey_loop(initial, cmd_rx, action_tx, stop_clone))
            .map_err(|e| format!("Spawn hotkey thread failed: {e}"))?;

        Ok(Self {
            cmd_tx,
            stop_flag,
            thread: Some(thread),
        })
    }

    /// Re-registers global hotkeys live after settings change.
    pub fn rebind(&self, settings: HotkeySettings) {
        let _ = self.cmd_tx.send(HotkeyControl::Rebind(settings));
    }

    /// Stops the hotkey message-pump thread and unregisters all shortcuts.
    pub fn stop(mut self) {
        self.shutdown_inner();
    }

    fn shutdown_inner(&mut self) {
        self.stop_flag.store(true, Ordering::SeqCst);
        let _ = self.cmd_tx.send(HotkeyControl::Stop);
        if let Some(h) = self.thread.take() {
            let _ = h.join();
        }
    }
}

impl Drop for GlobalHotkeyService {
    fn drop(&mut self) {
        self.shutdown_inner();
    }
}

fn run_hotkey_loop(
    initial: HotkeySettings,
    cmd_rx: Receiver<HotkeyControl>,
    action_tx: Sender<HotkeyPress>,
    stop_flag: Arc<AtomicBool>,
) {
    #[cfg(target_os = "linux")]
    let is_wayland = std::env::var_os("WAYLAND_DISPLAY").is_some();
    #[cfg(target_os = "linux")]
    let portal_active = Arc::new(AtomicBool::new(false));
    // On Wayland only the GlobalShortcuts portal is authoritative; X11 `global-hotkey`
    // would register on XWayland and never see native Wayland key presses.
    #[cfg(target_os = "linux")]
    let _portal_guard = if is_wayland {
        spawn_linux_portal_shortcuts(
            &initial,
            action_tx.clone(),
            Arc::clone(&stop_flag),
            Arc::clone(&portal_active),
        )
    } else {
        None
    };

    #[cfg(target_os = "linux")]
    let manager = if is_wayland {
        None
    } else {
        match GlobalHotKeyManager::new() {
            Ok(m) => Some(m),
            Err(err) => {
                warn!("GlobalHotKeyManager unavailable: {err}");
                None
            }
        }
    };
    #[cfg(not(target_os = "linux"))]
    let manager = match GlobalHotKeyManager::new() {
        Ok(m) => Some(m),
        Err(err) => {
            warn!("GlobalHotKeyManager unavailable: {err}");
            None
        }
    };

    // The evdev listener is a fallback only: it must never run alongside the portal,
    // otherwise a single physical key press delivers two SaveClip actions.
    #[cfg(target_os = "linux")]
    let _evdev_guard = if is_wayland || manager.is_none() {
        spawn_linux_evdev_fallback(
            &initial,
            action_tx.clone(),
            Arc::clone(&stop_flag),
            Arc::clone(&portal_active),
        )
    } else {
        None
    };

    let mut registered: HashMap<u32, (HotKey, HotkeyAction)> = HashMap::new();
    if let Some(mgr) = manager.as_ref() {
        apply_bindings(mgr, &initial, &mut registered);
    }

    let event_rx = GlobalHotKeyEvent::receiver();

    while !stop_flag.load(Ordering::Relaxed) {
        // Pump Win32 message queue on this thread so RegisterHotKey WM_HOTKEY fires.
        #[cfg(windows)]
        {
            let mut msg = MSG::default();
            while unsafe { PeekMessageW(&mut msg, None, 0, 0, PM_REMOVE) }.as_bool() {
                let _ = unsafe { TranslateMessage(&msg) };
                unsafe { DispatchMessageW(&msg) };
            }
        }

        while let Ok(evt) = event_rx.try_recv() {
            if evt.state == HotKeyState::Pressed {
                if let Some((_, action)) = registered.get(&evt.id) {
                    debug!("Global hotkey triggered: {:?}", action);
                    let _ = action_tx.try_send(HotkeyPress::now(*action));
                }
            }
        }

        while let Ok(cmd) = cmd_rx.try_recv() {
            match cmd {
                HotkeyControl::Rebind(new_cfg) => {
                    if let Some(mgr) = manager.as_ref() {
                        apply_bindings(mgr, &new_cfg, &mut registered);
                    }
                }
                HotkeyControl::Stop => {
                    if let Some(mgr) = manager.as_ref() {
                        unregister_all_map(mgr, &mut registered);
                    }
                    return;
                }
            }
        }

        thread::sleep(Duration::from_millis(12));
    }

    if let Some(mgr) = manager.as_ref() {
        unregister_all_map(mgr, &mut registered);
    }
}

#[cfg(target_os = "linux")]
fn spawn_linux_portal_shortcuts(
    initial: &HotkeySettings,
    action_tx: Sender<HotkeyPress>,
    stop_flag: Arc<AtomicBool>,
    portal_active: Arc<AtomicBool>,
) -> Option<JoinHandle<()>> {
    use ashpd::desktop::global_shortcuts::{GlobalShortcuts, NewShortcut};
    let cfg = initial.clone();
    thread::Builder::new()
        .name("ikoch-wayland-hotkeys".to_string())
        .spawn(move || {
            let Ok(rt) = tokio::runtime::Builder::new_current_thread()
                .enable_all()
                .build()
            else {
                return;
            };
            rt.block_on(async move {
                let proxy = match GlobalShortcuts::new().await {
                    Ok(p) => p,
                    Err(e) => {
                        warn!("Wayland GlobalShortcuts portal unavailable ({e}); using X11/UI/tray fallback");
                        return;
                    }
                };
                let session = match proxy.create_session().await {
                    Ok(s) => s,
                    Err(e) => {
                        warn!("Wayland GlobalShortcuts create_session failed ({e}); using X11/UI/tray fallback");
                        return;
                    }
                };
                let shortcuts = [
                    NewShortcut::new("save_clip", "Save Instant Replay Clip")
                        .preferred_trigger(Some(cfg.save_clip.as_str())),
                    NewShortcut::new("toggle_session", "Start / Stop Session Recording")
                        .preferred_trigger(Some(cfg.toggle_session.as_str())),
                    NewShortcut::new("add_bookmark", "Add Bookmark Marker")
                        .preferred_trigger(Some(cfg.add_bookmark.as_str())),
                    NewShortcut::new("toggle_mic_mute", "Mute / Unmute Microphone")
                        .preferred_trigger(Some(cfg.toggle_mic_mute.as_str())),
                    NewShortcut::new("toggle_privacy", "Toggle Privacy Mode")
                        .preferred_trigger(Some(cfg.toggle_privacy_mode.as_str())),
                ];
                if let Err(e) = proxy.bind_shortcuts(&session, &shortcuts, None).await {
                    warn!("Wayland GlobalShortcuts bind_shortcuts unsupported or declined ({e}); using X11/UI/tray fallback");
                    return;
                }
                portal_active.store(true, Ordering::SeqCst);
                info!("Registered Wayland GlobalShortcuts portal bindings");
                let mut stream = match proxy.receive_activated().await {
                    Ok(s) => s,
                    Err(e) => {
                        warn!("Wayland GlobalShortcuts receive_activated failed ({e})");
                        portal_active.store(false, Ordering::SeqCst);
                        return;
                    }
                };
                use futures_util::StreamExt;
                while !stop_flag.load(Ordering::Relaxed) {
                    tokio::select! {
                        maybe_evt = stream.next() => {
                            let Some(evt) = maybe_evt else { break };
                            let action = match evt.shortcut_id() {
                                "save_clip" => Some(HotkeyAction::SaveClip),
                                "toggle_session" => Some(HotkeyAction::ToggleSession),
                                "add_bookmark" => Some(HotkeyAction::AddBookmark),
                                "toggle_mic_mute" => Some(HotkeyAction::ToggleMicMute),
                                "toggle_privacy" => Some(HotkeyAction::TogglePrivacyMode),
                                _ => None,
                            };
                            if let Some(act) = action {
                                let _ = action_tx.try_send(HotkeyPress::now(act));
                            }
                        }
                        _ = tokio::time::sleep(Duration::from_millis(100)) => {}
                    }
                }
                portal_active.store(false, Ordering::SeqCst);
            });
        })
        .ok()
}

#[allow(dead_code)]
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
struct EvdevBinding {
    ctrl: bool,
    shift: bool,
    alt: bool,
    code: u16,
}

#[allow(dead_code)]
fn parse_evdev_binding(raw: &str) -> Option<EvdevBinding> {
    let mut ctrl = false;
    let mut shift = false;
    let mut alt = false;
    let mut key_code = None;

    for part in raw.split('+').map(|s| s.trim().to_ascii_lowercase()) {
        match part.as_str() {
            "ctrl" | "control" => ctrl = true,
            "shift" => shift = true,
            "alt" => alt = true,
            "f1" => key_code = Some(59),
            "f2" => key_code = Some(60),
            "f3" => key_code = Some(61),
            "f4" => key_code = Some(62),
            "f5" => key_code = Some(63),
            "f6" => key_code = Some(64),
            "f7" => key_code = Some(65),
            "f8" => key_code = Some(66),
            "f9" => key_code = Some(67),
            "f10" => key_code = Some(68),
            "f11" => key_code = Some(87),
            "f12" => key_code = Some(88),
            "p" => key_code = Some(25),
            "m" => key_code = Some(50),
            "r" => key_code = Some(19),
            "s" => key_code = Some(31),
            "b" => key_code = Some(48),
            "insert" => key_code = Some(110),
            "delete" => key_code = Some(111),
            "space" => key_code = Some(57),
            _ => return None,
        }
    }
    key_code.map(|code| EvdevBinding {
        ctrl,
        shift,
        alt,
        code,
    })
}

#[cfg(target_os = "linux")]
fn spawn_linux_evdev_fallback(
    initial: &HotkeySettings,
    action_tx: Sender<HotkeyPress>,
    stop_flag: Arc<AtomicBool>,
    portal_active: Arc<AtomicBool>,
) -> Option<JoinHandle<()>> {
    use std::fs::{self, OpenOptions};
    use std::io::Read;
    use std::os::unix::fs::OpenOptionsExt;

    const O_NONBLOCK: i32 = 0o4000;
    const EV_KEY: u16 = 1;
    const KEY_LEFTCTRL: u16 = 29;
    const KEY_RIGHTCTRL: u16 = 97;
    const KEY_LEFTSHIFT: u16 = 42;
    const KEY_RIGHTSHIFT: u16 = 54;
    const KEY_LEFTALT: u16 = 56;
    const KEY_RIGHTALT: u16 = 100;

    let bindings: Vec<(EvdevBinding, HotkeyAction)> = [
        (&initial.save_clip, HotkeyAction::SaveClip),
        (&initial.toggle_session, HotkeyAction::ToggleSession),
        (&initial.add_bookmark, HotkeyAction::AddBookmark),
        (&initial.toggle_mic_mute, HotkeyAction::ToggleMicMute),
        (&initial.toggle_privacy_mode, HotkeyAction::TogglePrivacyMode),
    ]
    .into_iter()
    .filter_map(|(s, act)| parse_evdev_binding(s).map(|b| (b, act)))
    .collect();

    if bindings.is_empty() {
        return None;
    }

    thread::Builder::new()
        .name("ikoch-linux-evdev-hotkeys".to_string())
        .spawn(move || {
            // Let the GlobalShortcuts portal bind first. When it becomes active the evdev
            // listener stays idle, so one physical key press can never be delivered twice.
            let grace_deadline = std::time::Instant::now() + Duration::from_millis(2500);
            while !stop_flag.load(Ordering::Relaxed)
                && !portal_active.load(Ordering::SeqCst)
                && std::time::Instant::now() < grace_deadline
            {
                thread::sleep(Duration::from_millis(50));
            }
            if portal_active.load(Ordering::SeqCst) {
                info!("Linux evdev hotkey fallback idle (GlobalShortcuts portal is active)");
            }
            let Ok(entries) = fs::read_dir("/dev/input") else {
                return;
            };
            let mut files = Vec::new();
            for entry in entries.flatten() {
                let path = entry.path();
                let is_event = path
                    .file_name()
                    .and_then(|n| n.to_str())
                    .is_some_and(|n| n.starts_with("event"));
                if !is_event {
                    continue;
                }
                if let Ok(f) = OpenOptions::new()
                    .read(true)
                    .custom_flags(O_NONBLOCK)
                    .open(&path)
                {
                    files.push(f);
                }
            }

            if files.is_empty() {
                info!(
                    "Linux evdev hotkey fallback inactive (no read access to /dev/input/event*; \
                     add user to 'input' group for global Wayland hotkeys if portal is unsupported)"
                );
                return;
            }

            info!(
                "Linux evdev hotkey fallback listening on {} /dev/input/event* device(s)",
                files.len()
            );

            let mut ctrl = false;
            let mut shift = false;
            let mut alt = false;
            let mut buf = [0u8; 24];

            while !stop_flag.load(Ordering::Relaxed) {
                for f in &mut files {
                    while f.read_exact(&mut buf).is_ok() {
                        let ev_type = u16::from_ne_bytes([buf[16], buf[17]]);
                        let code = u16::from_ne_bytes([buf[18], buf[19]]);
                        let value = i32::from_ne_bytes([buf[20], buf[21], buf[22], buf[23]]);
                        if ev_type != EV_KEY {
                            continue;
                        }
                        let pressed = value != 0;
                        match code {
                            KEY_LEFTCTRL | KEY_RIGHTCTRL => ctrl = pressed,
                            KEY_LEFTSHIFT | KEY_RIGHTSHIFT => shift = pressed,
                            KEY_LEFTALT | KEY_RIGHTALT => alt = pressed,
                            _ if value == 1 => {
                                if portal_active.load(Ordering::SeqCst) {
                                    continue;
                                }
                                for (b, act) in &bindings {
                                    if b.code == code
                                        && b.ctrl == ctrl
                                        && b.shift == shift
                                        && b.alt == alt
                                    {
                                        let _ = action_tx.try_send(HotkeyPress::now(*act));
                                    }
                                }
                            }
                            _ => {}
                        }
                    }
                }
                thread::sleep(Duration::from_millis(15));
            }
        })
        .ok()
}

fn unregister_all_map(
    manager: &GlobalHotKeyManager,
    registered: &mut HashMap<u32, (HotKey, HotkeyAction)>,
) {
    let hotkeys: Vec<HotKey> = registered.values().map(|(hk, _)| *hk).collect();
    if !hotkeys.is_empty() {
        let _ = manager.unregister_all(&hotkeys);
    }
    registered.clear();
}

fn apply_bindings(
    manager: &GlobalHotKeyManager,
    cfg: &HotkeySettings,
    registered: &mut HashMap<u32, (HotKey, HotkeyAction)>,
) {
    unregister_all_map(manager, registered);

    let specs = [
        (&cfg.save_clip, HotkeyAction::SaveClip),
        (&cfg.toggle_session, HotkeyAction::ToggleSession),
        (&cfg.add_bookmark, HotkeyAction::AddBookmark),
        (&cfg.toggle_mic_mute, HotkeyAction::ToggleMicMute),
        (&cfg.toggle_privacy_mode, HotkeyAction::TogglePrivacyMode),
    ];

    for (binding, action) in specs {
        let Ok(hk) = parse_hotkey_binding(binding) else {
            debug!("Skipping unparsed hotkey '{binding}' for {:?}", action);
            continue;
        };
        match manager.register(hk) {
            Ok(()) => {
                info!("Registered global hotkey '{}' -> {:?}", binding, action);
                registered.insert(hk.id(), (hk, action));
            }
            Err(err) => {
                warn!("Could not register global hotkey '{binding}' ({:?}): {err}", action);
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_default_hotkey_strings() -> Result<(), String> {
        let f9 = parse_hotkey_binding("F9")?;
        let f10 = parse_hotkey_binding("F10")?;
        let f8 = parse_hotkey_binding("F8")?;
        let mute = parse_hotkey_binding("Ctrl+Shift+M")?;
        let priv_hk = parse_hotkey_binding("Ctrl+Shift+P")?;

        assert_ne!(f9.id(), f10.id());
        assert_ne!(f8.id(), f9.id());
        assert_ne!(mute.id(), priv_hk.id());
        assert!(parse_hotkey_binding("").is_err());
        Ok(())
    }

    #[test]
    fn parse_evdev_binding_handles_modifiers_and_fn_keys() {
        assert_eq!(
            parse_evdev_binding("F9"),
            Some(EvdevBinding {
                ctrl: false,
                shift: false,
                alt: false,
                code: 67,
            })
        );
        assert_eq!(
            parse_evdev_binding("Ctrl+Shift+P"),
            Some(EvdevBinding {
                ctrl: true,
                shift: true,
                alt: false,
                code: 25,
            })
        );
        assert!(parse_evdev_binding("").is_none());
    }
}
