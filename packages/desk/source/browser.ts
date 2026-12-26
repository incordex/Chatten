/**
 * Opens pages in the browser of the system.
 */

/** Only pages of the web may be opened. Other addresses could start programs. */
const WEB_PROTOCOLS: readonly string[] = ["http:", "https:"];

/** The program of each system that opens addresses. None of them is a shell, so an address cannot contain commands. */
const OPENERS: ReadonlyMap<string, readonly string[]> = new Map([
  ["win32", ["rundll32", "url.dll,FileProtocolHandler"]],
  ["darwin", ["open"]],
]);

/** Linux and everything else. */
const STANDARD_OPENER: readonly string[] = ["xdg-open"];

/**
 * Tells whether an address leads to a page of the web.
 *
 * @param address The address.
 * @returns True for http and https.
 */
export function isWebAddress(address: string): boolean {

  // Everything that is no address fails here already.
  return URL.canParse(address) && WEB_PROTOCOLS.includes(new URL(address).protocol);
}

/**
 * Opens a page.
 *
 * @param address The address.
 * @returns Nothing.
 */
export function openLink(address: string): void {

  // The window has checked it too, but the desk is what starts programs.
  if (isWebAddress(address)) {

    // Nobody waits for the browser.
    Bun.spawn([...(OPENERS.get(process.platform) ?? STANDARD_OPENER), new URL(address).href], { stdout: "ignore", stderr: "ignore" }).unref();
  }
}
