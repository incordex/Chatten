//! Keeps passwords in the safe store of the system: the credential manager of Windows, the keychain of macOS, or the
//! secret service of Linux.

use keyring::{Entry, Error};
use tauri::async_runtime::spawn_blocking;

/// The name of the program in the store.
const SERVICE_NAME: &str = "Chatten";

/// Works with one entry of the store. The store can ask the person first, so this must not stop the windows.
///
/// # Arguments
///
/// * `screen_name` - The name of the person.
/// * `work` - What to do with the entry.
///
/// # Errors
///
/// Tells why the store does not work.
async fn use_entry<Output, Work>(screen_name: String, work: Work) -> Result<Output, String>
where
    Output: Send + 'static,
    Work: FnOnce(Entry) -> Result<Output, Error> + Send + 'static,
{

    // Capital letters make no difference in screen names.
    let account_name = screen_name.to_lowercase();

    // Wait beside the windows.
    spawn_blocking(move || Entry::new(SERVICE_NAME, &account_name).and_then(work))
        .await
        .map_err(|failure| failure.to_string())?
        .map_err(|failure| failure.to_string())
}

/// Puts a password into the store.
///
/// # Arguments
///
/// * `screen_name` - The name of the person.
/// * `password` - The password.
///
/// # Errors
///
/// Tells why the store does not work.
#[tauri::command]
pub async fn keep_password(screen_name: String, password: String) -> Result<(), String> {

    // An older password is replaced.
    use_entry(screen_name, move |entry| entry.set_password(&password)).await
}

/// Reads a password from the store.
///
/// # Arguments
///
/// * `screen_name` - The name of the person.
///
/// # Errors
///
/// Tells why the store does not work. A missing password is an empty text.
#[tauri::command]
pub async fn read_password(screen_name: String) -> Result<String, String> {

    // Nobody has kept a password at the first start.
    use_entry(screen_name, |entry| match entry.get_password() {
        Err(Error::NoEntry) => Ok(String::new()),
        result => result,
    })
    .await
}

/// Removes a password from the store.
///
/// # Arguments
///
/// * `screen_name` - The name of the person.
///
/// # Errors
///
/// Tells why the store does not work.
#[tauri::command]
pub async fn forget_password(screen_name: String) -> Result<(), String> {

    // A missing password is forgotten already.
    use_entry(screen_name, |entry| match entry.delete_credential() {
        Err(Error::NoEntry) => Ok(()),
        result => result,
    })
    .await
}
