//! Platform-specific "toddler lock".
//!
//! While Click Clack is focused, only letters (A–Z) and numbers (0–9, including
//! the numpad) reach anything; every other key is swallowed by the operating
//! system hook before the OS or other apps can act on it.
//!
//! - **macOS:** a Quartz event tap (needs the Accessibility permission) drops
//!   every key except letters and numbers, strips Cmd/Ctrl/Option/Fn from those
//!   (so Cmd+Q arrives as a plain "Q"), and drops modifier, media, brightness,
//!   Mission Control and Fn/globe keys. Presentation options additionally hide
//!   the Dock and menu bar and disable app switching.
//! - **Windows:** a low-level keyboard hook does the same allow-listing. Only
//!   Ctrl+Alt+Del and Win+L, which Windows reserves, still get through.
//! - **Linux:** an active keyboard grab routes every key to Click Clack, so
//!   desktop shortcuts never fire. Fully effective on X11; Wayland compositors
//!   may still handle some shortcuts.
//!
//! Safety valve: the guard only works while the frontend keeps sending a
//! heartbeat. If the app ever hangs, the keyboard is released within seconds.

use std::sync::atomic::{AtomicBool, AtomicU64, AtomicU8, Ordering};
use std::time::{SystemTime, UNIX_EPOCH};

use tauri::WebviewWindow;

const HEARTBEAT_TIMEOUT_MS: u64 = 3000;

static ACTIVE: AtomicBool = AtomicBool::new(false);
static FOCUSED: AtomicBool = AtomicBool::new(false);
static LAST_HEARTBEAT_MS: AtomicU64 = AtomicU64::new(0);
static STATUS: AtomicU8 = AtomicU8::new(KeyboardGuard::Off as u8);

/// How much of the keyboard Click Clack currently controls.
#[derive(Clone, Copy, PartialEq, Eq)]
#[repr(u8)]
pub enum KeyboardGuard {
    Off = 0,
    Active = 1,
    NeedsPermission = 2,
    Limited = 3,
    Unavailable = 4,
}

impl KeyboardGuard {
    pub fn as_str(self) -> &'static str {
        match self {
            KeyboardGuard::Off => "off",
            KeyboardGuard::Active => "active",
            KeyboardGuard::NeedsPermission => "needs-permission",
            KeyboardGuard::Limited => "limited",
            KeyboardGuard::Unavailable => "unavailable",
        }
    }

    fn from_u8(value: u8) -> Self {
        match value {
            1 => KeyboardGuard::Active,
            2 => KeyboardGuard::NeedsPermission,
            3 => KeyboardGuard::Limited,
            4 => KeyboardGuard::Unavailable,
            _ => KeyboardGuard::Off,
        }
    }
}

fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

#[allow(dead_code)]
fn set_status(status: KeyboardGuard) {
    STATUS.store(status as u8, Ordering::SeqCst);
}

pub fn status() -> KeyboardGuard {
    KeyboardGuard::from_u8(STATUS.load(Ordering::SeqCst))
}

/// Called by the frontend about once a second to prove it is alive.
pub fn heartbeat() {
    LAST_HEARTBEAT_MS.store(now_ms(), Ordering::Relaxed);
}

pub fn set_focused(focused: bool) {
    FOCUSED.store(focused, Ordering::SeqCst);
    platform::focus_changed(focused);
}

/// True when keys should be filtered: lock engaged and the app is alive.
#[allow(dead_code)]
fn guarding() -> bool {
    ACTIVE.load(Ordering::Relaxed)
        && now_ms().saturating_sub(LAST_HEARTBEAT_MS.load(Ordering::Relaxed)) < HEARTBEAT_TIMEOUT_MS
}

pub fn engage(window: &WebviewWindow) {
    ACTIVE.store(true, Ordering::SeqCst);
    FOCUSED.store(true, Ordering::SeqCst);
    platform::engage(window);
}

pub fn disengage() {
    ACTIVE.store(false, Ordering::SeqCst);
    platform::disengage();
}

#[cfg(target_os = "macos")]
mod platform {
    use std::ffi::c_void;
    use std::ptr::null_mut;
    use std::sync::atomic::{AtomicPtr, Ordering};
    use std::time::Duration;

    use core_foundation::base::TCFType;
    use core_foundation::boolean::CFBoolean;
    use core_foundation::dictionary::CFDictionary;
    use core_foundation::string::CFString;
    use objc2::MainThreadMarker;
    use objc2_app_kit::{NSApplication, NSApplicationPresentationOptions};
    use tauri::WebviewWindow;

    use super::{guarding, set_status, KeyboardGuard, FOCUSED};

    type CGEventRef = *mut c_void;
    type CFMachPortRef = *mut c_void;
    type CFRunLoopSourceRef = *mut c_void;
    type CFRunLoopRef = *mut c_void;
    type CFStringRef = *const c_void;
    type TapCallback = extern "C" fn(*mut c_void, u32, CGEventRef, *mut c_void) -> CGEventRef;

    #[link(name = "CoreGraphics", kind = "framework")]
    extern "C" {
        fn CGEventTapCreate(
            tap: u32,
            place: u32,
            options: u32,
            events_of_interest: u64,
            callback: TapCallback,
            user_info: *mut c_void,
        ) -> CFMachPortRef;
        fn CGEventTapEnable(tap: CFMachPortRef, enable: bool);
        fn CGEventGetIntegerValueField(event: CGEventRef, field: u32) -> i64;
        fn CGEventGetFlags(event: CGEventRef) -> u64;
        fn CGEventSetFlags(event: CGEventRef, flags: u64);
    }

    #[link(name = "CoreFoundation", kind = "framework")]
    extern "C" {
        fn CFMachPortCreateRunLoopSource(
            allocator: *const c_void,
            port: CFMachPortRef,
            order: isize,
        ) -> CFRunLoopSourceRef;
        fn CFRunLoopGetCurrent() -> CFRunLoopRef;
        fn CFRunLoopAddSource(rl: CFRunLoopRef, source: CFRunLoopSourceRef, mode: CFStringRef);
        fn CFRunLoopRun();
        static kCFRunLoopCommonModes: CFStringRef;
    }

    #[link(name = "ApplicationServices", kind = "framework")]
    extern "C" {
        fn AXIsProcessTrusted() -> bool;
        fn AXIsProcessTrustedWithOptions(options: *const c_void) -> bool;
    }

    const HID_EVENT_TAP: u32 = 0;
    const SESSION_EVENT_TAP: u32 = 1;
    const HEAD_INSERT: u32 = 0;
    const TAP_DEFAULT: u32 = 0;

    const KEY_DOWN: u32 = 10;
    const KEY_UP: u32 = 11;
    const FLAGS_CHANGED: u32 = 12;
    const SYSTEM_DEFINED: u32 = 14; // media, brightness, eject…
    const TAP_DISABLED_BY_TIMEOUT: u32 = 0xFFFF_FFFE;
    const TAP_DISABLED_BY_USER_INPUT: u32 = 0xFFFF_FFFF;

    const KEYCODE_FIELD: u32 = 9;
    const FLAG_CONTROL: u64 = 0x0004_0000;
    const FLAG_OPTION: u64 = 0x0008_0000;
    const FLAG_COMMAND: u64 = 0x0010_0000;
    const FLAG_FN: u64 = 0x0080_0000;

    /// ANSI virtual key codes for A–Z, 0–9 and keypad 0–9.
    const ALLOWED_KEYCODES: &[i64] = &[
        0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 11, 12, 13, 14, 15, 16, 17, // letters
        31, 32, 34, 35, 37, 38, 40, 45, 46, // letters
        18, 19, 20, 21, 22, 23, 25, 26, 28, 29, // digits
        82, 83, 84, 85, 86, 87, 88, 89, 91, 92, // keypad digits
    ];

    static TAP: AtomicPtr<c_void> = AtomicPtr::new(null_mut());

    extern "C" fn tap_callback(
        _proxy: *mut c_void,
        event_type: u32,
        event: CGEventRef,
        _user_info: *mut c_void,
    ) -> CGEventRef {
        if event_type == TAP_DISABLED_BY_TIMEOUT || event_type == TAP_DISABLED_BY_USER_INPUT {
            let tap = TAP.load(Ordering::SeqCst);
            if !tap.is_null() {
                unsafe { CGEventTapEnable(tap, true) };
            }
            return event;
        }
        if !guarding() || !FOCUSED.load(Ordering::Relaxed) {
            return event;
        }
        match event_type {
            KEY_DOWN | KEY_UP => {
                let keycode = unsafe { CGEventGetIntegerValueField(event, KEYCODE_FIELD) };
                if ALLOWED_KEYCODES.contains(&keycode) {
                    unsafe {
                        let flags = CGEventGetFlags(event);
                        CGEventSetFlags(event, flags & !(FLAG_COMMAND | FLAG_CONTROL | FLAG_OPTION | FLAG_FN));
                    }
                    event
                } else {
                    null_mut()
                }
            }
            FLAGS_CHANGED | SYSTEM_DEFINED => null_mut(),
            _ => event,
        }
    }

    fn create_tap() -> CFMachPortRef {
        let mask = (1u64 << KEY_DOWN) | (1u64 << KEY_UP) | (1u64 << FLAGS_CHANGED) | (1u64 << SYSTEM_DEFINED);
        for location in [HID_EVENT_TAP, SESSION_EVENT_TAP] {
            let tap = unsafe {
                CGEventTapCreate(location, HEAD_INSERT, TAP_DEFAULT, mask, tap_callback, null_mut())
            };
            if !tap.is_null() {
                return tap;
            }
        }
        null_mut()
    }

    /// Shows the system "allow Accessibility" prompt if not yet granted.
    fn request_accessibility() -> bool {
        let key = CFString::new("AXTrustedCheckOptionPrompt");
        let options = CFDictionary::from_CFType_pairs(&[(key.as_CFType(), CFBoolean::true_value().as_CFType())]);
        unsafe { AXIsProcessTrustedWithOptions(options.as_concrete_TypeRef() as *const c_void) }
    }

    pub fn engage(_window: &WebviewWindow) {
        // `setup` runs on the main thread, which AppKit requires.
        if let Some(mtm) = MainThreadMarker::new() {
            NSApplication::sharedApplication(mtm).setPresentationOptions(
                NSApplicationPresentationOptions::HideDock
                    | NSApplicationPresentationOptions::HideMenuBar
                    | NSApplicationPresentationOptions::DisableAppleMenu
                    | NSApplicationPresentationOptions::DisableProcessSwitching
                    | NSApplicationPresentationOptions::DisableHideApplication,
            );
        }

        if !request_accessibility() {
            set_status(KeyboardGuard::NeedsPermission);
        }
        std::thread::spawn(|| {
            // Wait for the grown-up to grant Accessibility, then install the tap.
            let tap = loop {
                if unsafe { AXIsProcessTrusted() } {
                    let tap = create_tap();
                    if !tap.is_null() {
                        break tap;
                    }
                    set_status(KeyboardGuard::Unavailable);
                } else {
                    set_status(KeyboardGuard::NeedsPermission);
                }
                std::thread::sleep(Duration::from_secs(2));
            };
            TAP.store(tap, Ordering::SeqCst);
            unsafe {
                let source = CFMachPortCreateRunLoopSource(std::ptr::null(), tap, 0);
                CFRunLoopAddSource(CFRunLoopGetCurrent(), source, kCFRunLoopCommonModes);
                CGEventTapEnable(tap, true);
            }
            set_status(KeyboardGuard::Active);
            unsafe { CFRunLoopRun() };
        });
    }

    pub fn focus_changed(_focused: bool) {}

    pub fn disengage() {
        let tap = TAP.load(Ordering::SeqCst);
        if !tap.is_null() {
            unsafe { CGEventTapEnable(tap, false) };
        }
    }
}

#[cfg(target_os = "windows")]
mod platform {
    use std::ptr::null_mut;
    use std::sync::atomic::{AtomicBool, AtomicIsize, Ordering};

    use tauri::WebviewWindow;
    use windows_sys::Win32::Foundation::{LPARAM, LRESULT, WPARAM};
    use windows_sys::Win32::System::LibraryLoader::GetModuleHandleW;
    use windows_sys::Win32::System::Threading::GetCurrentProcessId;
    use windows_sys::Win32::UI::Input::KeyboardAndMouse::{
        VK_CAPITAL, VK_LSHIFT, VK_NUMPAD0, VK_NUMPAD9, VK_RSHIFT, VK_SHIFT,
    };
    use windows_sys::Win32::UI::WindowsAndMessaging::{
        CallNextHookEx, DispatchMessageW, GetForegroundWindow, GetMessageW,
        GetWindowThreadProcessId, SetWindowsHookExW, TranslateMessage, HC_ACTION,
        KBDLLHOOKSTRUCT, MSG, WH_KEYBOARD_LL,
    };

    use super::{guarding, set_status, KeyboardGuard};

    static STARTED: AtomicBool = AtomicBool::new(false);
    static HOOK: AtomicIsize = AtomicIsize::new(0);

    fn app_is_foreground() -> bool {
        unsafe {
            let hwnd = GetForegroundWindow();
            if hwnd.is_null() {
                return false;
            }
            let mut pid = 0u32;
            GetWindowThreadProcessId(hwnd, &mut pid);
            pid == GetCurrentProcessId()
        }
    }

    fn allowed(vk: u16) -> bool {
        matches!(vk, 0x30..=0x39 | 0x41..=0x5A)
            || (VK_NUMPAD0..=VK_NUMPAD9).contains(&vk)
            || vk == VK_SHIFT
            || vk == VK_LSHIFT
            || vk == VK_RSHIFT
            || vk == VK_CAPITAL
    }

    unsafe extern "system" fn keyboard_proc(code: i32, wparam: WPARAM, lparam: LPARAM) -> LRESULT {
        if code == HC_ACTION as i32 && guarding() && app_is_foreground() {
            let info = &*(lparam as *const KBDLLHOOKSTRUCT);
            // Swallowing Ctrl/Alt/Win also means letters arrive unmodified.
            if !allowed(info.vkCode as u16) {
                return 1;
            }
        }
        CallNextHookEx(HOOK.load(Ordering::Relaxed) as _, code, wparam, lparam)
    }

    pub fn engage(_window: &WebviewWindow) {
        if STARTED.swap(true, Ordering::SeqCst) {
            return;
        }
        // Low-level hooks are serviced by the installing thread's message
        // loop, so give the hook a dedicated thread.
        std::thread::spawn(|| unsafe {
            let hook = SetWindowsHookExW(
                WH_KEYBOARD_LL,
                Some(keyboard_proc),
                GetModuleHandleW(null_mut()),
                0,
            );
            if hook.is_null() {
                set_status(KeyboardGuard::Unavailable);
                return;
            }
            HOOK.store(hook as isize, Ordering::SeqCst);
            set_status(KeyboardGuard::Active);
            let mut msg: MSG = std::mem::zeroed();
            while GetMessageW(&mut msg, null_mut(), 0, 0) > 0 {
                TranslateMessage(&msg);
                DispatchMessageW(&msg);
            }
        });
    }

    pub fn focus_changed(_focused: bool) {}

    pub fn disengage() {}
}

#[cfg(target_os = "linux")]
mod platform {
    use std::cell::{Cell, RefCell};

    use gtk::gdk::prelude::*;
    use gtk::gdk::{GrabStatus, SeatCapabilities};
    use gtk::prelude::*;
    use tauri::WebviewWindow;

    use super::{guarding, set_status, KeyboardGuard};

    thread_local! {
        static WINDOW: RefCell<Option<gtk::ApplicationWindow>> = const { RefCell::new(None) };
        static GRABBED: Cell<bool> = const { Cell::new(false) };
    }

    fn is_wayland() -> bool {
        std::env::var("XDG_SESSION_TYPE").map(|v| v == "wayland").unwrap_or(false)
            || std::env::var("WAYLAND_DISPLAY").is_ok()
    }

    fn grab(window: &gtk::ApplicationWindow) {
        if GRABBED.with(Cell::get) {
            return;
        }
        let Some(gdk_window) = window.window() else {
            return;
        };
        let Some(seat) = gdk_window.display().default_seat() else {
            set_status(KeyboardGuard::Unavailable);
            return;
        };
        let result = seat.grab(&gdk_window, SeatCapabilities::KEYBOARD, true, None, None, None);
        GRABBED.with(|g| g.set(result == GrabStatus::Success));
        set_status(match result {
            GrabStatus::Success if is_wayland() => KeyboardGuard::Limited,
            GrabStatus::Success => KeyboardGuard::Active,
            _ => KeyboardGuard::Unavailable,
        });
    }

    fn ungrab(window: &gtk::ApplicationWindow) {
        if !GRABBED.with(|g| g.replace(false)) {
            return;
        }
        if let Some(seat) = window.window().and_then(|w| w.display().default_seat()) {
            seat.ungrab();
        }
    }

    pub fn engage(window: &WebviewWindow) {
        let Ok(gtk_window) = window.gtk_window() else {
            set_status(KeyboardGuard::Unavailable);
            return;
        };
        gtk_window.connect_focus_in_event(|w, _| {
            if guarding() {
                grab(w);
            }
            gtk::glib::Propagation::Proceed
        });
        gtk_window.connect_focus_out_event(|w, _| {
            ungrab(w);
            gtk::glib::Propagation::Proceed
        });
        // Release the grab if the frontend stops responding; re-grab once it is back.
        let watched = gtk_window.clone();
        gtk::glib::timeout_add_local(std::time::Duration::from_secs(1), move || {
            if !guarding() {
                ungrab(&watched);
            } else if watched.is_active() {
                grab(&watched);
            }
            gtk::glib::ControlFlow::Continue
        });
        WINDOW.with(|cell| *cell.borrow_mut() = Some(gtk_window));
    }

    pub fn focus_changed(_focused: bool) {}

    pub fn disengage() {
        WINDOW.with(|cell| {
            if let Some(window) = cell.borrow().as_ref() {
                ungrab(window);
            }
        });
    }
}

#[cfg(not(any(target_os = "macos", target_os = "windows", target_os = "linux")))]
mod platform {
    use tauri::WebviewWindow;

    pub fn engage(_window: &WebviewWindow) {}

    pub fn focus_changed(_focused: bool) {}

    pub fn disengage() {}
}
