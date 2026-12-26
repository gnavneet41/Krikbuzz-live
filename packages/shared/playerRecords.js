// Fixed simulation XIs. Names identify the same squad members across replays.
const india = {
  name: "India",
  xi: ["Rohit Sharma", "Shubman Gill", "Virat Kohli", "Suryakumar Yadav", "Rishabh Pant", "Hardik Pandya", "Ravindra Jadeja", "Axar Patel", "Kuldeep Yadav", "Jasprit Bumrah", "Arshdeep Singh"],
  attack: [9, 10, 5, 8, 7]
};
const newZealand = {
  name: "New Zealand",
  xi: ["Finn Allen", "Devon Conway", "Kane Williamson", "Daryl Mitchell", "Glenn Phillips", "Mark Chapman", "Mitchell Santner", "Michael Bracewell", "Matt Henry", "Lockie Ferguson", "Trent Boult"],
  attack: [10, 8, 9, 6, 7]
};

export function fixture(innings) {
  return innings % 2 ? { batting: india, fielding: newZealand } : { batting: newZealand, fielding: india };
}

export function openingCard(innings) {
  const { batting, fielding } = fixture(innings);
  return {
    innings, team: batting.name, opposition: fielding.name, striker: 0, partner: 1, next: 2,
    batters: batting.xi.map(name => ({ name, runs: 0, legalBalls: 0, fours: 0, sixes: 0, out: false })),
    bowlers: fielding.attack.map(index => ({ name: fielding.xi[index], legalBalls: 0, runs: 0, wickets: 0 }))
  };
}

export function participants(card, over) {
  return {
    striker: card.batters[card.striker].name,
    nonStriker: card.batters[card.partner].name,
    bowler: card.bowlers[(over - 1) % card.bowlers.length].name
  };
}

// Apply once in sequence. Only the affected batter and bowler rows change.
export function recordDelivery(card, ball) {
  const batters = card.batters.slice();
  const bowlers = card.bowlers.slice();
  let { striker, partner, next } = card;
  const batter = batters[striker];
  batters[striker] = { ...batter, runs: batter.runs + ball.batRuns,
    legalBalls: batter.legalBalls + Number(ball.isLegal), out: ball.isWicket,
    fours: batter.fours + Number(ball.batRuns === 4), sixes: batter.sixes + Number(ball.batRuns === 6) };
  const index = (ball.over - 1) % bowlers.length;
  const bowler = bowlers[index];
  const byes = ball.extraType === "bye" || ball.extraType === "leg-bye";
  bowlers[index] = { ...bowler, legalBalls: bowler.legalBalls + Number(ball.isLegal),
    runs: bowler.runs + (byes ? 0 : ball.runs), wickets: bowler.wickets + Number(ball.isWicket) };
  if (ball.isWicket && !ball.inningsComplete) striker = next++;
  const penalty = Number(!ball.isLegal);
  if ((ball.runs - penalty) % 2 === 1) [striker, partner] = [partner, striker];
  if (ball.overComplete) [striker, partner] = [partner, striker];
  return { ...card, batters, bowlers, striker, partner, next };
}
