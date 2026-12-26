//! The desk as a process of its own, with text lines in both directions.

use std::error::Error;
use std::io::{BufRead, BufReader, Error as InputOutputError, ErrorKind, Write};
use std::path::PathBuf;
use std::process::{Child, ChildStdin, ChildStdout, Command, Stdio};
use std::sync::{Mutex, MutexGuard, PoisonError};
use std::thread;
use std::time::{Duration, Instant};

use tauri::{AppHandle, Emitter, Manager};

/// The event that carries a line of the desk to all windows.
const DESK_EVENT: &str = "desk-event";

/// The file name of the desk without its ending.
const DESK_FILE_NAME: &str = "chatten-desk";

/// Stands in front of a line that only this part reads. It holds a command for the next desk.
const MEMORY_MARK: char = '!';

/// Tells the windows that no desk is left.
const DESK_LOST_EVENT: &str = r#"{"kind":"desk-lost"}"#;

/// A desk that stops more often than this has a problem that a new start does not solve.
const MAXIMUM_RESTART_COUNT: usize = 3;

/// The time in which the restarts are counted.
const RESTART_SPAN: Duration = Duration::from_secs(600);

/// Tells Windows not to open a console for the desk.
#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

/// The process together with the way to its input.
struct RunningDesk {

    /// The process.
    child: Child,

    /// The input. The list is empty as soon as the desk has to stop.
    inputs: Vec<ChildStdin>,

    /// Whether the program ends. Then nobody starts the desk again.
    is_finishing: bool,

    /// The command that lets a new desk go on with the visit, or an empty text. It never reaches the disk.
    resume_command: String,

    /// When the desk had to be started again.
    restart_times: Vec<Instant>,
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

        // Start the process.
        let (child, input) = start_child(app_handle)?;

        // Keep the process.
        Ok(Self {
            running_desk: Mutex::new(RunningDesk {
                child,
                inputs: vec![input],
                is_finishing: false,
                resume_command: String::new(),
                restart_times: Vec::new(),
            }),
        })
    }

    /// Waits for the other threads, and takes the desk.
    fn lock_desk(&self) -> MutexGuard<'_, RunningDesk> {

        // A thread that failed leaves everything intact.
        self.running_desk.lock().unwrap_or_else(PoisonError::into_inner)
    }

    /// Remembers how a new desk goes on with the visit.
    ///
    /// # Arguments
    ///
    /// * `resume_command` - The command, or an empty text after signing off.
    fn remember_visit(&self, resume_command: &str) {

        // The last one counts.
        resume_command.clone_into(&mut self.lock_desk().resume_command);
    }

    /// Starts a new desk after the old one has stopped by accident.
    ///
    /// # Arguments
    ///
    /// * `app_handle` - The program with the windows.
    ///
    /// # Errors
    ///
    /// Fails when the desk stops again and again, or cannot start.
    fn restart(&self, app_handle: &AppHandle) -> Result<(), Box<dyn Error>> {

        // Windows that write meanwhile have to wait for the new desk.
        let mut running_desk = self.lock_desk();

        // The program ends as planned.
        if running_desk.is_finishing {

            // Nothing is wrong.
            return Ok(());
        }

        // Let the system forget the old process.
        eprintln!("The desk has stopped: {}", running_desk.child.wait()?);

        // Older restarts no longer matter.
        running_desk.restart_times.retain(|restart_time| restart_time.elapsed() < RESTART_SPAN);

        // A new start does not help for ever.
        if running_desk.restart_times.len() >= MAXIMUM_RESTART_COUNT {

            // Give up.
            return Err("The desk has stopped too often.".into());
        }

        // Count this one.
        running_desk.restart_times.push(Instant::now());

        // Start the new process.
        let (child, mut input) = start_child(app_handle)?;

        // Somebody was signed on.
        if !running_desk.resume_command.is_empty() {

            // Go on with the visit before the windows say anything.
            writeln!(input, "{}", running_desk.resume_command)?;

            // Do not wait for more.
            input.flush()?;
        }

        // Keep the process.
        running_desk.child = child;

        // The windows talk to the new one now.
        running_desk.inputs = vec![input];

        // Everything is good again.
        Ok(())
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

        // Wait for the other windows.
        let mut running_desk = self.lock_desk();

        // Write the line, if the desk still listens.
        running_desk
            .inputs
            .iter_mut()
            .try_for_each(|input| writeln!(input, "{line_text}").and_then(|()| input.flush()))
    }

    /// Closes the input of the desk, and waits until it has saved everything.
    pub fn finish(&self) {

        // Nobody writes from now on.
        let mut running_desk = self.lock_desk();

        // This end is no accident.
        running_desk.is_finishing = true;

        // The desk stops when its input ends.
        running_desk.inputs.clear();

        // Wait for the end.
        if let Err(failure) = running_desk.child.wait() {

            // There is no window left that could show the problem.
            eprintln!("The desk did not stop as planned: {failure}");
        }
    }
}

/// Starts the process of the desk, and reads its events.
///
/// # Arguments
///
/// * `app_handle` - The program whose windows get the events.
///
/// # Errors
///
/// Fails when the file of the desk is missing or cannot run.
fn start_child(app_handle: &AppHandle) -> Result<(Child, ChildStdin), Box<dyn Error>> {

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

    // Return both.
    Ok((child, input))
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

        // The next desk can do better.
        eprintln!("The desk cannot be understood: {failure}");
    }

    // The windows go on with a new desk, unless the program ends.
    if let Err(failure) = app_handle.state::<DeskProcess>().restart(app_handle) {

        // Tell developers.
        eprintln!("The desk is lost: {failure}");

        // Tell the person. Without windows, nobody is left to tell.
        app_handle.emit(DESK_EVENT, DESK_LOST_EVENT).unwrap_or_default();
    }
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

    // The line can be broken.
    let line_text = line?;

    // Some lines are only for this part, because they contain the password.
    if let Some(resume_command) = line_text.strip_prefix(MEMORY_MARK) {

        // Remember it.
        app_handle.state::<DeskProcess>().remember_visit(resume_command);
    } else {

        // Every window decides for itself what the event means.
        app_handle.emit(DESK_EVENT, line_text)?;
    }

    // Go on with the next line.
    Ok(())
}
