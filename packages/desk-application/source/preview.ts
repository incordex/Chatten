/**
 * Shows the windows in an ordinary browser. This is for trying and testing, and needs no native build.
 *
 * Whoever reaches this server can read the chats, so it only listens on this computer and only talks to its own page.
 */

// The desk and the pages.
import { Desk, STANDARD_DESK_RHYTHM } from "@chatten/desk";
import type { AddressedCommand } from "@chatten/desk-protocol";
import windowPage from "@chatten/interface/index.html";
import desktopPage from "@chatten/interface/preview.html";
import { createPresent } from "@incordex/primitives";
import { readDataDirectory } from "./data-directory.ts";
import { createNodeProgram } from "./second-job.ts";

/** The computer on which everything runs. */
const LOCAL_HOST = "127.0.0.1";

/** The environment variable that chooses another port. */
const PORT_VARIABLE = "CHATTEN_PREVIEW_PORT";

/** The standard port. */
const STANDARD_PORT = "4040";

/** The name of the group of all windows. */
const WINDOW_TOPIC = "windows";

/** The path of the connection to the desk. */
const DESK_PATH = "/desk";

/** The answer to a page that has no business here. */
const FORBIDDEN_STATUS = 403;

/** The port of this server. */
const port = Number(process.env[PORT_VARIABLE] ?? STANDARD_PORT);

/** The addresses that the own pages can have. */
const ownOrigins: readonly string[] = [`http://${LOCAL_HOST}:${port}`, `http://localhost:${port}`];

/** Delivers the pages and connects them with the desk. */
const server = Bun.serve({
  hostname: LOCAL_HOST,
  port,
  routes: { "/": desktopPage, "/index.html": windowPage },
  fetch: (request, currentServer) => {

    // A foreign page in the same browser could try to connect too.
    const isOwnPage = ownOrigins.includes(request.headers.get("origin") ?? "");

    // Turn the request into a lasting connection. Afterwards, no response is needed.
    if (isOwnPage && new URL(request.url).pathname === DESK_PATH && currentServer.upgrade(request)) {

      // The native server ignores this response.
      return new Response();
    }

    // Everything else is refused.
    return new Response("Forbidden", { status: FORBIDDEN_STATUS });
  },
  websocket: {
    open: (socket) => {

      // The window gets everything that happens.
      socket.subscribe(WINDOW_TOPIC);
    },
    message: (_socket, commandText) => {

      // Only the own page can write here, so the cast is safe.
      const { command, windowLabel } = JSON.parse(String(commandText)) as AddressedCommand;

      // A problem must not end the program.
      desk.executeCommand(command, windowLabel).catch((failure: unknown) => console.error(failure));
    },
  },
});

/** Everything behind the windows. */
const desk = new Desk(
  readDataDirectory(),
  (event) => {

    // Every window gets every event.
    server.publish(WINDOW_TOPIC, JSON.stringify(event));
  },
  STANDARD_DESK_RHYTHM,
  () => {

    // Nobody starts the preview again after a crash.
  },
  createPresent(createNodeProgram()),
);

// Tell the developer where to look.
console.log(`Chatten preview: http://${LOCAL_HOST}:${port}`);
