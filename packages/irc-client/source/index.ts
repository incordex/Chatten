/**
 * The IRC side. An IRC server checks who somebody is and tells who is online.
 */

// Re-export the whole public surface of this module.
export * from "./irc-line.ts";
export * from "./line-connection.ts";
export * from "./line-queue.ts";
export * from "./name-recovery.ts";
export * from "./presence-watcher.ts";
export * from "./surroundings-watcher.ts";
export * from "./irc-session.ts";
export * from "./connection-end.ts";
export * from "./connection-rhythm.ts";
export * from "./attempt-planner.ts";
export * from "./connection-keeper.ts";
export * from "./server-test.ts";

// Names belong to everybody, but most callers look for them here.
export { isScreenName, normalizeScreenName } from "@chatten/foundation";
