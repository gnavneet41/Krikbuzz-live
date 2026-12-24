import { MongoMemoryReplSet } from "mongodb-memory-server";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { randomBytes } from "node:crypto";
const replica = await MongoMemoryReplSet.create({ replSet: { count: 1, args: ["--nounixsocket"] } });
const env = { ...process.env, NODE_ENV: "development", MONGODB_URI: replica.getUri("phase3_smoke"), JWT_SECRET:randomBytes(32).toString("hex"), ADMIN_BOOTSTRAP_ENABLED:"false", SIMULATOR_ENABLED:"true", BALL_INTERVAL_MS:"2500" };
const children = new Set();
const sleep = ms => new Promise(r=>setTimeout(r,ms));
function start(port) {
  const child = spawn(process.execPath, ["src/server.js"], { cwd:"apps/server", env:{ ...env, PORT:String(port) }, stdio:"inherit" });
  children.add(child); child.once("exit",()=>children.delete(child));
  return child;
}
async function stop(child, signal="SIGTERM") {
  if (child.exitCode !== null || child.signalCode !== null) return;
  const done=once(child,"exit"); child.kill(signal); await done;
}
async function wait(port) {
  for(let n=0;n<100;n++) {
    try { const r=await fetch("http://localhost:"+port+"/api/health"); if(r.ok)return; }catch{}
    await sleep(100);
  }
  throw new Error("Backend failed to start");
}
async function page(port) {
  const r=await fetch("http://localhost:"+port+"/api/matches/demo/balls?since=0");
  if(!r.ok) throw new Error("Replay HTTP "+r.status);
  return (await r.json()).balls;
}
try {
  const a=start(5000), b=start(5001);
  await Promise.all([wait(5000),wait(5001)]);
  await sleep(5400);
  const before=await page(5000);
  console.log("Two server processes persisted:",before.map(b=>b.seq));
  if(before.length!==3) throw Error("Expected exactly 3 automatic balls");
  const gaps=before.slice(1).map((b,i)=>new Date(b.createdAt)-new Date(before[i].createdAt));
  if(gaps.some(g=>g<2000 || g>3000)) throw Error("Cadence exceeded 3 seconds");
  console.log("Delivery gaps in ms:",gaps);
  await Promise.all([stop(a),stop(b)]);
  const c=start(5000); await wait(5000); await sleep(500);
  const after=await page(5000);
  console.log("After graceful restart:",after.map(b=>b.seq));
  if(after.length!==4 || after[3].seq!==4) throw Error("Restart did not resume");
  // A hard shutdown does not release its lease; a new process waits for expiry.
  await stop(c,"SIGKILL");
  const d=start(5000); await wait(5000);
  let recovered=false;
  for(let n=0;n<12;n++) {
    await sleep(1000);
    const events=await page(5000);
    if(events.length>=5) {
      if(events.some((b,i)=>b.seq!==i+1)) throw Error("Gap or duplicate");
      console.log("After abrupt restart:",events.map(b=>b.seq)); recovered=true; break;
    }
  }
  if(!recovered) throw Error("Lease recovery failed");
  await stop(d);
} finally {
  await Promise.all([...children].map(c=>stop(c)));
  await replica.stop();
}
