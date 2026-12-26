# English in the code, one dictionary for each language

> **Changed:** a new language no longer starts the program again. See [the newer decision](2026-12-26-language-without-a-restart.md).

- **Date:** 2026-12-26
- **Decided by:** The owner wanted other languages. Claude chose the languages and the way, not reviewed by the owner

## Decision

- The first languages are German, Spanish and French.
- The English text is the key of its translation. Each language is one JSON file.
- The words address the person informally ("du", "tú", "tu").
- The desk sends English texts with values, and the windows translate them.
- The three groups of a new buddy list are kept in English and shown translated. Groups that somebody has typed never change.
- Changing the language starts the whole program again.

## Why

With English in the code, everybody can read a window without looking into another file, and a missing translation shows English words instead of nothing. A test reads the code and fails when a text is missing in one of the languages.

Many words are placed only once, when a window opens. A new start changes all of them together, and no window can be left behind in the old language.

## What else was possible

- Names such as `buddy-list.empty-title` as keys. The same English word can then have two translations, but the code gets harder to read.
- Loading the windows again without a new start. The buddy list would forget the password that it needs after a lost connection, and would create a second icon in the tray.
