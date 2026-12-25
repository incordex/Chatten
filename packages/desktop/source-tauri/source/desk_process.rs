//! The desk as a process of its own, with text lines in both directions.

use std::error::Error;
use std::io::{BufRead, BufReader, Error as InputOutputError, ErrorKind, Write};
use std::path::PathBuf;
use std::process::{Child, ChildStdin, ChildStdout, Command, Stdio};
use std::sync::{Mutex, PoisonError};
use std::thread;

use tauri::{AppHandle, Emitter};

/// The event that carries a line of the desk to all windows.
const DESK_EVENT: &str = "desk-event";

/// The file name of the desk without its ending.
const DESK_FILE_NAME: &str = "chatten-desk";

/// The exit code of a program whose desk has stopped.
const LOST_DESK_EXIT_CODE: i32 = 1;

/// Tells Windows not to open a console for the desk.
#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

/// The process together with the way to its input.
struct RunningDesk {

    /// The process.
    child: Child,

    /// The input. The list is empty as soon as the desk has to stop.
    inputs: Vec<ChildStdin>,
}

/// The running desk.
pub struct DeskProcess {

    /// Several windows can write at the same time, so they take turns.
    running_desk: Mutex<RunningDesk>,
}

impl DeskProcess {

    /// Starts the desk.
    ///
    /// # Arguments
    ///
    /// * `app_handle` - The program whose windows get the events.
    ///
    /// # Errors
    ///
    /// Fails when the file of the desk is missing or cannot run.
    pub fn start(app_handle: &AppHandle) -> Result<Self, Box<dyn Error>> {

        // Start the process with open pipes.
        let mut child = create_command(find_desk_file()?)
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .spawn()?;

        // Take the end of the pipe that this side writes to.
        let input = child.stdin.take().ok_or("The desk has no input.")?;

        // Take the end of the pipe that this side reads from.
        let output = child.stdout.take().ok_or("The desk has no output.")?;

        // The reader gets its own handle.
        let reader_handle = app_handle.clone();

        // Reading waits for the desk, so it needs a thread of its own.
        thread::spawn(move || forward_events(&reader_handle, output));

        // Keep the process.
        Ok(Self { running_desk: Mutex::new(RunningDesk { child, inputs: vec![input] }) })
    }

    /// Writes a line to the desk.
    ///
    /// # Arguments
    ///
    /// * `line_text` - The line without its end.
    ///
    /// # Errors
    ///
    /// Fails when the desk has stopped, or when the text has more than one line.
    pub fn write_line(&self, line_text: &str) -> Result<(), InputOutputError> {

        // A second line would be a second command.
        if line_text.contains('\n') {

            // Refuse it.
            return Err(InputOutputError::from(ErrorKind::InvalidInput));
        }

        // Wait for the other windows. A window that failed leaves the pipe intact.
        let mut running_desk = self.running_desk.lock().unwrap_or_else(PoisonError::into_inner);

        // Write the line, if the desk still listens.
        running_desk
            .inputs
            .iter_mut()
            .try_for_each(|input| writeln!(input, "{line_text}").and_then(|()| input.flush()))
    }

    /// Closes the input of the desk, and waits until it has saved everything.
    pub fn finish(&self) {

        // Nobody writes from now on.
        let mut running_desk = self.running_desk.lock().unwrap_or_else(PoisonError::into_inner);

        // The desk stops when its input ends.
        running_desk.inputs.clear();

        // Wait for the end.
        if let Err(failure) = running_desk.child.wait() {

            // There is no window left that could show the problem.
            eprintln!("The desk did not stop as planned: {failure}");
        }
    }
}

/// Finds the file of the desk. Tauri puts it beside the program.
///
/// # Errors
///
/// Fails when the system does not tell where the program is.
fn find_desk_file() -> Result<PathBuf, InputOutputError> {

    // Start with the program itself.
    let program_file = std::env::current_exe()?;

    // The ending is different on each system.
    Ok(program_file.with_file_name(format!("{DESK_FILE_NAME}{}", std::env::consts::EXE_SUFFIX)))
}

/// Prepares the start of the desk on Windows.
///
/// # Arguments
///
/// * `desk_file` - The file of the desk.
#[cfg(windows)]
fn create_command(desk_file: PathBuf) -> Command {

    use std::os::windows::process::CommandExt;

    // Prepare the command.
    let mut command = Command::new(desk_file);

    // Keep the console away.
    command.creation_flags(CREATE_NO_WINDOW);

    // The caller connects the pipes.
    command
}

/// Prepares the start of the desk on Linux and macOS.
///
/// # Arguments
///
/// * `desk_file` - The file of the desk.
#[cfg(not(windows))]
fn create_command(desk_file: PathBuf) -> Command {

    // Nothing special is needed.
    Command::new(desk_file)
}

/// Carries the events of the desk to the windows until the desk stops.
///
/// # Arguments
///
/// * `app_handle` - The program with the windows.
/// * `output` - The output of the desk.
fn forward_events(app_handle: &AppHandle, output: ChildStdout) {

    // One line is one event. The first broken line ends the work.
    let result = BufReader::new(output)
        .lines()
        .try_for_each(|line| forward_event(app_handle, line));

    // Explain why the work ended early.
    if let Err(failure) = result {

        // The windows are about to close.
        eprintln!("The desk cannot be understood: {failure}");
    }

    // Windows without a desk are useless. This changes nothing when the program ends already.
    app_handle.exit(LOST_DESK_EXIT_CODE);
}

/// Carries one event to the windows.
///
/// # Arguments
///
/// * `app_handle` - The program with the windows.
/// * `line` - The line, or the problem while reading it.
///
/// # Errors
///
/// Fails when the line cannot be read or passed on.
fn forward_event(app_handle: &AppHandle, line: Result<String, InputOutputError>) -> Result<(), Box<dyn Error>> {

    // Every window decides for itself what the event means.
    app_handle.emit(DESK_EVENT, line?)?;

    // Go on with the next line.
    Ok(())
}
