/**
 * Encryption. Incordex shows every page to everyone, so a page is sealed before it leaves this computer.
 *
 * Another way to protect chats only has to replace this module.
 */

// Re-export the whole public surface of this module.
export * from "./sealed-box.ts";
export * from "./lane-keys.ts";
export * from "./pair-secret.ts";
