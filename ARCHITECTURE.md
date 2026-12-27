# Krikbuzz Live architecture

```mermaid
flowchart LR
    Fan[React client] <-->|HTTP and WebSocket| API[Express and ws]
    Sim[Demo simulator] -->|Transactional delivery| DB[(MongoDB replica set)]
    API <-->|Queries and writes| DB
    Sim -->|Committed delivery event| API
    DB <-->|Commentary jobs and generated lines| Worker[Commentary worker]
    Worker --> Gemini[Gemini]
    API -->|Question intent and moderation| Gemini
    Worker -->|Commentary event| API
```

## Data model

| Collection | Purpose |
| --- | --- |
| Users and registration state | Password hashes, roles and one-time admin bootstrap |
| Matches | Current score, simulation lease and last committed sequence |
| Balls | Append-only deliveries indexed by match and sequence, including scoring and legal-ball state |
| Predictions and leaderboard entries | One prediction per match, innings, over and fan. Standings aggregate awarded points |
| Chat messages | Approved per-match fan messages |
| Commentary | Per-delivery job state, generated or fallback text, and innings highlights |

## Reconnect and ordering

The client reconnects with its last applied sequence. The hub registers the socket before reading the committed sequence watermark, then streams history in ascending pages. While replay runs, incoming delivery events advance the replay boundary. The socket switches to live delivery once its cursor reaches that boundary. A detected sequence gap triggers another replay. A slow socket can close and resume from the last sequence the client applied.

## Scoring and predictions

The simulator commits the ball and score snapshot before publishing the event. The scorekeeper tracks legal deliveries separately from runs and extras. Prediction writes check that the target over has yet to start. The first delivery locks the over, and settlement awards 10 points for an exact bucket or 3 for an adjacent bucket after a completed over.

## AI grounding

The ball feed publishes independently of commentary generation. The worker supplies verified facts and validates Gemini's selections before rendering text. Ask uses Gemini to classify supported questions, then calculates and formats statistics on the server from a committed match snapshot and stored deliveries. Unsupported questions and insufficient score data are refused.

## Scaling trade-offs

One process fans out committed deliveries directly. Other processes can reconcile the demo watermark from MongoDB on a three-second tick, so cross-instance delivery can exceed one second. At 100,000 sockets, connection memory, per-socket serialization and outbound bandwidth are likely to be the first constraints. Concurrent reconnects also multiply replay reads. A Redis event channel and horizontally sharded gateways would reduce cross-instance latency. MongoDB sequence replay would still cover missed events. The unlimited HTTP replay response required by the contract can grow with match history. Clients can pass an explicit page size to control replay cost.
