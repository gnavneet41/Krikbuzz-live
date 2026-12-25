# Phase 4 · Live match feed

Connect to `ws://localhost:5000/ws?matchId=demo&since=0`. Use `wss` with an HTTPS deployment. The public read-only feed shares the Express HTTP listener. Browser clients must present the configured `CLIENT_ORIGIN`. Native clients may omit Origin. The server requires one demo match ID and one nonnegative safe-integer cursor.

## Frames and recovery

The cursor is exclusive. Each `{"type":"ball","ball":...}` frame carries the same serialized delivery as the balls REST endpoint, including cumulative runs, wickets, legal balls and innings state. A `{"type":"ready","since":42}` frame marks completion of connection replay through sequence 42. Live frames continue on the same socket.

The scoreboard loads a REST snapshot and its eight most recent deliveries. It connects from the snapshot sequence, ignores duplicate events and advances only on the next contiguous sequence. A gap or broken connection triggers a reconnect with jittered exponential backoff (up to 30 seconds). A cursor ahead of stored history triggers a fresh snapshot. The previous score stays visible during recovery.

## Commit and ordering

The simulator renews its MongoDB lease in the same transaction that inserts the ball and advances the match. Manual simulation uses the same append function. The function emits a local delivery event after the transaction resolves with majority write concern. Aborted attempts and lease misses produce no event.

Before reading the replay watermark, the server registers the socket in buffering mode. It coalesces notifications into one highest observed sequence per client. An indexed MongoDB query streams the missing range in pages of up to 64 balls. After checking the cursor against the latest watermark, the server switches to live delivery synchronously. A later notification arriving out of order triggers the same range repair. Each connection has a 256 KiB outbound budget and a 30-second ping interval. A missed pong terminates the connection at the next heartbeat. Shutdown sends close code 1001 and gives clients one second to finish.

## Deployment boundary

Run one backend process for this phase. The lease fences automatic writers across processes, but each WebSocket server observes only commits published inside its own process. A client connected to another instance can remain stale until it reconnects or a local event triggers gap repair. MongoDB retains the replay history across restarts. Multi-instance live delivery would require a shared notification source, such as MongoDB change streams or Redis pub/sub with MongoDB replay.
