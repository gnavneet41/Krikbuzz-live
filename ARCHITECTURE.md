# Krikbuzz Live architecture

```mermaid
flowchart LR
    Fan[React client] <-->|HTTP and WebSocket| API[Express and ws]
    Sim[Demo simulator] -->|Transactional delivery| DB[(MongoDB replica set)]
    API <-->|Queries and writes| DB
    Sim -->|Committed delivery event| API
    API <-->|Optional cross-instance events| Redis[(Redis)]
    Sim -->|Committed wicket| Push[Web Push providers]
    Push --> Fan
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
| Push subscriptions | Browser endpoints and encryption keys for opted-in fans |
| Push identity | Stable server signing key pair for HTTPS production when deployment secrets are unset |

## Reconnect and ordering

The client reconnects with its last applied sequence. The hub registers the socket before reading the committed sequence watermark, then streams history in ascending pages. While replay runs, incoming delivery events advance the replay boundary. The socket switches to live delivery once its cursor reaches that boundary. A detected sequence gap triggers another replay. A slow socket can close and resume from the last sequence the client applied.

## Scoring and predictions

The simulator commits the ball and score snapshot before publishing the event. The scorekeeper tracks legal deliveries separately from runs and extras. Prediction writes check that the target over has yet to start. The first delivery locks the over, and settlement awards 10 points for an exact bucket or 3 for an adjacent bucket after a completed over.

## AI grounding

The ball feed publishes independently of commentary generation. The worker supplies verified facts and validates Gemini's selections before rendering text. Ask uses Gemini to classify supported questions, then calculates and formats statistics on the server from a committed match snapshot and stored deliveries. Top-scorer questions use the stored batting cards for the current fixture and preserve ties. Unsupported questions and insufficient score data are refused.

## Offline and notifications

The production service worker precaches the versioned app shell. The client saves the latest public match snapshot and recent deliveries locally. If fetching a fresh snapshot fails, the UI restores the saved scorecard and retries.

Web Push sends an encrypted alert from the process that committed the wicket. Expired endpoints are deleted. Dispatch limits concurrent provider requests and coalesces pending wickets under backpressure. Notifications are best effort. MongoDB remains the authoritative source for every delivery.

## Scaling trade-offs

Each process fans out local committed deliveries directly and uses Redis pub/sub to relay deliveries, commentary, chat and standings to other instances. Redis is optional. The MongoDB watermark check recovers missing deliveries if Redis disconnects, with a three-second polling interval. At 100,000 sockets, connection memory, per-socket serialization and outbound bandwidth are likely to be the first constraints. Concurrent reconnects also multiply replay reads. The unlimited HTTP replay response required by the contract can grow with match history. Clients can pass an explicit page size to control replay cost.
