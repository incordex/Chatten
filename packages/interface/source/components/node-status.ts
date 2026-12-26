/**
 * Says how the own node of Incordex is: a dot in the buddy list, and a line in Setup.
 */

// The state and the words.
import type { NodeState, NodeView } from "@chatten/desk-protocol";
import { translate } from "../foundation/language.ts";

/** Opens Setup with the page about the own node. */
export const NODE_PAGE_NAME = "node";

/** Both nodes hear about a block at slightly different times. */
const NEWEST_BLOCKS = 1;

/** The color of the dot. */
export type NodeColor = "quiet" | "busy" | "good" | "bad";

/** The colors of all states. */
const NODE_COLORS: Readonly<Record<NodeState, NodeColor>> = { off: "quiet", starting: "busy", "catching-up": "busy", ready: "good", lonely: "bad", stopped: "bad" };

/**
 * Chooses the color of the dot.
 *
 * @param node The own node.
 * @returns The color.
 */
export function chooseNodeColor(node: NodeView): NodeColor {

  // Red also means that something is left out.
  return node.state === "ready" && node.isSpaceUsedUp ? "bad" : NODE_COLORS[node.state];
}

/**
 * Describes how the own node is.
 *
 * @param node The own node.
 * @returns The words.
 */
export function describeNode(node: NodeView): string {

  // Each state has its own words.
  switch (node.state) {
    case "off":
      return translate("Switched off.");
    case "starting":
      return translate("Starting...");
    case "lonely":
      return translate("No full node answers at {address}.", { address: `${node.settings.lightHost}:${node.settings.lightPort}` });
    case "stopped":
      return translate("Stopped. It tries again by itself.");
    case "ready":
      return translate("Everything is here, up to block {height}.", { height: String(node.blockHeight) });
    case "catching-up":
      return node.searchedHeight + NEWEST_BLOCKS < node.blockHeight
        ? translate("Catching up: block {searched} of {height}.", { searched: String(node.searchedHeight), height: String(node.blockHeight) })
        : translate("Fetching what is still missing...");
  }
}
