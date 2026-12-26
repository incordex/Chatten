//! The native part of Chatten. It opens windows, starts the desk, and carries text between both.
//!
//! Everything that matters happens in TypeScript: the windows run in the web view of the system, and the desk is a
//! program that Bun has compiled.

// A window program must not open a console on Windows.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod attention;
mod desk_process;
mod passwords;
mod wakefulness;

use desk_process::DeskProcess;
use tauri_plugin_autostart::MacosLauncher;
use tauri::{AppHandle, Manager, RunEvent, State, WindowEvent};
use wakefulness::Wakefulness;

/// The window with the buddy list. The program ends together with it.
const MAIN_WINDOW: &str = "main";

/// The word behind the name of the program when the computer starts it.
const QUIET_ARGUMENT: &str = "--in-the-tray";

/// The exit code of a program that ended as planned.
const SUCCESS_EXIT_CODE: i32 = 0;

/// Passes a command of a window on to the desk.
///
/// # Arguments
///
/// * `desk_process` - The running desk.
/// * `command_text` - The command as one line of text.
///
/// # Errors
///
/// Tells the window when the desk is gone.
#[tauri::command]
fn send_to_desk(desk_process: State<'_, DeskProcess>, command_text: String) -> Result<(), String> {

    // The window can show the problem as text.
    desk_process
        .write_line(&command_text)
        .map_err(|failure| failure.to_string())
}

/// Tells whether the computer has started the program, and not the person.
#[tauri::command]
fn was_started_quietly() -> bool {

    // The entry for the start of the computer contains the word.
    std::env::args().any(|argument| argument == QUIET_ARGUMENT)
}

/// Draws all windows again, because somebody has chosen another language. The desk goes on, so nobody is signed off.
///
/// # Arguments
///
/// * `app_handle` - The running program.
///
/// # Errors
///
/// Tells why a window does not load its page.
#[tauri::command]
fn reload_windows(app_handle: AppHandle) -> Result<(), String> {

    // Each window loads its own page.
    app_handle
        .webview_windows()
        .values()
        .try_for_each(|window| window.reload())
        .map_err(|failure| failure.to_string())
}

/// Shows the buddy list again, because somebody started Chatten a second time.
///
/// # Arguments
///
/// * `app_handle` - The program that runs already.
fn show_main_window(app_handle: &AppHandle) {

    // The window exists as long as the program runs.
    if let Some(main_window) = app_handle.get_webview_window(MAIN_WINDOW) {

        // It can be hidden, in the task bar, or behind others.
        let result = main_window
            .show()
            .and_then(|()| main_window.unminimize())
            .and_then(|()| main_window.set_focus());

        // The person can still use the tray.
        if let Err(failure) = result {

            // Explain the problem to developers.
            eprintln!("The buddy list did not come back: {failure}");
        }
    }
}

/// Reacts to what happens to the program and its windows.
///
/// # Arguments
///
/// * `app_handle` - The running program.
/// * `run_event` - What happened.
fn handle_run_event(app_handle: &AppHandle, run_event: RunEvent) {

    // Only two events have a consequence.
    match run_event {

        // Without the buddy list, there is no Chatten.
        RunEvent::WindowEvent { label, event: WindowEvent::Destroyed, .. } if label == MAIN_WINDOW => {

            // Close the other windows too.
            app_handle.exit(SUCCESS_EXIT_CODE);
        }

        // The desk needs a moment to sign off and to save.
        RunEvent::Exit => app_handle.state::<DeskProcess>().finish(),

        // Everything else is handled by Tauri.
        _ => {}
    }
}

/// Starts the program.
fn main() {

    // Prepare the windows and the desk. Two programs would write to the same files, so a second one only shows the
    // window of the first.
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app_handle, _arguments, _directory| show_main_window(app_handle)))
        .plugin(tauri_plugin_autostart::init(MacosLauncher::LaunchAgent, Some(vec![QUIET_ARGUMENT])))
        .invoke_handler(tauri::generate_handler![
            send_to_desk,
            was_started_quietly,
            reload_windows,
            wakefulness::keep_awake,
            attention::notify_person,
            attention::read_idle_seconds,
            passwords::keep_password,
            passwords::read_password,
            passwords::forget_password
        ])
        .setup(|app| {

            // Nobody is signed on yet, so the computer can sleep.
            app.manage(Wakefulness::default());

            // The windows can send commands as soon as they are open.
            app.manage(DeskProcess::start(app.handle())?);

            // The program is ready.
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("Chatten could not start.")
        .run(handle_run_event);
}
