import assert from "node:assert";
import { applyPlayoffNodePatch } from "./playoff-patch";
import { LIQUIPEDIA_PLAYOFFS_DATA } from "./mock-data";

const b = JSON.parse(JSON.stringify(LIQUIPEDIA_PLAYOFFS_DATA["ganda-putra"]));
// Another admin already scored SF0 — must survive QF0 winner advancing into it
b.semifinals[0].team2.score = 1;
const qfWinner = b.quarterfinals[0].team1.name;
applyPlayoffNodePatch(b, { roundKey: "quarterfinals", matchIndex: 0, fields: { team1Score: 2, team2Score: 0, winnerName: qfWinner } });
assert.equal(b.quarterfinals[0].status, "completed");
assert.ok(b.quarterfinals[0].completedDate);
assert.equal(b.semifinals[0].team1.name, qfWinner);
assert.equal(b.semifinals[0].team2.score, 1, "unrelated SF slot untouched");

// status set after winner wins; winner cleared → no winner flags
applyPlayoffNodePatch(b, { roundKey: "quarterfinals", matchIndex: 0, fields: { winnerName: "", status: "live" } });
assert.equal(b.quarterfinals[0].status, "live");
assert.equal(b.quarterfinals[0].team1.isWinner, false);
assert.equal(b.quarterfinals[0].completedDate, undefined);

// SF1 winner → GF.team2, loser → bronze.team2
const sf = b.semifinals[1];
applyPlayoffNodePatch(b, { roundKey: "semifinals", matchIndex: 1, fields: { winnerName: sf.team2.name } });
assert.equal(b.grandFinal.team2.name, sf.team2.name);
assert.equal(b.bronzeMatch.team2.name, sf.team1.name);
console.log("playoff-patch OK");
