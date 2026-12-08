import {
  BracketMatchNode,
  GroupStageData,
  SingleEliminationBracket,
} from "@/types/tournament";
import { ACTIVE_MATCH_TABLES, getPrintedScheduleTables } from "@/lib/schedule-generator";

export type CategoryKey = "ganda-putra" | "single-putra" | "single-putri";

export const CATEGORY_META: Record<
  CategoryKey,
  { label: string; shortLabel: string; badgeClass: string }
> = {
  "ganda-putra": {
    label: "Ganda (Campuran)",
    shortLabel: "Ganda",
    badgeClass: "bg-red-50 text-red-700 border-red-200",
  },
  "single-putra": {
    label: "Single Putra",
    shortLabel: "Single Pa",
    badgeClass: "bg-blue-50 text-blue-700 border-blue-200",
  },
  "single-putri": {
    label: "Single Putri",
    shortLabel: "Single Pi",
    badgeClass: "bg-pink-50 text-pink-700 border-pink-200",
  },
};

export interface AthleteProfile {
  athleteKey: string;
  displayName: string;
  bidangName: string;
  phone?: string;
  categories: CategoryKey[];
  teamLabels: string[];
  remainingMatchesCount: number;
  completedMatchesCount: number;
  liveTable: number | null;
  liveMatchLabel: string | null;
  // Earliest upcoming generated schedule metadata
  nextMatchPlayAt: string | null;
  nextMatchDate: string | null;
  nextMatchDayLabel: string | null;
  nextMatchTimeLabel: string | null;
  nextMatchTable: number | null;
  hasTodayMatch: boolean;
}

export interface MatchPlayerStatus {
  athleteKey: string;
  displayName: string;
  bidangName: string;
  phone?: string;
  isPresent: boolean;
  isBusy: boolean;
  busyTable: number | null;
}

export type MatchReadiness = "ready" | "queued" | "almost" | "waiting";
export type ScheduleBucket = "overdue" | "today" | "advance" | "unscheduled";

export interface EvaluableMatch {
  uid: string; // Globally unique key across stage + category + group + matchId
  stage: "group" | "playoff";
  category: CategoryKey;
  categoryLabel: string;
  groupId: string; // e.g. 'group-a' or playoff round key ('quarterfinals', 'semifinals', 'bronzeMatch', 'grandFinal')
  groupIndex: number;
  groupName: string; // e.g. 'Grup A' or 'Quarterfinal 1 (8 Besar)'
  matchId: string;
  team1Name: string;
  team2Name: string;
  team1Players: MatchPlayerStatus[];
  team2Players: MatchPlayerStatus[];
  score1: number;
  score2: number;
  ballDiff?: number;
  status: "upcoming" | "live" | "completed";
  table?: number;
  predictedDate?: string;
  predictedDay?: string;
  predictedTime?: string;
  predictedPlayAt?: string;
  sessionNumber?: number;
  /** Last write time of the match; for LIVE matches ≈ when it went live (later "Simpan Live" bumps it) */
  updatedAt?: string;
  /** Table column on the printed schedule (recomputed via getPrintedScheduleTables), not the table it is played on */
  scheduledTable?: number;
  /** QF only: feeder groups not final yet (unplayed or "skor menyusul") — teams in this slot may still change */
  pendingGroups?: string[];
  // Computed availability fields
  requiredCount: number;
  presentCount: number;
  missingPlayers: MatchPlayerStatus[];
  busyPlayers: MatchPlayerStatus[];
  readiness: MatchReadiness;
  scheduleBucket: ScheduleBucket;
  dayDiffFromToday: number | null;
}

export interface LiveTableStatus {
  tableNumber: number;
  isOccupied: boolean;
  liveMatches: EvaluableMatch[];
}

export function normalizeAthleteKey(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, " ");
}

/**
 * Strip team suffixes like "(Tim 1)", "(Ganda 2)", "(Single Putra 3)", "- Tim 1"
 * to derive a clean Bidang name for grouping.
 */
export function extractBidangFromTeamName(teamName: string): string {
  const cleaned = teamName
    .replace(/\s*\((Tim|Ganda|Single|Putra|Putri|Pa|Pi)[^)]*\)/gi, "")
    .replace(/\s*-\s*(Tim|Ganda|Single)[^-]*$/gi, "")
    .replace(/\s+#\d+$/g, "")
    .trim();
  return cleaned || teamName.trim();
}

/**
 * Split a playerName string (e.g. "Alwin & Abraham") into individual display names.
 * Falls back to teamName if playerName is missing or TBD.
 */
export function splitIndividualNames(playerName?: string, teamName?: string): string[] {
  const result: string[] = [];
  if (playerName && !playerName.toUpperCase().includes("TBD")) {
    playerName.split("&").forEach((part) => {
      const clean = part.trim().replace(/\s+/g, " ");
      if (clean && clean !== "-" && !clean.toUpperCase().includes("TBD")) {
        result.push(clean);
      }
    });
  }
  if (result.length === 0 && teamName && !teamName.toUpperCase().includes("TBD")) {
    result.push(teamName.trim());
  }
  return result;
}

/**
 * Build a WhatsApp chat link for Indonesian phone numbers.
 */
export function buildWhatsAppLink(phone: string, message: string): string {
  let digits = phone.replace(/[^\d]/g, "");
  if (digits.startsWith("0")) {
    digits = "62" + digits.slice(1);
  } else if (!digits.startsWith("62") && digits.length > 0) {
    digits = "62" + digits;
  }
  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
}

/**
 * Get today's date in Asia/Jakarta (WIB) as YYYY-MM-DD.
 */
export function getTodayWIBDateISO(): string {
  try {
    const formatter = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Jakarta",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    });
    return formatter.format(new Date()); // YYYY-MM-DD
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

function isPlaceholderTeam(name?: string): boolean {
  if (!name) return true;
  const upper = name.toUpperCase();
  return (
    upper.includes("TBD") ||
    upper.startsWith("JUARA GRUP") ||
    upper.startsWith("RUNNER-UP GRUP") ||
    upper.startsWith("PERINGKAT ") ||
    upper.startsWith("PEMENANG ") ||
    upper.startsWith("KALAH ")
  );
}

function computeDateDiffDays(targetISO?: string, todayISO?: string): number | null {
  if (!targetISO || !todayISO) return null;
  const t = new Date(`${targetISO}T00:00:00Z`).getTime();
  const base = new Date(`${todayISO}T00:00:00Z`).getTime();
  if (Number.isNaN(t) || Number.isNaN(base)) return null;
  return Math.round((t - base) / (1000 * 60 * 60 * 24));
}

function classifyScheduleBucket(dayDiff: number | null): ScheduleBucket {
  if (dayDiff === null) return "unscheduled";
  if (dayDiff < 0) return "overdue";
  if (dayDiff === 0) return "today";
  return "advance";
}

/**
 * Extract all athletes, live table occupancy, and evaluated match readiness
 * across ALL categories (Group Stage + Playoffs) and ALL days.
 */
export interface MatchProgressStats {
  totalMatches: number;
  completedTotal: number;
  completedToday: number;
  liveCount: number;
  remainingCount: number;
}

export function evaluateTournamentAttendance(params: {
  allGroupsData: Record<string, GroupStageData[]>;
  allPlayoffsData: Record<string, SingleEliminationBracket>;
  checkedInKeys: Set<string>;
  phoneDirectory: Record<string, string>;
  todayISO: string;
  activeTables?: number[];
  includeTable6?: boolean;
}): {
  athletes: AthleteProfile[];
  allUpcomingMatches: EvaluableMatch[];
  liveMatches: EvaluableMatch[];
  scorePendingMatches: EvaluableMatch[];
  tablesStatus: LiveTableStatus[];
  bidangList: string[];
  hasLiveOnTable6: boolean;
  liveTableNumbers: number[];
  matchStats: MatchProgressStats;
} {
  const {
    allGroupsData,
    allPlayoffsData,
    checkedInKeys,
    phoneDirectory,
    todayISO,
    activeTables,
    includeTable6 = false,
  } = params;

  const categories: CategoryKey[] = ["ganda-putra", "single-putra", "single-putri"];
  // Paper table per group match (recomputed; `table` holds the table actually played on)
  const printedTables = getPrintedScheduleTables(allGroupsData);
  const athleteMap = new Map<string, AthleteProfile>();

  // Helper to register/merge an athlete into athleteMap
  const upsertAthlete = (displayName: string, teamName: string, category: CategoryKey) => {
    const key = normalizeAthleteKey(displayName);
    if (!key) return key;
    const bidang = extractBidangFromTeamName(teamName);
    const existing = athleteMap.get(key);
    if (existing) {
      if (!existing.categories.includes(category)) {
        existing.categories.push(category);
      }
      if (!existing.teamLabels.includes(teamName)) {
        existing.teamLabels.push(teamName);
      }
      if (!existing.phone && phoneDirectory[key]) {
        existing.phone = phoneDirectory[key];
      }
    } else {
      athleteMap.set(key, {
        athleteKey: key,
        displayName,
        bidangName: bidang,
        phone: phoneDirectory[key],
        categories: [category],
        teamLabels: [teamName],
        remainingMatchesCount: 0,
        completedMatchesCount: 0,
        liveTable: null,
        liveMatchLabel: null,
        nextMatchPlayAt: null,
        nextMatchDate: null,
        nextMatchDayLabel: null,
        nextMatchTimeLabel: null,
        nextMatchTable: null,
        hasTodayMatch: false,
      });
    }
    return key;
  };

  // Raw match collector before readiness calculation (because we first need to know who is LIVE)
  interface RawMatch {
    uid: string;
    stage: "group" | "playoff";
    category: CategoryKey;
    categoryLabel: string;
    groupId: string;
    groupIndex: number;
    groupName: string;
    matchId: string;
    team1Name: string;
    team2Name: string;
    team1Keys: { key: string; name: string; bidang: string }[];
    team2Keys: { key: string; name: string; bidang: string }[];
    score1: number;
    score2: number;
    ballDiff?: number;
    status: "upcoming" | "live" | "completed";
    table?: number;
    predictedDate?: string;
    predictedDay?: string;
    predictedTime?: string;
    predictedPlayAt?: string;
    sessionNumber?: number;
  /** Last write time of the match; for LIVE matches ≈ when it went live (later "Simpan Live" bumps it) */
  updatedAt?: string;
  /** Table column on the printed schedule (recomputed via getPrintedScheduleTables), not the table it is played on */
  scheduledTable?: number;
  /** QF only: feeder groups not final yet (unplayed or "skor menyusul") — teams in this slot may still change */
  pendingGroups?: string[];
    completedDate?: string;
    completedAt?: string;
  }

  const rawMatches: RawMatch[] = [];

  // 1. Scan Group Stage draws
  for (const cat of categories) {
    const groups = allGroupsData[cat] || [];
    groups.forEach((group, gIdx) => {
      // Map teamName -> playerName from standings
      const teamPlayerMap: Record<string, string> = {};
      (group.standings || []).forEach((st) => {
        if (!st.teamName || isPlaceholderTeam(st.teamName)) return;
        teamPlayerMap[st.teamName.trim().toLowerCase()] = st.playerName || "";
        const names = splitIndividualNames(st.playerName, st.teamName);
        names.forEach((n) => upsertAthlete(n, st.teamName, cat));
      });

      const shortGroupLabel = group.groupName.split("—")[0].trim();

      (group.matches || []).forEach((m) => {
        if (isPlaceholderTeam(m.team1) || isPlaceholderTeam(m.team2)) return;

        const p1Str = teamPlayerMap[m.team1.trim().toLowerCase()] || "";
        const p2Str = teamPlayerMap[m.team2.trim().toLowerCase()] || "";
        const t1Names = splitIndividualNames(p1Str, m.team1);
        const t2Names = splitIndividualNames(p2Str, m.team2);

        const t1Bidang = extractBidangFromTeamName(m.team1);
        const t2Bidang = extractBidangFromTeamName(m.team2);

        const team1Keys = t1Names.map((n) => ({
          key: upsertAthlete(n, m.team1, cat),
          name: n,
          bidang: t1Bidang,
        }));
        const team2Keys = t2Names.map((n) => ({
          key: upsertAthlete(n, m.team2, cat),
          name: n,
          bidang: t2Bidang,
        }));

        rawMatches.push({
          uid: `group:${cat}:${group.groupId}:${m.id}`,
          stage: "group",
          category: cat,
          categoryLabel: CATEGORY_META[cat].label,
          groupId: group.groupId,
          groupIndex: gIdx,
          groupName: shortGroupLabel,
          matchId: m.id,
          team1Name: m.team1,
          team2Name: m.team2,
          team1Keys,
          team2Keys,
          score1: m.score1 ?? 0,
          score2: m.score2 ?? 0,
          ballDiff: m.ballDiff ?? 0,
          status: m.status,
          table: m.table,
          predictedDate: m.predictedDate,
          predictedDay: m.predictedDay,
          predictedTime: m.predictedTime || m.time,
          predictedPlayAt: m.predictedPlayAt,
          sessionNumber: m.sessionNumber,
          updatedAt: m.updated_at,
          scheduledTable: printedTables.get(`${cat}:${m.id}`) ?? (m.status === "upcoming" ? m.table : undefined),
          completedDate: m.completedDate,
          completedAt: m.completedAt,
        });
      });
    });
  }

  // 2. Scan Playoffs brackets (only matches where both teams are real AND feeder groups/rounds are finished)
  const isGroupLetterCompleted = (cat: CategoryKey, letter: "A" | "B" | "C" | "D"): boolean => {
    const groups = allGroupsData[cat] || [];
    const grp = groups.find(
      (g) =>
        g.groupName.toUpperCase().includes(`GRUP ${letter}`) ||
        g.groupId.toUpperCase().includes(`GROUP-${letter}`)
    );
    if (!grp || !grp.matches) return false;
    const realMatches = grp.matches.filter(
      (m) => !isPlaceholderTeam(m.team1) && !isPlaceholderTeam(m.team2)
    );
    // A group finished with "skor menyusul" (completed 0-0) is NOT done yet: its standings are incomplete
    return (
      realMatches.length > 0 &&
      realMatches.every((m) => m.status === "completed" && ((m.score1 ?? 0) > 0 || (m.score2 ?? 0) > 0))
    );
  };

  const canPlayoffNodeEnterQueue = (
    cat: CategoryKey,
    roundKey: "quarterfinals" | "semifinals" | "bronzeMatch" | "grandFinal",
    node: BracketMatchNode,
    idx: number,
    bracket: SingleEliminationBracket
  ): boolean => {
    if (node.status === "live" || node.status === "completed") return true;

    // QF: always shown once the bracket has real names; unfinished feeder groups are flagged via qfPendingGroups
    if (roundKey === "quarterfinals") return idx >= 0 && idx <= 3;

    if (roundKey === "semifinals") {
      if (!bracket.quarterfinals || bracket.quarterfinals.length === 0) {
        return isGroupLetterCompleted(cat, "A") && isGroupLetterCompleted(cat, "B");
      }
      const feederIndices = idx === 0 ? [0, 1] : [2, 3];
      return feederIndices.every((qIdx) => bracket.quarterfinals[qIdx]?.status === "completed");
    }

    // bronzeMatch & grandFinal require both semifinals completed
    return (
      (bracket.semifinals || []).length >= 2 &&
      bracket.semifinals.every((sf) => sf.status === "completed")
    );
  };

  const qfPendingGroups = (cat: CategoryKey, idx: number): string[] =>
    (idx === 0 || idx === 2 ? (["A", "B"] as const) : (["C", "D"] as const)).filter(
      (l) => !isGroupLetterCompleted(cat, l)
    );

  const addPlayoffNode = (
    cat: CategoryKey,
    roundKey: "quarterfinals" | "semifinals" | "bronzeMatch" | "grandFinal",
    node: BracketMatchNode | undefined,
    idx: number,
    bracket: SingleEliminationBracket
  ) => {
    if (!node) return;
    if (isPlaceholderTeam(node.team1?.name) || isPlaceholderTeam(node.team2?.name)) return;
    if (!canPlayoffNodeEnterQueue(cat, roundKey, node, idx, bracket)) return;

    const t1Names = splitIndividualNames(node.team1.playerName, node.team1.name);
    const t2Names = splitIndividualNames(node.team2.playerName, node.team2.name);
    const t1Bidang = extractBidangFromTeamName(node.team1.name);
    const t2Bidang = extractBidangFromTeamName(node.team2.name);

    const team1Keys = t1Names.map((n) => ({
      key: upsertAthlete(n, node.team1.name, cat),
      name: n,
      bidang: t1Bidang,
    }));
    const team2Keys = t2Names.map((n) => ({
      key: upsertAthlete(n, node.team2.name, cat),
      name: n,
      bidang: t2Bidang,
    }));

    rawMatches.push({
      uid: `playoff:${cat}:${roundKey}:${node.id}`,
      stage: "playoff",
      category: cat,
      categoryLabel: CATEGORY_META[cat].label,
      groupId: roundKey,
      groupIndex: idx,
      groupName: node.roundName || node.matchTitle || "Playoffs",
      matchId: node.id,
      team1Name: node.team1.name,
      team2Name: node.team2.name,
      team1Keys,
      team2Keys,
      score1: node.team1.score ?? 0,
      score2: node.team2.score ?? 0,
      status: node.status,
      table: node.tableNumber,
      predictedDate: node.predictedDate,
      predictedDay: node.predictedDay,
      predictedTime: node.predictedTime || node.time,
      predictedPlayAt: node.predictedPlayAt,
      updatedAt: node.updated_at,
      scheduledTable: node.status === "upcoming" ? node.tableNumber : undefined,
      pendingGroups:
        roundKey === "quarterfinals" && node.status === "upcoming" ? qfPendingGroups(cat, idx) : undefined,
      completedDate: node.completedDate,
      completedAt: node.completedAt,
    });
  };

  for (const cat of categories) {
    const bracket = allPlayoffsData[cat];
    if (!bracket) continue;
    (bracket.quarterfinals || []).forEach((n, i) => addPlayoffNode(cat, "quarterfinals", n, i, bracket));
    (bracket.semifinals || []).forEach((n, i) => addPlayoffNode(cat, "semifinals", n, i, bracket));
    addPlayoffNode(cat, "bronzeMatch", bracket.bronzeMatch, 0, bracket);
    addPlayoffNode(cat, "grandFinal", bracket.grandFinal, 0, bracket);
  }

  // 3. First pass over rawMatches: count remaining/completed & detect currently LIVE players
  const liveAthleteTableMap = new Map<string, { table: number; label: string }>();

  for (const m of rawMatches) {
    const allKeys = [...m.team1Keys, ...m.team2Keys];
    for (const p of allKeys) {
      const profile = athleteMap.get(p.key);
      if (!profile) continue;
      if (m.status === "completed") {
        profile.completedMatchesCount += 1;
      } else {
        profile.remainingMatchesCount += 1;
      }
      if (m.status === "live") {
        const tbl = m.table || 0;
        const lbl = `${CATEGORY_META[m.category].shortLabel} • ${m.groupName}`;
        profile.liveTable = tbl;
        profile.liveMatchLabel = lbl;
        liveAthleteTableMap.set(p.key, { table: tbl, label: lbl });
      }
      if (m.status === "upcoming") {
        if (m.predictedDate && m.predictedDate === todayISO) {
          profile.hasTodayMatch = true;
        }
        const candidatePlayAt =
          m.predictedPlayAt || (m.predictedDate ? `${m.predictedDate}T23:59:59+07:00` : null);
        if (candidatePlayAt) {
          if (
            !profile.nextMatchPlayAt ||
            candidatePlayAt.localeCompare(profile.nextMatchPlayAt) < 0 ||
            (candidatePlayAt === profile.nextMatchPlayAt &&
              (m.table ?? 99) < (profile.nextMatchTable ?? 99))
          ) {
            profile.nextMatchPlayAt = candidatePlayAt;
            profile.nextMatchDate = m.predictedDate || null;
            profile.nextMatchDayLabel = m.predictedDay || m.predictedDate || null;
            profile.nextMatchTimeLabel = m.predictedTime || null;
            profile.nextMatchTable = m.table ?? null;
          }
        }
      }
    }
  }

  // 4. Second pass: build EvaluableMatch objects for live and upcoming matches
  const allUpcomingMatches: EvaluableMatch[] = [];
  const liveMatches: EvaluableMatch[] = [];
  // Group matches finished without a score ("skor menyusul") — admin fills them in later
  const scorePendingMatches: EvaluableMatch[] = [];

  const toPlayerStatus = (p: { key: string; name: string; bidang: string }): MatchPlayerStatus => {
    const liveInfo = liveAthleteTableMap.get(p.key);
    return {
      athleteKey: p.key,
      displayName: p.name,
      bidangName: p.bidang,
      phone: phoneDirectory[p.key],
      isPresent: checkedInKeys.has(p.key),
      isBusy: Boolean(liveInfo),
      busyTable: liveInfo ? liveInfo.table : null,
    };
  };

  for (const m of rawMatches) {
    const isScorePending = m.status === "completed" && m.stage === "group" && m.score1 === 0 && m.score2 === 0;
    if (m.status === "completed" && !isScorePending) continue;

    const team1Players = m.team1Keys.map(toPlayerStatus);
    const team2Players = m.team2Keys.map(toPlayerStatus);
    const allPlayers = [...team1Players, ...team2Players];

    const requiredCount = allPlayers.length;
    const presentCount = allPlayers.filter((p) => p.isPresent).length;
    const missingPlayers = allPlayers.filter((p) => !p.isPresent);
    const busyPlayers = allPlayers.filter((p) => p.isBusy);

    const team1AllPresent = team1Players.length > 0 && team1Players.every((p) => p.isPresent);
    const team2AllPresent = team2Players.length > 0 && team2Players.every((p) => p.isPresent);

    let readiness: MatchReadiness = "waiting";
    if (requiredCount > 0 && missingPlayers.length === 0) {
      readiness = busyPlayers.length === 0 ? "ready" : "queued";
    } else if (team1AllPresent || team2AllPresent) {
      // At least one full team/player is already present and waiting for their opponent
      readiness = "almost";
    }

    const dayDiffFromToday = computeDateDiffDays(m.predictedDate, todayISO);
    const scheduleBucket = classifyScheduleBucket(dayDiffFromToday);

    const evaluable: EvaluableMatch = {
      uid: m.uid,
      stage: m.stage,
      category: m.category,
      categoryLabel: m.categoryLabel,
      groupId: m.groupId,
      groupIndex: m.groupIndex,
      groupName: m.groupName,
      matchId: m.matchId,
      team1Name: m.team1Name,
      team2Name: m.team2Name,
      team1Players,
      team2Players,
      score1: m.score1,
      score2: m.score2,
      ballDiff: m.ballDiff,
      status: m.status,
      table: m.table,
      predictedDate: m.predictedDate,
      predictedDay: m.predictedDay,
      predictedTime: m.predictedTime,
      predictedPlayAt: m.predictedPlayAt,
      sessionNumber: m.sessionNumber,
      updatedAt: m.updatedAt,
      scheduledTable: m.scheduledTable,
      pendingGroups: m.pendingGroups?.length ? m.pendingGroups : undefined,
      requiredCount,
      presentCount,
      missingPlayers,
      busyPlayers,
      readiness,
      scheduleBucket,
      dayDiffFromToday,
    };

    if (isScorePending) {
      scorePendingMatches.push(evaluable);
    } else if (m.status === "live") {
      liveMatches.push(evaluable);
    } else {
      allUpcomingMatches.push(evaluable);
    }
  }

  // Sort upcoming matches:
  // 1. Readiness priority: ready -> queued -> almost -> waiting
  // 2. Schedule bucket priority: overdue -> today -> advance -> unscheduled
  // 3. Chronological predictedPlayAt / predictedDate / sessionNumber
  const readinessOrder: Record<MatchReadiness, number> = {
    ready: 0,
    queued: 1,
    almost: 2,
    waiting: 3,
  };
  const bucketOrder: Record<ScheduleBucket, number> = {
    overdue: 0,
    today: 1,
    advance: 2,
    unscheduled: 3,
  };

  allUpcomingMatches.sort((a, b) => {
    const rDiff = readinessOrder[a.readiness] - readinessOrder[b.readiness];
    if (rDiff !== 0) return rDiff;
    const bDiff = bucketOrder[a.scheduleBucket] - bucketOrder[b.scheduleBucket];
    if (bDiff !== 0) return bDiff;
    const timeA = a.predictedPlayAt || a.predictedDate || "9999";
    const timeB = b.predictedPlayAt || b.predictedDate || "9999";
    if (timeA !== timeB) return timeA.localeCompare(timeB);
    return a.groupName.localeCompare(b.groupName);
  });

  // 5. Build table status for active tables (always include any table with a LIVE match)
  const liveTableNumbers = Array.from(
    new Set(
      liveMatches
        .map((m) => m.table)
        .filter((n): n is number => typeof n === "number" && n >= 1 && n <= 6)
    )
  ).sort((a, b) => a - b);

  const hasLiveOnTable6 = liveTableNumbers.includes(6);
  const baseTables: number[] = Array.isArray(activeTables)
    ? [...activeTables]
    : includeTable6
    ? [...ACTIVE_MATCH_TABLES, 6]
    : [...ACTIVE_MATCH_TABLES];

  const tableNumbers = Array.from(new Set([...baseTables, ...liveTableNumbers])).sort(
    (a, b) => a - b
  );

  const tablesStatus: LiveTableStatus[] = tableNumbers.map((tableNum) => {
    const matchesOnTable = liveMatches.filter((m) => m.table === tableNum);
    return {
      tableNumber: tableNum,
      isOccupied: matchesOnTable.length > 0,
      liveMatches: matchesOnTable,
    };
  });

  // 6. Sort athletes by earliest generated schedule (predictedPlayAt -> table -> name)
  const athletes = Array.from(athleteMap.values()).sort((a, b) => {
    const timeA = a.nextMatchPlayAt || "9999-12-31T23:59:59Z";
    const timeB = b.nextMatchPlayAt || "9999-12-31T23:59:59Z";
    if (timeA !== timeB) return timeA.localeCompare(timeB);
    const tblA = a.nextMatchTable ?? 99;
    const tblB = b.nextMatchTable ?? 99;
    if (tblA !== tblB) return tblA - tblB;
    return a.displayName.localeCompare(b.displayName, "id");
  });

  const bidangList = Array.from(new Set(athletes.map((a) => a.bidangName))).sort((a, b) =>
    a.localeCompare(b, "id")
  );

  // 7. Compute match completion stats (today + overall tournament)
  const completedMatches = rawMatches.filter((m) => m.status === "completed");
  const completedToday = completedMatches.filter((m) => {
    if (m.completedDate) return m.completedDate === todayISO;
    // Fallback for matches completed before completedDate tracking was added
    return m.predictedDate === todayISO;
  }).length;

  const matchStats: MatchProgressStats = {
    totalMatches: rawMatches.length,
    completedTotal: completedMatches.length,
    completedToday,
    liveCount: liveMatches.length,
    remainingCount: allUpcomingMatches.length,
  };

  return {
    athletes,
    allUpcomingMatches,
    liveMatches,
    scorePendingMatches,
    tablesStatus,
    bidangList,
    hasLiveOnTable6,
    liveTableNumbers,
    matchStats,
  };
}

/**
 * Where to find this match on the panitia's printed schedule (/group-stage matrix: Hari → Sesi row
 * → Meja column), e.g. "Hari 2 Jum, 4 Des • Sesi 4 (18.45) • Meja 3". null when unscheduled.
 */
export function formatScheduleRef(
  m: Pick<EvaluableMatch, "scheduledTable" | "predictedDay" | "predictedTime" | "sessionNumber">
): string | null {
  const parts: string[] = [];
  if (m.predictedDay) {
    // "Hari 2 • Jumat, 4 Des 2026" -> "Hari 2 Jum, 4 Des"
    const [hari, date] = m.predictedDay.split("•").map((x) => x.trim());
    const shortDate = date?.replace(/\s*\d{4}$/, "").replace(/^(\w{3})\w*,/, "$1,");
    parts.push(shortDate ? `${hari} ${shortDate}` : hari);
  }
  const start = m.predictedTime?.split(/\s|–/)[0];
  if (m.sessionNumber) parts.push(start ? `Sesi ${m.sessionNumber} (${start})` : `Sesi ${m.sessionNumber}`);
  else if (start) parts.push(start);
  if (m.scheduledTable) parts.push(`Meja ${m.scheduledTable}`);
  return parts.length ? parts.join(" • ") : null;
}

export type CallQueueStatus = "bersiap" | "antri" | "tunggu";

export interface CallQueueItem {
  match: EvaluableMatch;
  /** 1-based position in the Waiting List */
  number: number;
  status: CallQueueStatus;
  /** Top N of the Waiting List (N = active tables, 5 or 6): shown as an active card whatever its status */
  isActive: boolean;
  /** "bersiap": the empty table to go to now (isTableFree) or the busy table it takes next */
  tableNumber?: number;
  isTableFree?: boolean;
  /** "tunggu": what it waits on, e.g. "M3" (player live on table 3) or "#01" (shares a player with #01) */
  waitingOn?: string;
}

/**
 * Turn the ordered Waiting List into one call queue for the projector board.
 * The first N entries (N = active tables, 5 or 6 when Meja 6 is open) are the active cards, in WL
 * order — never reordered or skipped. Each active card gets a label:
 *   player still LIVE elsewhere → "tunggu Mx"; shares a player with an earlier active card → "tunggu #NN";
 *   otherwise a table: empty first ("BERSIAP · M4" = go now), then occupied tables in the order they
 *   are expected to free up ("BERSIAP setelah M2").
 * Everything after the first N → "antri".
 */
export function buildCallQueue(waitingList: EvaluableMatch[], tables: LiveTableStatus[]): CallQueueItem[] {
  const liveSince = (t: LiveTableStatus) => t.liveMatches.map((m) => m.updatedAt || "").sort()[0] || "";
  // ponytail: "frees up first" = live the longest, estimated from updated_at (a mid-game
  // "Simpan Live" resets it); store an explicit startedAt on go-live if this order needs to be exact
  const slots = [
    ...tables.filter((t) => !t.isOccupied).sort((a, b) => a.tableNumber - b.tableNumber),
    ...tables
      .filter((t) => t.isOccupied)
      .sort((a, b) => liveSince(a).localeCompare(liveSince(b)) || a.tableNumber - b.tableNumber),
  ];
  const claimed = new Map<string, number>(); // athleteKey -> number of the BERSIAP match claiming them
  let nextSlot = 0;

  return waitingList.map((match, i): CallQueueItem => {
    const number = i + 1;
    if (i >= tables.length) return { match, number, status: "antri", isActive: false };
    const isActive = true;
    const players = [...match.team1Players, ...match.team2Players];

    const busyTables = Array.from(
      new Set(players.filter((p) => p.isBusy && p.busyTable).map((p) => `M${p.busyTable}`))
    );
    if (match.readiness === "queued" || busyTables.length > 0) {
      return { match, number, status: "tunggu", isActive, waitingOn: busyTables.join("/") || "meja" };
    }

    const clash = players.map((p) => claimed.get(p.athleteKey)).find((n) => n !== undefined);
    if (clash !== undefined) {
      // claim these players too so a later card sharing them points at the earliest one
      for (const p of players) if (!claimed.has(p.athleteKey)) claimed.set(p.athleteKey, number);
      return { match, number, status: "tunggu", isActive, waitingOn: `#${String(clash).padStart(2, "0")}` };
    }

    // Active cards ≤ tables and blocked cards take no slot, so a slot always exists here
    const slot = slots[nextSlot++];
    players.forEach((p) => claimed.set(p.athleteKey, number));
    return { match, number, status: "bersiap", isActive, tableNumber: slot.tableNumber, isTableFree: !slot.isOccupied };
  });
}
