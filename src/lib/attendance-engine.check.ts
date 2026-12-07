// Run: npx tsx --tsconfig tsconfig.json src/lib/attendance-engine.check.ts
// Guards the bug where QF (1A vs 2B / 1B vs 2A) was callable before Grup A & B finished.
import assert from "node:assert";
import { evaluateTournamentAttendance } from "./attendance-engine";
import { LIQUIPEDIA_GROUP_A, LIQUIPEDIA_GROUP_B, LIQUIPEDIA_PLAYOFFS_DATA } from "./mock-data";
import type { GroupStageData } from "@/types/tournament";

const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x));

function run(groups: GroupStageData[]) {
  const bracket = clone(LIQUIPEDIA_PLAYOFFS_DATA["ganda-putra"]);
  // QF already has real names (like the live bracket did with A2/B1), so only the gate decides
  bracket.quarterfinals.forEach((q, i) => {
    q.team1.name = `Team Q${i}a`;
    q.team2.name = `Team Q${i}b`;
  });
  const res = evaluateTournamentAttendance({
    allGroupsData: { "ganda-putra": groups },
    allPlayoffsData: { "ganda-putra": bracket },
    checkedInKeys: new Set(),
    phoneDirectory: {},
    todayISO: "2026-12-07",
  });
  return res.allUpcomingMatches.filter((m) => m.groupId === "quarterfinals").map((m) => m.groupIndex);
}

const a = clone(LIQUIPEDIA_GROUP_A);
const b = clone(LIQUIPEDIA_GROUP_B);
a.matches.forEach((m) => (m.status = "completed"));
b.matches.forEach((m, i) => (m.status = i === 0 ? "upcoming" : "completed"));
assert.deepEqual(run([a, b]), [], "Grup B belum selesai → QF A/B tidak boleh masuk antrean");

b.matches.forEach((m) => {
  m.status = "completed";
  m.score1 = 2;
  m.score2 = 1;
});
a.matches.forEach((m) => {
  m.score1 = 2;
  m.score2 = 0;
});
a.matches[0].score1 = 0;
a.matches[0].score2 = 0; // finished as "skor menyusul"
assert.deepEqual(run([a, b]), [], "Grup A masih ada skor menyusul (0-0) → QF tetap tertahan");

a.matches[0].score1 = 2;
assert.deepEqual(run([a, b]).sort(), [0, 2], "Grup A & B selesai → QF1 & QF3 masuk, QF C/D tetap tertahan");
console.log("attendance-engine QF gate OK");

// --- buildCallQueue: BERSIAP limited by empty tables, busy players → TUNGGU, no double-booking
import { buildCallQueue, type EvaluableMatch } from "./attendance-engine";
const P = (k: string, busyTable: number | null = null) => ({
  athleteKey: k, displayName: k, bidangName: "", isPresent: true, isBusy: busyTable !== null, busyTable,
});
const M = (uid: string, t1: ReturnType<typeof P>[], t2: ReturnType<typeof P>[]) =>
  ({ uid, team1Players: t1, team2Players: t2, readiness: t1.concat(t2).some((p) => p.isBusy) ? "queued" : "ready" }) as unknown as EvaluableMatch;

const q = buildCallQueue(
  [
    M("1", [P("fab")], [P("idham")]),
    M("2", [P("alwin", 1)], [P("ary")]),     // player live on M1
    M("3", [P("ilham")], [P("idham")]),      // shares idham with #01
    M("4", [P("ricky")], [P("som")]),
    M("5", [P("dika")], [P("amel")]),        // only 2 tables free → ANTRI
  ],
  2
);
assert.deepEqual(
  q.map((x) => `${x.number}:${x.status}${x.waitingOn ? " " + x.waitingOn : ""}`),
  ["1:bersiap", "2:tunggu M1", "3:tunggu #01", "4:bersiap", "5:antri"]
);
console.log("buildCallQueue OK");
