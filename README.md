# Chatten

An instant messenger with the windows of the late nineties and the finish of today. An IRC server signs you on, and [Incordex](https://github.com/incordex/incordex) keeps every chat forever.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="documentation/chatten-dark.png" />
  <img alt="Two windows of Chatten" src="documentation/chatten.png" />
</picture>

Chatten is written in TypeScript and runs in [Tauri](https://tauri.app) 2 with [Bun](https://bun.sh).

## How it works

**IRC is the doorman.** Your screen name is an account on an IRC server. The server checks your password, tells you which buddies are online, and confirms who sent a line. It never sees what you write.

**Your key opens your chats.** The first sign-on creates a random key. Twenty-four recovery words bring it back on any computer. On your disk it lies in a vault that opens only with your password.

**Incordex is the filing cabinet.** Everybody has a small contract, the cabinet. Only its owner can fill its drawers, and a full drawer can never be changed. Each page of a chat is sealed for the two people who talk, with keys that are also made to withstand later quantum computers, filled up to a standard size, and put into a drawer whose number only those two can compute. Outsiders see that you store something, but not what, and not for whom.

**Messages are quick and permanent.** A message goes to your buddy over IRC at once, sealed. At the same time it goes to Incordex. The small square beside each message shows how far it is:

| Square | Meaning |
| --- | --- |
| dotted | only on your computers so far |
| half | sent to Incordex, waiting for a block |
| gold | in a block, read back and compared |

A buddy who is offline finds your messages in your cabinet at the next sign-on.

**Postage.** Every page costs a few coins, and the writer pays. Without coins, messages still arrive live, and are saved as soon as there is postage. You can send postage to a buddy. New people get a window that explains all this and asks a buddy for the first coin.

**Pictures and typing.** Everybody can choose a small round picture. Buddies get it sealed over IRC, and only your own copy is saved on Incordex. While you type, your buddy sees it. Nothing of that is kept, and Setup turns it off.

**Photos and files.** Choose, drop or paste them. Chatten shows the price first, and then keeps them sealed on Incordex like everything else. Photos lose the place where they were taken.

**Your own node.** The small icon at the bottom opens the page "Node". One switch there keeps the saved chats and pictures of your buddies on your computer too, and checks every block of Incordex. With a deposit, your node also wins new coins, which become postage. The deposit stays yours, and you can take it back at any time. Held data can win too, if you switch it on. Each of these wins shows everybody one piece that you hold, so think about your buddies first.

**Languages.** English, German, Spanish and French. Chatten follows your system, and Setup can choose another one.

**Always there.** Closing the buddy list leaves Chatten in the tray, and a notification tells you who wrote. Chatten can start with the computer and stay signed on. The password lies in the safe store of your system then.

## Try it

You need [Bun](https://bun.sh) 1.5, and Git with access to the private repository of Incordex.

```sh
bun run setup
```

The playground starts everything on your computer and opens the windows of two people in the browser. It needs the [Ergo](https://github.com/ergochat/ergo/releases) IRC server:

```sh
ERGO_PATH=/path/to/ergo bun run playground
```

In PowerShell, write `$env:ERGO_PATH = "C:\path\to\ergo.exe"` first.

## The desktop program

You also need [Rust and the libraries of Tauri](https://tauri.app/start/prerequisites/).

```sh
bun run desktop         # starts Chatten
bun run desktop:build   # builds the installer
```

Chatten looks for an IRC server on `127.0.0.1:6667` and for an Incordex node on `127.0.0.1:7332`. The first start asks for both and can test them. "Setup" changes them later, and also the look.

- **IRC server:** it needs accounts (SASL), `account-tag`, and for "Get a Screen Name" also `draft/account-registration`. Ergo has all of them. Every server that is not on your own computer must offer TLS.
- **Incordex node:** follow the README of Incordex. To earn postage, start the node with `--mine` and the address from the postage window. The interface of the node has no password, so keep it on your own computer.
- **Your own small node:** the icon at the bottom right of the buddy list opens its settings. Switched on, Chatten checks every block itself and keeps what your buddies have saved. It needs a full node that was started with `--light`.

## The packages

| Package | What it does |
| --- | --- |
| `interface` | The windows |
| `desktop` | The native program around them, with as little Rust as possible |
| `desk-application` | The program behind the windows, and the preview for the browser |
| `desk` | Brings everything together: sign-on, chats, postage |
| `desk-protocol` | The commands and events between windows and desk |
| `irc-client` | Signs on, watches buddies, sends lines |
| `whisper` | Cuts sealed messages into IRC lines and joins them again |
| `archive` | The cabinet contract, and everything that talks to an Incordex node |
| `sealing` | Encryption and drawer numbers |
| `identity` | Keys, recovery words, vault and safety numbers |
| `messages` | The format of messages and pages |
| `account-store` | The files on your disk |
| `foundation` | Small helpers |
| `node-keeper` | Runs the Lite Client of Incordex in the background |
| `test-world` | A real IRC server and a real node for tests and the playground |

On Linux, the tray needs `libayatana-appindicator3`. On Windows, notifications need the installer.

## Records

`NOTES.md` says what is true now. `changelog/`, `decisions/` and `findings/` say what changed, why, and what was learned. `plans/` describes how each part is built.

## Checks

```sh
bun run check
```

This runs the types, the coding rules and the tests. The tests of the whole program need `ERGO_PATH` and are skipped without it. After a change to the cabinet contract, run `bun run compile-cabinet`. Cabinets that exist already keep their old code.

## Honest limits

- **Forever means forever.** Nobody can delete a chat. If your recovery words leak years from now, the chats of all those years can be read.
- **The first contact is trusted.** Compare the safety number in "Buddy Info" on the phone to be sure that nobody sits in between. Chatten warns you when the key of a buddy changes.
- **Two people have to be online together once** before their first message can be sealed. After that, everything works offline too.
- **The IRC server knows who talks to whom and when.** It does not know what is said.
- **The node sees which wallet pays.** Use your own node.
- **Chat rooms have up to twelve people,** and nobody can be removed from them. Whoever leaves still knows the key of the room.
- **One computer at a time.** Signing on twice with the same name is not supported yet.
