import { BracketMatchNode, SingleEliminationBracket } from "@/types/tournament";
import { getTodayWIBDateISO } from "@/lib/attendance-engine";

export type PlayoffRoundKey = "quarterfinals" | "semifinals" | "bronzeMatch" | "grandFinal";

/** Only the fields an admin actually touched on one playoff match. */
export interface PlayoffNodeFields {
  team1Score?: number;
  team2Score?: number;
  team1Name?: string;
  team2Name?: string;
  status?: BracketMatchNode["status"];
  tableNumber?: number;
  /** Team name of the winner; "" clears the winner. */
  winnerName?: string;
}

export interface PlayoffNodePatch {
  roundKey: PlayoffRoundKey;
  matchIndex: number;
  fields: PlayoffNodeFields;
  /** Node's `updated_at` when the admin started editing it; server rejects the patch if it changed since */
  baseUpdatedAt?: string;
}

export function getPlayoffNode(
  bracket: SingleEliminationBracket,
  roundKey: PlayoffRoundKey,
  matchIndex: number
): BracketMatchNode | undefined {
  if (roundKey === "quarterfinals") return bracket.quarterfinals?.[matchIndex];
  if (roundKey === "semifinals") return bracket.semifinals?.[matchIndex];
  if (roundKey === "bronzeMatch") return bracket.bronzeMatch;
  return bracket.grandFinal;
}

/**
 * Push the winner (and SF loser) of a decided match into the next round's slot.
 * QF0/QF1 -> SF0, QF2/QF3 -> SF1, SF0 -> GF.team1 / Bronze.team1, SF1 -> GF.team2 / Bronze.team2.
 * Target matches that are already completed are left untouched.
 */
export function advancePlayoffWinner(
  bracket: SingleEliminationBracket,
  roundKey: PlayoffRoundKey,
  matchIndex: number
) {
  const match = getPlayoffNode(bracket, roundKey, matchIndex);
  if (!match || (!match.team1.isWinner && !match.team2.isWinner)) return;
  const winner = match.team1.isWinner ? match.team1 : match.team2;
  const loser = match.team1.isWinner ? match.team2 : match.team1;

  const place = (target: BracketMatchNode | undefined, slot: "team1" | "team2", team: typeof winner) => {
    if (!target || target.status === "completed") return;
    target[slot] = { ...team, score: target[slot]?.score ?? 0, isWinner: false };
  };

  if (roundKey === "quarterfinals") {
    place(bracket.semifinals?.[matchIndex < 2 ? 0 : 1], matchIndex % 2 === 0 ? "team1" : "team2", winner);
  } else if (roundKey === "semifinals" && (matchIndex === 0 || matchIndex === 1)) {
    const slot = matchIndex === 0 ? "team1" : "team2";
    place(bracket.grandFinal, slot, winner);
    place(bracket.bronzeMatch, slot, loser);
  }
}

/**
 * Apply one field-level patch onto a bracket (mutates it). Used both by the server
 * (on top of the latest DB snapshot) and by the client (optimistic local view).
 */
export function applyPlayoffNodePatch(bracket: SingleEliminationBracket, patch: PlayoffNodePatch) {
  const node = getPlayoffNode(bracket, patch.roundKey, patch.matchIndex);
  if (!node) return;
  const f = patch.fields;
  const nowIso = new Date().toISOString();

  if (f.team1Name !== undefined) node.team1.name = f.team1Name;
  if (f.team2Name !== undefined) node.team2.name = f.team2Name;
  if (f.team1Score !== undefined) node.team1.score = Math.max(0, f.team1Score);
  if (f.team2Score !== undefined) node.team2.score = Math.max(0, f.team2Score);
  if (f.tableNumber) node.tableNumber = f.tableNumber;
  if (f.winnerName !== undefined) {
    node.team1.isWinner = !!f.winnerName && f.winnerName === node.team1.name;
    node.team2.isWinner = !!f.winnerName && f.winnerName === node.team2.name;
    if (f.winnerName) node.status = "completed";
  }
  // An explicit status wins over the winner's implied "completed"; callers drop a stale
  // status when a winner is picked later (see LiveReportDashboard handleUpdatePlayoffMatch).
  if (f.status !== undefined) node.status = f.status;

  if (node.status === "completed") {
    node.completedDate = node.completedDate || getTodayWIBDateISO();
    node.completedAt = node.completedAt || nowIso;
  } else {
    node.completedDate = undefined;
    node.completedAt = undefined;
  }
  node.updated_at = nowIso;

  if (f.winnerName) advancePlayoffWinner(bracket, patch.roundKey, patch.matchIndex);
}
