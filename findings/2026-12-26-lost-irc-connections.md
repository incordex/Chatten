# A short problem of the network can sign people off for good

- **Date:** 2026-12-26
- **Later:** this is how the program was before the [plan](../plans/staying-connected.md). Its steps show what is different by now.

## How it was checked

The desk of Chatten ran against Ergo 2.16 with its default settings, and against InspIRCd 3.17 with Anope 2.0.12 and with Atheme 7.2.12. Between them stood a small program that cuts the connection, freezes it, or lets it die without a word. Settings of other servers come from their documentation.

## What was found

| What happened | What Chatten did |
| --- | --- |
| The connection was cut | It came back after 10 seconds. Buddies heard a door close and a door open. |
| Every new connection was cut after 0.7 seconds | It tried again every 10 to 11 seconds without end, with two door sounds for every buddy each time. |
| The connection died without a word | Chatten noticed it after 109 to 115 seconds. Until then the window said "online". |
| Messages were written into the dead connection | None was lost. They arrived when the connection was back, up to two minutes later. |
| InspIRCd still held the old connection | It answered "Nickname is already in use". Chatten signed off for good, closed the account and forgot the password. |
| The sign-on service answered with 904 for a moment | Chatten said that the password is wrong, and signed off for good. |
| The services of InspIRCd were not running | `sasl` was missing. Chatten said that the server cannot confirm screen names, and stopped. |
| 25 or 60 messages waited for one buddy, InspIRCd | The server ended the connection with "RecvQ exceeded", because more than 10,240 bytes waited. Chatten signed on and sent everything again. This never ended. 15 messages went well. |
| A second connection with the same name and password, Ergo | Both were online under one name. When the first one was cut, buddies saw nothing. |
| A second connection with the same name, InspIRCd | It got another name. After `RECOVER` (Anope) or `REGAIN` (Atheme) to `NickServ`, the old connection was gone and the second one had the name. Neither knows the word of the other. `GHOST` works only with Atheme, and the name has to be asked for afterwards. |
| Both connections sent each other a notice, InspIRCd | Each one arrived with the name of the account, so a program can recognize its own person. |
| 150 names to watch, InspIRCd | It took 100 and refused the rest with 734. Chatten shows the rest as offline. |
| Five wrong passwords in five seconds, Ergo | The right one worked afterwards. |
| The program was killed | Buddies saw it at once, because the system closed the connection. |
| The server sent 26 kinds of broken lines | The desk went on. |

- **Five lines, then wait for the answer to a `PING`:** 60 long lines arrived without trouble, after 62 seconds on InspIRCd and 34 seconds on Ergo. All at once, InspIRCd ended the connection.
- **Limits of servers in their default settings:** Ergo allows 32 new connections in 10 minutes from one address, and drops a silent connection after 150 seconds. Solanum allows 4 new connections in 60 seconds and 20 waiting lines. InspIRCd allows 3 connections from one address in its example, and UnrealIRCd 8,000 waiting bytes. `MONITOR` often ends at 100 names.
- **Routers forget silent connections.** In a [study of 34 home routers](http://conferences.sigcomm.org/imc/2010/papers/p260.pdf), the fastest one did it after 239 seconds, and half of them within an hour. Chatten sends something every 30 seconds, so this is no danger.

## What follows

- A refusal after a good sign-on is not final. The [plan for staying connected](../plans/staying-connected.md) covers every line of the table.
- The answer to a `PING` proves that the server has worked through everything before it. This works on every server, whatever its limits are.
- A stopped process is no copy of a sleeping computer, because its clock goes on. Sleep has to be tried on a real computer.

## Later

- With the second connection, the same silent death was over after 41 seconds. Both texts that were written meanwhile arrived in the same moment, and no window saw a gap.
- A network that stood still for 60 seconds caused no gap at all.
- A line that only the program had lost was replaced on InspIRCd after 11 seconds with Anope and after 6 seconds with Atheme. Five of them are the question to the other computer.
