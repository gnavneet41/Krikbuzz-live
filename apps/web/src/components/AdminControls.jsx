import { useState } from "react";
import { requestJson } from "../services/matchApi.js";

export default function AdminControls({matchId, session}) {
  const [pending, setPending] = useState(false);
  const [notice,setNotice] = useState("");
  async function simulate() {
    setPending(true);
    try {
      await requestJson("/matches/"+matchId+"/simulate", {method:"POST", headers:{Authorization:"Bearer "+session.token}});
      setNotice("Delivery committed.");
    } catch (error) {
      setNotice(error.message);
    } finally { setPending(false); }
  }
  return <section className="panel"><h2>Simulator</h2><button disabled={pending} onClick={simulate}>{pending ? "Committing…" : "Simulate one delivery"}</button><p role="status">{notice}</p></section>;
}
