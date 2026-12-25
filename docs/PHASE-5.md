# Phase 5 · Predictions and standings

A fan can submit one prediction for each unstarted over of the available innings. While an innings is in progress, fans can choose any remaining unstarted over in that innings. After its final delivery, the next innings opens. Innings and overs are numbered from one.

## Submit a prediction

Send a fan bearer token to `POST /api/matches/demo/predictions` with a JSON body such as `{"innings":1,"over":3,"bucket":"6-10"}`. Success returns HTTP 201 with a `prediction` object. The server returns 409 for a duplicate or locked over, 400 for an invalid target or bucket, 401 for a missing or expired session, and 403 for an admin account.

The first delivery locks the over, including a wide or no-ball. The admission transaction increments a revision on the match document before checking the window. Every delivery transaction also writes that document. MongoDB serializes conflicting transactions and the unique prediction index enforces one entry per fan, match, innings and over.

## Settlement

The sixth legal delivery settles the over using its accumulated runs, including extras. An exact bucket earns 10 points, an adjacent bucket earns 3, and the opposite bucket earns 0. An early innings ending voids predictions for unfinished and unplayed overs. A completed over that ends the innings still scores.

The delivery, prediction statuses and per-fan match totals commit together. Settlement selects only pending predictions. An aborted attempt rolls back its score changes, and retrying a settled over leaves its totals intact. Each fan enters the leaderboard on the first settled prediction, including a zero-point result. Voids do not count as settled predictions.

## Leaderboard

`GET /api/matches/demo/leaderboard` is public. It returns `matchId`, the snapshot sequence `seq`, up to 50 ranked `entries`, and `hasMore`. Each entry contains rank, display name, total points and settled prediction count. Request subsequent pages with `?offset=50`, `?offset=100` and so on. Equal totals use ascending user ID for deterministic ordering.

After settlement commits, the existing match socket broadcasts a `leaderboard` frame containing the first page. The UI displays the top 50, reloads standings after reconnect, and uses sequence numbers to discard older snapshots. Phase 4's single-backend broadcasting scope still applies.

The prediction panel supports fan registration, sign-in and sign-out. It keeps the session token in page memory. A page reload requires signing in again, while saved predictions and points remain in MongoDB.
