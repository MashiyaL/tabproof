# Organizer inputs

Values we may receive from the Avalanche Uncharted organizers. Every slot below
is **EMPTY** until the organizers publish the real value. Nothing here is a
guess, and no code change is needed to fill any row: put the value in `.env` at
the repository root (or the named file line) and the script, app or document
that reads it picks it up.

| # | Item | Fills this exact slot | Read by | Value |
|---|------|----------------------|---------|-------|
| 1 | Faucet URL | `ORGANIZER_FAUCET_URL` in `.env` | Humans following `docs/SETUP.md` | EMPTY |
| 2 | Submission form URL | `ORGANIZER_SUBMISSION_URL` in `.env` | Humans submitting the project | EMPTY |
| 3 | Submission required fields | `ORGANIZER_SUBMISSION_FIELDS` in `.env` (comma-separated) | Humans submitting the project | EMPTY |
| 4 | Judging criteria, if published | `ORGANIZER_JUDGING_CRITERIA` in `.env` | Demo run sheet review | EMPTY |
| 5 | Track rule variations | `ORGANIZER_TRACK_RULES` in `.env` | Contract and demo review | EMPTY |
| 6 | Network / RPC override | `ORGANIZER_RPC_URL` in `.env` | `offchain/lib/keystore.mjs` (`rpcUrlFor`), used when `FUJI_RPC_URL` is empty | EMPTY |
| 7 | Team name | `ORGANIZER_TEAM_NAME` in `.env` | Credits line in `README.md` | EMPTY |
| 8 | Team credits | `ORGANIZER_TEAM_CREDITS` in `.env` | Credits line in `README.md` | EMPTY |
| 9 | Presentation time limit | `ORGANIZER_PRESENTATION_LIMIT` in `.env` | `docs/DEMO.md` pacing | EMPTY |

## How to fill a row

1. Copy the template once: `cp .env.example .env`.
2. Set the key named in the table to the value the organizers gave us.
3. Nothing else. The next `npm run deploy:fuji`, `npm run deploy:fork`, app
   restart or document read uses it.

Rows 1-5, 7-9 are documentation values: they keep the answer in one known place
so nobody has to guess. Row 6 is wired into the deploy scripts today. None of
these keys are secret, and none of them are `VITE_` prefixed, so none of them
reach the browser bundle.

If an organizer value never arrives, the slot stays EMPTY and the project runs
exactly as it does now: the public Fuji RPC endpoint, the demo flow, and the
testnet faucet's well-known URL in `docs/SETUP.md` are enough.
