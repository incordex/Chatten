# Staying connected to the IRC server

**State:** built. The checks with a real computer that sleeps are still open

## Goal

Whoever signs on stays on the IRC server for as long as Chatten is online. Only two things end that: the person signs off, or the person quits.

- **Nothing else signs anybody off.** Not a refusal, not a server that restarts, not a night without network.
- **Gaps are short.** On a working network Chatten is back within 2 seconds after a cut.
- **Gaps are quiet.** Buddies neither see nor hear a gap of less than 30 seconds.
- **The truth is shown.** The window says when the connection is unsteady, since when it is good, and when the next attempt comes.
- **The other direction counts too.** After "Sign Off" and "Quit" nobody looks online.

No program can stay connected while the computer sleeps or has no network. Then the goal is to be back at once.

## What ends a connection today

The experiments are in [the finding](../findings/2026-12-26-lost-irc-connections.md).

| Case | Today | Planned | Stage |
| --- | --- | --- | --- |
| 1. Network cut | back after 10 s | first attempt at once | 1 |
| 2. Server is away for hours | attempt every 10 s, can hit limits | goes on without end, with pauses that fit the reason | 1 |
| 3. "Too many connections", banned (465) | attempt every 10 s | wait at least 2 minutes | 1 |
| 4. Password service is away (902, 904 to 906, `FAIL`, or `sasl` is missing) | signed off for good | keep trying, because this password has worked | 1 |
| 5. Lost while the 24 words are on the screen | signed off, words are gone | the step stays open and the connection comes back | 1 |
| 6. First sign-on fails because of the network | only repeated with "Stay signed on" | always repeated, with "Cancel" | 1 |
| 7. A new name is registered, but the answer gets lost | the next attempt hears "exists already" | the next attempt signs on with the same password | 1 |
| 8. Address of the server is changed in Setup | the next reconnect uses it, with the account of the old server | the visit keeps its server, as the text promises | 1 |
| 9. Many lines at once | thrown out again and again | one queue with a pace | 2 |
| 10. More buddies than the server watches | the rest stays offline forever | the rest is asked with `ISON` | 2 |
| 11. Connection dies without a word | noticed after up to 2 minutes | noticed after 20 to 50 s | 3 |
| 12. Computer wakes up, or changes its network | as case 11 | checked within 5 s, answered within 10 s | 3 |
| 13. Server still holds the old connection (433, 436, 437, or 432 for a name that worked) | signed off for good | take the name back | 4 |
| 14. Server gives the person another name (`NICK`) | not noticed, buddies see somebody offline | take the name back | 4 |
| 15. Same person signs on at a second computer | on some servers both throw each other out | the newer one stays, the older one waits | 4 |
| 16. Short gap | two door sounds at every buddy | nothing | 5 |
| 17. The desk crashes | the program ends | the desk starts again and signs on | 6 |
| 18. The language is changed | the whole program starts again, and without "Stay signed on" the person is signed off | only the windows load again, the desk goes on | 6 |
| 19. One strange line of the server | 26 kinds were tried, none crashed the desk | a failure skips only that line | 6 |
| 20. System without a tray, buddy list closed | the program ends | the buddy list is minimized | 6 |
| 21. Computer falls asleep alone | connection ends | can be prevented, off by default | 6 |
| 22. "Quit", or the program is killed | the system closes the connection, buddies see it at once | the same, 30 s later because of case 16 | none |
| 23. The computer loses power | the server notices alone, on Ergo after 2.5 minutes | the same | none |

## How it works

### Three parts instead of one

- **`IrcSession`** stays one single connection. It learns to say *why* it ended.
- **`ConnectionKeeper`** (new, in `irc-client`) belongs to one visit, from "Sign On" to "Sign Off". It opens sessions, one after the other or two next to each other, and gives the desk one steady thing to talk to.
- **The desk** no longer decides about reconnecting. It opens the account at the first sign-on and closes it at the last sign-off.

The keeper gets its address, name and password once, so later changes in Setup cannot reach it. Only somebody who has never got in is different: a corrected address is tried at once.

### Reasons for an end

| Reason | Examples | Before the first good sign-on | Afterwards |
| --- | --- | --- | --- |
| `unreachable` | no address found, no connection | try again | try again |
| `broken` | cut, no answer, certificate not accepted | try again | try again |
| `busy` | "too fast", "too many", 465 | try again, 2 minutes at least | the same |
| `refused` | 902, 904 to 906, `FAIL` | show it and stop | try again after 1, 2 and 5 minutes, then every 5 |
| `name` | 432, 433, 436, 437, another name | show it and stop, except 433, 436 and 437 with a right password | take the name back |
| `unfit` | needed abilities are missing, as on InspIRCd while its services are away | show it and stop | as `refused` |
| `wanted` | "Sign Off", "Quit" | stop | stop |

Servers write free text after `ERROR`. The keeper only searches it for a few words such as "throttle", "too fast" and "too many". Every other text counts as `broken`.

If `refused` lasts longer than 10 minutes, the window also says that the password may have been changed elsewhere, and offers to type it again. The attempts go on.

### Pauses

- **The server was reached:** at once, then after 10, 20, 60 and 120 seconds, then every 120 seconds.
- **The server was not reached:** at once, then every 15 seconds, and every 60 seconds after an hour. Such an attempt does not count for the limits of the server, and it is the quickest way to notice that a router is back.
- Each pause except the first is up to a quarter longer or shorter by chance. After a restart of the server, not everybody comes at the same moment.
- The pauses start again from the beginning only after a connection has been good for 60 seconds. Otherwise a connection that breaks at once would be tried without a pause.
- Waking up, a new network, and "Connect now" start an attempt at once. The server never sees more than 3 connections in 60 seconds and 15 in 10 minutes, second connections included. This stays below the default limits of the servers in the finding.

### One queue for all lines

- Lines wait in the queue. Up to 5 lines or 2,048 bytes are on their way. After the third one, or when something waits, a `PING` follows. The answer proves that everything before it was read, and makes room for the next lines. A line always goes when nothing is on its way, even when it is long.
- The server sets the pace with that. No setting is needed, and slow servers are never flooded.
- Order: messages, then receipts and status, then questions about buddies, then pictures. Within one kind the order stays. Lines of a picture leave one at a time, so that a message never waits behind five of them.
- Typing signs are dropped when they cannot go out at once.
- `PONG`, `QUIT` and everything for signing on never wait.
- The pause of 700 ms between lines of a picture goes away, because the queue replaces it.
- When a connection ends, its queue is emptied. Messages without a receipt are sent again after the next sign-on, as today.
- Names beyond the number in `MONITOR=…`, or refused with 734, are asked with `ISON`, in lines of 15 names, up to 60 names every 30 seconds. With more names, they take turns. An answer to `ISON` counts only for the names of its question.

### Noticing a dead connection

- Every 30 seconds a `PING` goes out, unless an answer is still missing. Any line of the server counts as a sign of life.
- Each line that the server may still have to read adds 2 seconds to the times below, because slow servers need them.
- No answer after 10 seconds: the connection is **unsteady**. New lines wait in the queue. The window says so with stage 5.
- No answer after 20 seconds: the keeper opens a second connection **next to** the old one. If the old one answers before the new one is signed on, it stays. Otherwise the new one takes over, and the old one is closed. So a wrong alarm costs nothing. No answer after 60 seconds: the old one is given up in any case.
- After a takeover the desk greets everybody again, although there was no gap. Both sides then repeat what got lost with the old connection.
- Every 5 seconds a tick compares the clock and the network addresses of the computer. A jump of more than 15 seconds means that the computer slept. After a jump or a new address a `PING` goes out at once, and the second connection opens after 5 seconds instead of 20.
- During a gap, the same signal starts the next attempt at once.
- The connection to Incordex needs none of this. Every question opens a connection of its own, and the next round comes after 2 seconds.

### Taking the name back

After 433, 436, 437 or 432, unless the name is new. The password proves that the name belongs to the person, so this also works for the first sign-on of a visit:

1. Take a name for the moment, such as `MilaS_482`. It has at most 9 characters, which every server accepts, because the limit is not known yet. Finish signing on with the password. The desk does not hear about this step, so nothing is sent or shown under that name.
2. Ask the holder of the name with a notice whether it is alive. Chatten answers such a question only when the server confirms that it comes from the **same account**. The notice contains nothing secret.
3. An answer within 5 seconds means that another computer of the same person is really there. See the next part.
4. No answer: ask `NickServ` with `REGAIN`, then `RECOVER`, then `GHOST`, 5 seconds each. The first two also give the name back, so the session waits for `NICK` from the server. Before each word and after the last one it also asks for the name itself. The commands carry no password. They stop as soon as the server confirms the name.
5. Still another name: leave, and try again after the usual pause. The old connection ends on the server alone after a few minutes.

A sign-on by hand skips steps 2 and 3, because the person has decided already.

Commands go only to the service with the name `NickServ`, and only on a connection that is signed on with an account. Ergo needs none of this, because it lets the same account join itself. The five steps were tried by hand: `REGAIN` works with Atheme 7.2 and is unknown to Anope 2.0, `RECOVER` works with Anope and is unknown to Atheme, and `GHOST` works with Atheme alone.

### Two computers of one person

- **A person who signs on by hand wins.** The older computer loses its connection. Starting Chatten by hand with "Stay signed on" counts as well.
- **A start together with the computer is automatic**, and so is every attempt of the keeper.
- **An automatic attempt never wins against a living computer.** The older one tries again, gets an answer in step 3, and stops. Its window says "You are signed on at another computer", with the button "Sign on here".
- It tries again every 5 minutes. When the other computer is off, it comes back alone.
- Messages keep arriving there through Incordex.
- On Ergo both stay online under one name. That is as today.
- A computer with an older version does not answer and loses its name. That is no worse than today.

### Quiet gaps

- **For buddies:** somebody who goes offline is shown as online for 30 more seconds. Only then the door closes. If the person is back before that, there is no sound and no notification. What waited is sent again all the same.
- **What a sign-on does stays:** everybody online gets the own card and status again. This makes the other side send what got lost in the dead connection. The experiments showed that this works, also on Ergo, where the other side saw no gap. Only sounds and notifications are left out.
- **For oneself:** after the own reconnect all buddies are asked again, but nobody "arrives". Until the answers are here, the list keeps its last state and is a little paler.
- A buddy who really signs off is therefore shown 30 seconds too long. Only the display waits. The courier knows the truth at once, so a message in that time is kept and sent later, and "last seen" has the right time.
- Buddies with an older version still hear the doors.

### What the window shows

- The line below the own name appears only when something is wrong: "The connection is unsteady", "No connection. Next try in 40 seconds" with "Connect now", or "You are signed on at another computer" with "Sign on here". A good connection needs no words.
- Setup, Connection, a page of its own: since when the connection is good, how many gaps this visit had, how long they were together, and the last 20 with time and reason. The list lives in memory and goes away with "Sign Off". It never leaves the computer.
- A notification comes only when a gap lasts longer than 5 minutes, and once.
- All texts in all four languages.

### Program and computer

- **The desk crashes:** the Rust part starts it again, up to 3 times in 10 minutes. After that the program ends with a message. The Rust part keeps the last "sign on" and the away message in its memory, gives it to the new desk, and forgets it with "Sign Off". A name that was new is then an existing one. Nothing is written to the disk. The windows notice only a gap.
- **Another language:** every window loads its page again. The desk and the connection go on, and the windows ask for the present state.
- **Strange lines:** each line of the server is handled on its own. A failure is written to the log of the desk, without the line itself.
- **Sleep:** the new choice "Keep this computer awake while I am signed on" in Setup, General. It is off by default, because it costs power. It uses the crate `keepawake` 0.6 (Windows, macOS, Linux). The screen can still turn off. Closing a laptop still sends it to sleep.
- **Without a tray:** closing the buddy list minimizes it while somebody is signed on. "Quit" ends the program.
- **After a restart of the computer:** "Stay signed on" together with "Start with the computer" brings everything back. When somebody turns on the first one, the second one is offered.

### Really gone

- "Sign Off" and "Quit" send `QUIT` on every open connection, also on a second one, and stop every waiting attempt. Even without `QUIT` the server notices the end, because the system closes the connection.
- Ergo can keep accounts online without a connection ("always-on"). Chatten asks for that with `PERSISTENCE GET` where the server offers it. If it is on, Setup says that buddies keep seeing the person. Chatten does not change it, because other programs of the person can depend on it.

## Files

- `packages/irc-client/source/irc-session.ts`: reasons for an end, name for the moment, `NICK`, 437, 734, limits from 005
- `packages/irc-client/source/connection-keeper.ts` (new): the visit, pauses, second connection
- `packages/irc-client/source/line-queue.ts` (new): order, packs, answers
- `packages/irc-client/source/surroundings-watcher.ts` (new): clock and network addresses
- `packages/irc-client/source/presence-watcher.ts` (new): who is watched by the server, and who has to be asked
- `packages/irc-client/source/name-recovery.ts` (new): the five steps
- `packages/irc-client/source/attempt-planner.ts` (new): how long to wait, without timers of its own
- `packages/irc-client/source/connection-end.ts` (new): the reasons
- `packages/irc-client/source/connection-rhythm.ts` (new): all durations in one place, so that tests can use short ones
- `packages/desk/source/connection-log.ts` (new): gaps of the visit
- `packages/desk/source/door-keeper.ts` (new): late doors
- `packages/desk/source/desk.ts`: uses the keeper, keeps the visit, tick for clock and network
- `packages/desk/source/courier.ts`: late doors, no sounds after an own reconnect, no picture timers
- `packages/desk-protocol`: the state of the connection in the snapshot, the command "connect now", and whether a sign-on is automatic
- `packages/interface`: status line, Setup, sign-on, texts in three languages
- `packages/desktop/source-tauri/source`: desk that starts again, keeping awake
- `packages/test-world/source/breakable-network.ts` and `stubborn-server.ts` (new)

Nothing on Incordex and no file on disk changes. No new kind of whisper is needed, because the question to another computer is no whisper.

## Steps

Each stage is one pull request, and Chatten is better after each of them.

- [x] **1. Nobody is signed off anymore.** Keeper, reasons, pauses, visit with its own server, lost connection while the words are shown, repeated first sign-on. A name that is still taken is only waited for in this stage. The breakable network and the stubborn server for tests come first.
- [x] **2. One queue.** Packs with `PING`, order, pictures in the queue, `MONITOR` limits.
- [x] **3. Dead connections are noticed.** Unsteady state, second connection, clock and network addresses.
- [x] **4. The name comes back.** Five steps, two computers.
- [x] **5. Quiet gaps and a true display.** Late doors, status line, list of gaps.
- [x] **6. Program and computer.** Desk starts again, strange lines, keeping awake, no tray, really gone.
- [x] **7. Long test.** `bun run long-test`. One hour, and three rough runs of 20 minutes, took the place of eight hours.

## Checks

| Check | Passed when |
| --- | --- |
| Cut on a good network | back within 2 s, buddy hears and sees nothing |
| Every connection cut after 0.7 s, for 10 minutes | at most 10 attempts, and the buddy hears doors only for gaps of more than 30 s |
| Frozen for 15 s, then free again | same connection, nothing lost, nothing sent twice on the screen |
| Dies without a word | new connection within 50 s, on Ergo without a gap for buddies |
| 433 for 2 minutes | never signed off, back after the name is free |
| 904 for 3 minutes after a good sign-on, and services away on InspIRCd | never signed off, back within 5 minutes after they return |
| Wrong password at the first sign-on | one attempt, clear text, no repetition |
| 60 waiting messages, InspIRCd and Ergo | all arrive in order, no disconnect |
| 150 buddies on a server that watches 100 | all show the right state |
| Two computers, InspIRCd with Anope | newest stays, no fight in 10 minutes, older one comes back when the newer one quits |
| Old and new version of Chatten together | chat works in both directions |
| Desk killed three times | signed on again each time, no chat lost |
| Language changed while signed on | same connection |
| Answer to a registration lost | signed on at the next attempt |
| "Quit" and "Sign Off", also while connecting | buddy sees "offline" within 35 s, no connection is left |
| Real sleep for 5 minutes, network from cable to wireless, router restart | connected within 25 s after the network is back |
| **Long test:** hours with a random cut, freeze or silent death every 1 to 10 minutes | connected at the end, every message arrived once, memory does not grow |

All others and the long test run automatically, with the stubborn server in place of InspIRCd. The ones with InspIRCd, Anope and Atheme are also done once by hand. The checks with sleep and a changed network need a real computer. A laptop with Windows is the most important one, because Chatten has never run there.

## How this plan was checked

- **First check, on real servers:** the uncertain parts were tried with Ergo 2.16, and with InspIRCd 3.17 together with Anope and Atheme. This changed the order of the words to `NickServ`, added the missing `sasl`, and confirmed the packs with `PING`, the question between two computers, the second connection on Ergo, and the limit of 100 watched names.
- **Second check, against the code and once more by experiment:** it added the lost registration, the change of the language, and the shorter pause for a server that cannot be reached. It took away two problems that do not exist: a program that quits is seen at once, and strange lines do not crash the desk.

## For owners of a server

The default settings of Ergo work. Two things help: allow more connections for each address when many people share one, and let the service that checks passwords start before the server does.

## Not planned

- A program that stays on IRC while Chatten is closed (a "bouncer", or "always-on" in Ergo). The person would look online without being there.
- Waking a sleeping computer.
- Several servers for one visit. One name for a network of servers can already have many addresses.
- Goodbye messages to every buddy, so that they can tell a gap from an end. They would slow down signing off, and 30 seconds are short.

## Choices the owner may want to change

- The newer computer wins, and the older one waits.
- Buddies see somebody 30 seconds longer than the person is really there.
- Keeping the computer awake is off until somebody turns it on.
- During a visit the password stays in the memory of the program, now in two places instead of one.

## Checked

The long test passed four times, see `findings/2026-12-26-long-test.md`. Both people were online at the end, nobody was ever signed off, every message arrived once, and the memory did not grow.

## Open

- Whether the 30 seconds for quiet gaps feel right, has to be seen in daily use.
- UnrealIRCd and Solanum were only read about, not tried.
- Real sleep, a change of the network, and a router that restarts, best on a laptop with Windows.
- The long test for a whole night: `bun run long-test 480 60 600`.
