//! Keeps the computer awake while somebody is signed on, if they want that. The screen can still turn off.

use std::sync::{Mutex, PoisonError};

use keepawake::{Builder, KeepAwake};
use tauri::State;

/// What Linux and macOS show as the reason.
const REASON: &str = "Stay signed on";

/// The name of the program.
const PROGRAM_NAME: &str = "Chatten";

/// The name of the program in the form of Linux.
const PROGRAM_IDENTIFIER: &str = "org.incordex.chatten";

/// Holds the wish to stay awake. It ends when the wish is dropped, or with the program.
#[derive(Default)]
pub struct Wakefulness {

    /// The wish, if there is one.
    wish: Mutex<Option<KeepAwake>>,
}

/// Keeps the computer awake, or lets it sleep again.
///
/// Windows ties the wish to a thread, so this must not become an asynchronous command.
///
/// # Arguments
///
/// * `wakefulness` - Holds the wish.
/// * `is_awake` - Whether the computer should stay awake.
///
/// # Errors
///
/// Tells why the system does not listen.
#[tauri::command]
pub fn keep_awake(wakefulness: State<'_, Wakefulness>, is_awake: bool) -> Result<(), String> {

    // Only the main window changes this.
    let mut wish = wakefulness.wish.lock().unwrap_or_else(PoisonError::into_inner);

    // The old wish always ends.
    *wish = None;

    // Most people let their computer sleep.
    if is_awake {

        // Only sleep out of boredom is prevented. A closed laptop still sleeps.
        let new_wish = Builder::default()
            .idle(true)
            .reason(REASON)
            .app_name(PROGRAM_NAME)
            .app_reverse_domain(PROGRAM_IDENTIFIER)
            .create()
            .map_err(|failure| failure.to_string())?;

        // Keep it.
        *wish = Some(new_wish);
    }

    // The system listens.
    Ok(())
}
