# Quality standards

The bar every version of RythMe is held to. Where it falls short, that is a fault, with a level from the table below. How it is checked is in the [testing strategy](TESTING_STRATEGY.md); the numbers are in the [performance standards](PERFORMANCE_STANDARDS.md).

## How serious is a fault

| Level | Means | For example | Release |
|---|---|---|---|
| **P0** | data is lost, or someone else gets in | the library is emptied; a file outside the library can be read | never with one open |
| **P1** | the main thing doesn't work | RythMe doesn't start, music doesn't play or keeps stuttering | never with one open |
| **P2** | a feature is broken, but there is a way around it | one import fails, a page shows wrong numbers | repair first, or name it in the release notes |
| **P3** | small and cosmetic | a text wraps badly | may wait |

When in doubt, choose the more serious level.

## Rules

**Your data**
- No action, crash or full disk may leave the library worse than before. It is written to a new file first, and there is always a last good copy.
- Deleting something for good asks first or can be undone. *Not everywhere yet:* deleting a playlist, and **Clear history** on the History page, happen at once.
- A new version reads the library of every earlier one.

**Behaviour**
- Nothing fails silently: a message says what happened and what to do, in words a listener knows.
- One service that is down never stops the rest. Every request has a time limit.
- What works without internet keeps working without internet.
- A repair or a speed-up never takes a feature away or changes the look by accident.

**Interface**
- Everything works in the dark and the light theme, in English and Indonesian, at the smallest window size and in full screen.
- Each page works with the keyboard, and each button without a text has a name for screen readers.
- New effects follow the performance modes, so *Light* stays light.

**Honesty**
- RythMe says what it knows. Estimates are called estimates, and nothing is made up to fill a page.
- The documents describe the version they ship with. Limits we know of are written down.

The rules for the code itself are in [Contributing](../CONTRIBUTING.md#house-rules).
