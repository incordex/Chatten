# Chatten

An instant messenger with the windows of the late nineties and the finish of today. IRC signs people on, Incordex keeps every chat. `README.md` explains how to use it. Read `NOTES.md` before you start.

**This repository is public, and Incordex is private.** Never write private details of Incordex here, never commit its code, and never publish a built program, because it contains compiled Incordex code. Examples use invented people, never real names.

## After every code change

Update these in the same pull request as the code. A pull request without them is not finished.

1. **`changelog/`**: one new file for the pull request.
2. **`decisions/`**: a new file for each choice that somebody could have made differently, with who decided it.
3. **`findings/`**: a new file for whatever was measured, discovered or learned the hard way.
4. **`NOTES.md`**: correct the lines that the change makes wrong, and add what is newly true.
5. **`plans/`**: bring the implementation plan to what was really built, or write one if there is none.

The `README.md` in each folder shows the format. If a change brings no decision or no finding, write none, and do not invent one. More commits in an open pull request update its existing files.

## Coding rules

- Comment everything: methods, statements, variables, functions, returns and iterations.
- Put an empty line above each comment.
- Write no loops. Use only native iterating methods, each in a method of its own.
- Use no magic numbers. Every value gets a well-named constant.
- Use very descriptive names, never short ones.
- Never set or pass on `null`, `undefined` or `NaN`. A missing value is an `Optional`.
- In HTML, `id` is for elements that appear once, `data-*` for repeated ones, and `name` only for form elements and frames.

## Checks

- `bun run check` runs types, coding rules and tests. All of them pass before a pull request.
- Set `ERGO_PATH`, otherwise the tests of the whole program are skipped.
- Look at changed windows in the browser with `bun run playground`, light and dark. Then look at them in the real program, because its web view behaves differently.

## Changes that touch other people

- Buddies can have older versions. Give a new kind of whisper a new number in `whisper-content.ts`. Old versions ignore numbers they do not know.
- Pages on Incordex are permanent. A new format needs a new version, and the old one must stay readable.
- Files on disk can come from an older version. `completeAccountState` fills in what is missing.
