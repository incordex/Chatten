/**
 * Tests what leaves the sealed world: files with chats, and links for the browser.
 */

// The test runner and the parts.
import { expect, test } from "bun:test";
import { createContact, NO_BLOCK, NO_WRITER } from "@chatten/account-store";
import { createChatMessage, PLAIN_STYLE } from "@chatten/messages";
import { isWebAddress } from "../source/browser.ts";
import { createChatText } from "../source/chat-file.ts";

/** A message that tries to be a program. */
const WICKED_TEXT = '<script>alert("hi")</script>';

/** A chat with this message. */
const CONTACT = { ...createContact("Mila", "Buddies"), messages: [{ message: createChatMessage(WICKED_TEXT, PLAIN_STYLE), isOwn: false, blockHeight: NO_BLOCK, writerName: NO_WRITER }] };

/**
 * Selects what the browser may open.
 *
 * @param addresses The addresses.
 * @returns The pages of the web.
 */
function selectWebAddresses(addresses: readonly string[]): readonly string[] {

  // Check each of them.
  return addresses.filter(isWebAddress);
}

// The page opens in a browser, which would run scripts.
test("a saved page shows markup as text", () => {

  // The page has the words, but no script.
  expect(createChatText("Sunny", CONTACT, "page")).toContain("&lt;script&gt;alert(&quot;hi&quot;)&lt;/script&gt;");

  // Nothing of it can run.
  expect(createChatText("Sunny", CONTACT, "page")).not.toContain("<script>");

  // A text file needs no change.
  expect(createChatText("Sunny", CONTACT, "text")).toContain(WICKED_TEXT);
});

// Other addresses could start programs.
test("only pages of the web are opened", () => {

  // This is an ordinary link.
  expect(isWebAddress("https://example.org/cats?color=black")).toBe(true);

  // These are not.
  expect(selectWebAddresses(["file:///etc/passwd", "javascript:alert(1)", "calc.exe", "--help"])).toEqual([]);
});
