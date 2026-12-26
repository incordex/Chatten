//! What the system has to do with the attention of the person: notifications that lead somewhere, and how long nobody
//! has touched the computer.

use tauri::{AppHandle, Emitter};

/// The window that opens chats.
const MAIN_WINDOW: &str = "main";

/// The windows know the click by this name.
const CLICK_EVENT: &str = "notification-clicked";

/// Linux knows a click on the whole notification by this name.
#[cfg(all(unix, not(target_os = "macos")))]
const CLICK_ACTION: &str = "default";

/// Milliseconds of one second.
#[cfg(not(target_os = "macos"))]
const MILLISECONDS_PER_SECOND: u32 = 1_000;

/// Tells the window with the buddy list about a click.
///
/// # Arguments
///
/// * `app_handle` - The running program.
/// * `screen_name` - The buddy, or an empty text.
#[cfg(not(target_os = "macos"))]
fn report_click(app_handle: &AppHandle, screen_name: &str) {

    // Without the window, nobody can open a chat.
    if let Err(failure) = app_handle.emit_to(MAIN_WINDOW, CLICK_EVENT, screen_name) {

        // Explain the problem to developers.
        eprintln!("A click on a notification was lost: {failure}");
    }
}

/// Shows a notification on Linux, and waits for a click.
///
/// # Arguments
///
/// * `app_handle` - The running program.
/// * `title` - The first line.
/// * `text` - The second line.
/// * `screen_name` - The buddy, or an empty text.
///
/// # Errors
///
/// Fails when no program shows notifications.
#[cfg(all(unix, not(target_os = "macos")))]
fn show_notification(app_handle: &AppHandle, title: &str, text: &str, screen_name: &str) -> Result<(), String> {

    // The word on the button is visible only on some systems.
    let notification = notify_rust::Notification::new()
        .appname(title)
        .summary(title)
        .body(text)
        .icon("chatten")
        .action(CLICK_ACTION, "Open")
        .show()
        .map_err(|failure| failure.to_string())?;

    // This ends when the notification goes away.
    notification.wait_for_action(|action| {

        // Everything else means that somebody has closed it.
        if action == CLICK_ACTION {

            // Open the chat.
            report_click(app_handle, screen_name);
        }
    });

    // The notification was visible.
    Ok(())
}

/// Shows a notification on macOS, where a click only opens the program.
///
/// # Arguments
///
/// * `_app_handle` - The running program.
/// * `title` - The first line.
/// * `text` - The second line.
/// * `_screen_name` - The buddy, or an empty text.
///
/// # Errors
///
/// Fails when the system refuses the notification.
#[cfg(target_os = "macos")]
fn show_notification(_app_handle: &AppHandle, title: &str, text: &str, _screen_name: &str) -> Result<(), String> {

    // The system brings the program to the front by itself.
    notify_rust::Notification::new()
        .summary(title)
        .body(text)
        .show()
        .map(|_notification| ())
        .map_err(|failure| failure.to_string())
}

/// Shows a notification on Windows.
///
/// # Arguments
///
/// * `app_handle` - The running program.
/// * `title` - The first line.
/// * `text` - The second line.
/// * `screen_name` - The buddy, or an empty text.
///
/// # Errors
///
/// Fails when the system refuses the notification.
#[cfg(windows)]
fn show_notification(app_handle: &AppHandle, title: &str, text: &str, screen_name: &str) -> Result<(), String> {

    // The click comes much later, on another thread.
    let clicked_app = app_handle.clone();

    // The same is true for the name.
    let clicked_name = screen_name.to_owned();

    // The installer has made this name known to the system.
    tauri_winrt_notification::Toast::new(&app_handle.config().identifier)
        .title(title)
        .text1(text)
        .sound(None)
        .on_activated(move |_action| {

            // Open the chat.
            report_click(&clicked_app, &clicked_name);

            // The system needs no answer.
            Ok(())
        })
        .show()
        .map_err(|failure| failure.to_string())
}

/// Shows a notification. A click on it opens the chat with the buddy.
///
/// # Arguments
///
/// * `app_handle` - The running program.
/// * `title` - The first line.
/// * `text` - The second line.
/// * `screen_name` - The buddy, or an empty text.
#[tauri::command]
pub fn notify_person(app_handle: AppHandle, title: String, text: String, screen_name: String) {

    // Some systems wait until the notification is gone, so this needs a thread of its own.
    std::thread::spawn(move || {

        // Chatten also works without notifications.
        if let Err(failure) = show_notification(&app_handle, &title, &text, &screen_name) {

            // Explain the problem to developers.
            eprintln!("The system shows no notification: {failure}");
        }
    });
}

/// Asks Windows for how long nobody has touched the computer.
///
/// # Returns
///
/// The time in seconds, or nothing when the system does not know.
#[cfg(windows)]
fn measure_idle_seconds() -> Option<u32> {

    use windows_sys::Win32::{
        System::SystemInformation::GetTickCount,
        UI::Input::KeyboardAndMouse::{GetLastInputInfo, LASTINPUTINFO},
    };

    // The system wants to know how much room it has. The structure is far smaller than the largest number.
    let mut last_input = LASTINPUTINFO { cbSize: size_of::<LASTINPUTINFO>() as u32, dwTime: 0 };

    // SAFETY: The structure lives until the end of the call, and its size is right.
    let is_known = unsafe { GetLastInputInfo(&raw mut last_input) } != 0;

    // SAFETY: This function only reads a clock.
    let present_time = unsafe { GetTickCount() };

    // The clock starts again after some weeks, which this subtraction survives.
    is_known.then(|| present_time.wrapping_sub(last_input.dwTime) / MILLISECONDS_PER_SECOND)
}

/// Asks the X server for how long nobody has touched the computer.
///
/// # Returns
///
/// The time in seconds, or nothing when the system does not know.
#[cfg(all(unix, not(target_os = "macos")))]
fn measure_idle_seconds() -> Option<u32> {

    use x11rb::{connection::Connection, protocol::screensaver::ConnectionExt};

    // The X server inside of a Wayland desktop sees only a part of the keys and would be wrong.
    if std::env::var_os("WAYLAND_DISPLAY").is_some() {

        // Nobody knows.
        return None;
    }

    // Connect with the screen of the person.
    let (connection, screen_number) = x11rb::connect(None).ok()?;

    // Every screen has one window behind all others.
    let root_window = connection.setup().roots.get(screen_number)?.root;

    // Ask the screen saver.
    let answer = connection.screensaver_query_info(root_window).ok()?.reply().ok()?;

    // Seconds are exact enough.
    Some(answer.ms_since_user_input / MILLISECONDS_PER_SECOND)
}

/// Nobody has written this part for macOS yet.
///
/// # Returns
///
/// Always nothing.
#[cfg(target_os = "macos")]
fn measure_idle_seconds() -> Option<u32> {

    // The person can still choose the status.
    None
}

/// Tells for how long nobody has touched the mouse or the keyboard.
///
/// # Returns
///
/// The time in seconds. It is zero when the system does not know, so that nobody is called away by mistake.
#[tauri::command(async)]
pub fn read_idle_seconds() -> u32 {

    // Not knowing is the same as being here.
    measure_idle_seconds().unwrap_or_default()
}
