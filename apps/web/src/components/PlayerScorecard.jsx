export default function PlayerScorecard({ card, complete }) {
  return <section className="player-card">
    <h3>{card.team} batting</h3>
    <table><caption className="sr-only">{card.team} batting records</caption>
      <thead><tr><th>Player</th><th>Runs</th><th>Balls¹</th><th title="Runs per 100 legal balls faced">SR¹</th><th>4s</th><th>6s</th></tr></thead>
      <tbody>{card.batters.map((row,index) => <tr key={row.name}>
        <th scope="row">{row.name}<small>{row.out ? "Out" : index >= card.next ? "Did not bat yet" :
          !complete && index === card.striker ? "On strike" : "Not out"}</small></th>
        <td>{row.runs}</td><td>{row.legalBalls}</td><td>{row.legalBalls ? (100 * row.runs / row.legalBalls).toFixed(1) : "—"}</td><td>{row.fours}</td><td>{row.sixes}</td>
      </tr>)}</tbody>
    </table>
    <small>¹ Legal deliveries faced. SR is runs per 100 legal deliveries.</small>
    <h3>{card.opposition} bowling</h3>
    <table><caption className="sr-only">{card.opposition} bowling records</caption>
      <thead><tr><th>Player</th><th>Overs</th><th>Runs</th><th>Wkts</th><th>Economy</th></tr></thead>
      <tbody>{card.bowlers.map(row => <tr key={row.name}><th scope="row">{row.name}</th>
        <td>{Math.floor(row.legalBalls / 6)}.{row.legalBalls % 6}</td><td>{row.runs}</td><td>{row.wickets}</td>
        <td>{row.legalBalls ? (row.runs * 6 / row.legalBalls).toFixed(2) : "—"}</td>
      </tr>)}</tbody>
    </table>
  </section>;
}
