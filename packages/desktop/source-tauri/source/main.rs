//! The native part of Chatten. It opens windows, starts the desk, and carries text between both.
//!
//! Everything that matters happens in TypeScript: the windows run in the web view of the system, and the desk is a
//! program that Bun has compiled.

// A window program must not open a console on Windows.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod desk_process;

use desk_process::DeskProcess;
use tauri::{AppHandle, Manager, RunEvent, State, WindowEvent};

/// The window with the buddy list. The program ends together with it.
const MAIN_WINDOW: &str = "main";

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

    // Prepare the windows and the desk.
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![send_to_desk])
        .setup(|app| {

            // The windows can send commands as soon as they are open.
            app.manage(DeskProcess::start(app.handle())?);

            // The program is ready.
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("Chatten could not start.")
        .run(handle_run_event);
}
