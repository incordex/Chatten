//! Prepares the native program before it is compiled.

/// Reads the settings of Tauri and creates what the compiler needs.
fn main() {

    // The work is done by Tauri.
    tauri_build::build();
}
