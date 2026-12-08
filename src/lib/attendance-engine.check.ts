// Run: npx tsx --tsconfig tsconfig.json src/lib/attendance-engine.check.ts
// Guards the bug where QF (1A vs 2B / 1B vs 2A) was callable before Grup A & B finished.
import assert from "node:assert";
import { evaluateTournamentAttendance } from "./attendance-engine";
import { LIQUIPEDIA_GROUP_A, LIQUIPEDIA_GROUP_B, LIQUIPEDIA_PLAYOFFS_DATA } from "./mock-data";
import type { GroupStageData } from "@/types/tournament";

const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x));

function run(groups: GroupStageData[]): Record<number, string[]> {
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
  return Object.fromEntries(
    res.allUpcomingMatches.filter((m) => m.groupId === "quarterfinals").map((m) => [m.groupIndex, m.pendingGroups ?? []])
  );
}

const a = clone(LIQUIPEDIA_GROUP_A);
const b = clone(LIQUIPEDIA_GROUP_B);
a.matches.forEach((m) => (m.status = "completed"));
b.matches.forEach((m, i) => (m.status = i === 0 ? "upcoming" : "completed"));
// QF always listed; unfinished feeder groups are flagged (no C/D groups in this fixture → flagged C & D)
assert.deepEqual(run([a, b]), { 0: ["A", "B"], 1: ["C", "D"], 2: ["A", "B"], 3: ["C", "D"] }, "Grup A (belum ada skor) & B belum selesai → QF A/B ditandai");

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
assert.deepEqual(run([a, b])[0], ["A"], "Grup A masih ada skor menyusul (0-0) → QF ditandai Grup A");

a.matches[0].score1 = 2;
const done = run([a, b]);
assert.deepEqual([done[0], done[2], done[1]], [[], [], ["C", "D"]], "Grup A & B selesai → QF1 & QF3 tanpa tanda, QF C/D tetap ditandai");
console.log("attendance-engine QF gate OK");

// --- buildCallQueue: BERSIAP limited by empty tables, busy players → TUNGGU, no double-booking
import { buildCallQueue, type EvaluableMatch } from "./attendance-engine";
const P = (k: string, busyTable: number | null = null) => ({
  athleteKey: k, displayName: k, bidangName: "", isPresent: true, isBusy: busyTable !== null, busyTable,
});
const M = (uid: string, t1: ReturnType<typeof P>[], t2: ReturnType<typeof P>[]) =>
  ({ uid, team1Players: t1, team2Players: t2, readiness: t1.concat(t2).some((p) => p.isBusy) ? "queued" : "ready" }) as unknown as EvaluableMatch;

const T = (tableNumber: number, liveUpdatedAt?: string) => ({
  tableNumber,
  isOccupied: !!liveUpdatedAt,
  liveMatches: liveUpdatedAt ? [{ updatedAt: liveUpdatedAt } as EvaluableMatch] : [],
});
const q = buildCallQueue(
  [
    M("1", [P("fab")], [P("idham")]),
    M("2", [P("alwin", 1)], [P("ary")]),     // player live on M1
    M("3", [P("ilham")], [P("idham")]),      // shares idham with #01
    M("4", [P("ricky")], [P("som")]),
    M("5b", [P("x")], [P("y")]),             // 5th of 4 tables → ANTRI even though free to play
    M("7", [P("arif")], [P("hotmar")]),
  ],
  // M4 empty; M2 live since 10:00 (frees first), M3 since 10:10, M1 since 10:20
  [T(1, "2026-12-07T10:20:00Z"), T(2, "2026-12-07T10:00:00Z"), T(3, "2026-12-07T10:10:00Z"), T(4)]
);
assert.deepEqual(
  q.map((x) =>
    `${x.number}:${x.status}${x.tableNumber ? (x.isTableFree ? " M" : " setelah M") + x.tableNumber : ""}${x.waitingOn ? " " + x.waitingOn : ""}`
  ),
  ["1:bersiap M4", "2:tunggu M1", "3:tunggu #01", "4:bersiap setelah M2", "5:antri", "6:antri"]
);
assert.deepEqual(q.map((x) => x.isActive), [true, true, true, true, false, false], "top N = 4 tables are active cards");
console.log("buildCallQueue OK");

// --- formatScheduleRef: the "where is it on the paper" badge
import { formatScheduleRef } from "./attendance-engine";
assert.equal(
  formatScheduleRef({ scheduledTable: 3, predictedDay: "Hari 2 • Jumat, 4 Des 2026", predictedTime: "18.45 – 19.00 WIB", sessionNumber: 4 }),
  "Hari 2 Jum, 4 Des • Sesi 4 (18.45) • Meja 3"
);
// started match: table no longer the paper's → no Meja, still enough to find the row
assert.equal(
  formatScheduleRef({ predictedDay: "Hari 1 • Kamis, 3 Des 2026", predictedTime: "18.00 – 18.15 WIB", sessionNumber: 1 }),
  "Hari 1 Kam, 3 Des • Sesi 1 (18.00)"
);
assert.equal(formatScheduleRef({}), null);
console.log("formatScheduleRef OK");
