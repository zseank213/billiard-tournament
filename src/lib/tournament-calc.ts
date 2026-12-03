import { GroupStageData, SingleEliminationBracket } from "@/types/tournament";

export type GroupLetter = "A" | "B" | "C" | "D";

/**
 * Categories that use 2 Groups (A & B) -> Top 2 directly to Semifinal (4 Besar)
 */
export function isTwoGroupCategory(categoryKey: string): boolean {
  const clean = (categoryKey || "").toLowerCase().trim();
  return clean === "single-putri" || clean === "single putri";
}

export interface DefendingChampionBadge {
  rank: 1 | 2 | 3;
  full: string;
  short: string;
  medal: string;
  pillClass: string;
  cardClass: string;
  iconBoxClass: string;
  trophyClass: string;
}

const RANK_STYLES: Record<
  1 | 2 | 3,
  Pick<DefendingChampionBadge, "medal" | "pillClass" | "cardClass" | "iconBoxClass" | "trophyClass">
> = {
  1: {
    medal: "🥇",
    pillClass: "bg-amber-100 text-amber-900 border-amber-300",
    cardClass: "bg-gradient-to-r from-amber-50/90 to-yellow-50/70 border-amber-300 shadow-xs",
    iconBoxClass: "bg-amber-500 text-white border-amber-600 shadow-2xs",
    trophyClass: "text-amber-600 fill-amber-500",
  },
  2: {
    medal: "🥈",
    pillClass: "bg-slate-100 text-slate-800 border-slate-300",
    cardClass: "bg-gradient-to-r from-slate-50 to-slate-100/70 border-slate-300 shadow-xs",
    iconBoxClass: "bg-slate-500 text-white border-slate-600 shadow-2xs",
    trophyClass: "text-slate-600 fill-slate-400",
  },
  3: {
    medal: "🥉",
    pillClass: "bg-orange-100 text-orange-900 border-orange-300",
    cardClass: "bg-gradient-to-r from-orange-50/90 to-amber-50/60 border-orange-300 shadow-xs",
    iconBoxClass: "bg-orange-600 text-white border-orange-700 shadow-2xs",
    trophyClass: "text-orange-600 fill-orange-400",
  },
};

/**
 * Return defending champion / 2025 podium badge for previous edition winners
 */
export function getDefendingChampionBadge(
  playerName?: string,
  explicitTitle?: string,
  category?: string
): DefendingChampionBadge | null {
  const clean = (playerName || "").toLowerCase().trim();
  const cat = (category || "").toLowerCase().trim();
  const isDoublesName = clean.includes("&");

  // 1. Ganda 2025 Podium Winners (require both partner names to avoid matching singles entries)
  if (isDoublesName || cat.includes("ganda")) {
    if (clean.includes("trian") && clean.includes("anton")) {
      return {
        rank: 1,
        full: "Juara 1 TI Billiard Cup 2025 Ganda",
        short: "Juara 1 (2025)",
        ...RANK_STYLES[1],
      };
    }
    if (clean.includes("moga") && clean.includes("erwin")) {
      return {
        rank: 2,
        full: "Juara 2 TI Billiard Cup 2025 Ganda",
        short: "Juara 2 (2025)",
        ...RANK_STYLES[2],
      };
    }
    if ((clean.includes("michael sean") || clean.includes("sean")) && clean.includes("arifien")) {
      return {
        rank: 3,
        full: "Juara 3 TI Billiard Cup 2025 Ganda",
        short: "Juara 3 (2025)",
        ...RANK_STYLES[3],
      };
    }
  }

  // 2. Single Putra 2025 Podium Winners (only when playing Singles, not a Ganda pair)
  if (!isDoublesName && !cat.includes("ganda")) {
    if (clean.includes("hotmar")) {
      return {
        rank: 1,
        full: "Juara 1 TI Billiard Cup 2025 Single Putra",
        short: "Juara 1 (2025)",
        ...RANK_STYLES[1],
      };
    }
    if (clean.includes("firman annur")) {
      return {
        rank: 2,
        full: "Juara 2 TI Billiard Cup 2025 Single Putra",
        short: "Juara 2 (2025)",
        ...RANK_STYLES[2],
      };
    }
  }

  // Fallback for any other explicit title stored in DB
  if (explicitTitle) {
    const rank: 1 | 2 | 3 = explicitTitle.includes("Juara 2")
      ? 2
      : explicitTitle.includes("Juara 3")
      ? 3
      : 1;
    return {
      rank,
      full: explicitTitle,
      short: `Juara ${rank} (2025)`,
      ...RANK_STYLES[rank],
    };
  }

  return null;
}

/**
 * Get active group letters for a category:
 * - single-putri: ["A", "B"] (2 Grup -> Semifinal 4 Besar)
 * - ganda-putra & single-putra: ["A", "B", "C", "D"] (4 Grup -> Quarterfinal 8 Besar)
 */
export function getCategoryGroupLetters(categoryKey: string): GroupLetter[] {
  return isTwoGroupCategory(categoryKey) ? ["A", "B"] : ["A", "B", "C", "D"];
}

/**
 * Generate evenly-spaced Round-Robin match pairs using the circle method (Berger table)
 * Works cleanly for any group size (e.g., 2, 3, 4, 5, 6+ participants).
 */
export function generateRoundRobinPairs(teamCount: number): [number, number][] {
  if (teamCount < 2) return [];
  if (teamCount === 5) {
    return [
      [0, 1],
      [2, 3],
      [0, 2],
      [1, 4],
      [0, 3],
      [2, 4],
      [0, 4],
      [1, 3],
      [1, 2],
      [3, 4],
    ];
  }

  const players: (number | null)[] = Array.from({ length: teamCount }, (_, i) => i);
  if (players.length % 2 !== 0) {
    players.push(null); // bye slot for odd team count
  }

  const n = players.length;
  const totalRounds = n - 1;
  const half = n / 2;
  const pairs: [number, number][] = [];

  for (let round = 0; round < totalRounds; round++) {
    for (let i = 0; i < half; i++) {
      const p1 = players[i];
      const p2 = players[n - 1 - i];
      if (p1 !== null && p2 !== null) {
        pairs.push(p1 < p2 ? [p1, p2] : [p2, p1]);
      }
    }
    // Rotate all players except index 0
    const last = players.pop()!;
    players.splice(1, 0, last);
  }

  return pairs;
}

/**
 * Recalculate standings for a group based on its head-to-head matches
 */
export function recalculateGroupStandings(group: GroupStageData): GroupStageData {
  const standingsMap: Record<
    string,
    {
      matchesPlayed: number;
      seriesWon: number;
      seriesLost: number;
      racksWon: number;
      racksLost: number;
      ballDiff: number;
      points: number;
    }
  > = {};

  // Initialize all non-TBD teams
  for (const st of group.standings) {
    if (st.teamName && !st.teamName.includes("TBD")) {
      standingsMap[st.teamName] = {
        matchesPlayed: 0,
        seriesWon: 0,
        seriesLost: 0,
        racksWon: 0,
        racksLost: 0,
        ballDiff: 0,
        points: 0,
      };
    }
  }

  // Calculate from completed matches or matches with scores entered
  for (const m of group.matches) {
    const s1 = Number(m.score1) || 0;
    const s2 = Number(m.score2) || 0;
    const bDiff = Number(m.ballDiff) || 0;
    const t1 = m.team1;
    const t2 = m.team2;

    // Only count if a real score has been entered (prevent 0-0 accidental completed status from coloring standings)
    if (s1 > 0 || s2 > 0) {
      if (standingsMap[t1] && standingsMap[t2]) {
        standingsMap[t1].matchesPlayed += 1;
        standingsMap[t2].matchesPlayed += 1;
        standingsMap[t1].racksWon += s1;
        standingsMap[t1].racksLost += s2;
        standingsMap[t2].racksWon += s2;
        standingsMap[t2].racksLost += s1;

        if (s1 > s2) {
          standingsMap[t1].seriesWon += 1;
          standingsMap[t1].points += 1;
          standingsMap[t1].ballDiff += bDiff;
          standingsMap[t2].seriesLost += 1;
          standingsMap[t2].ballDiff -= bDiff;
        } else if (s2 > s1) {
          standingsMap[t2].seriesWon += 1;
          standingsMap[t2].points += 1;
          standingsMap[t2].ballDiff += bDiff;
          standingsMap[t1].seriesLost += 1;
          standingsMap[t1].ballDiff -= bDiff;
        }
      }
    }
  }

  // Map stats back to standings array
  const updatedStandings = group.standings.map((st) => {
    const stats = standingsMap[st.teamName];
    if (!stats) return st;
    // Gunakan selisih bola sisa jika ada match yang diisi ballDiff; jika belum, gunakan selisih game
    const rackDiff = stats.ballDiff !== 0 ? stats.ballDiff : (stats.racksWon - stats.racksLost);
    return {
      ...st,
      matchesPlayed: stats.matchesPlayed,
      seriesWon: stats.seriesWon,
      seriesLost: stats.seriesLost,
      racksWon: stats.racksWon,
      racksLost: stats.racksLost,
      rackDiff,
      points: stats.points,
    };
  });

  // Sort standings: Points DESC, RackDiff DESC, RacksWon DESC
  updatedStandings.sort((a, b) => {
    if (a.teamName.includes("TBD")) return 1;
    if (b.teamName.includes("TBD")) return -1;
    if (b.points !== a.points) return b.points - a.points;
    if (b.rackDiff !== a.rackDiff) return b.rackDiff - a.rackDiff;
    return b.racksWon - a.racksWon;
  });

  // Re-assign pos 1..5 and status
  const finalizedStandings = updatedStandings.map((st, idx) => {
    const pos = idx + 1;
    let status: "qualified" | "eliminated" | null = null;
    if (!st.teamName.includes("TBD") && st.matchesPlayed > 0) {
      status = pos <= 2 ? "qualified" : "eliminated";
    }
    return {
      ...st,
      pos,
      status,
    };
  });

  return {
    ...group,
    standings: finalizedStandings,
  };
}

/**
 * Sync qualified teams from Group Stage standings into the Playoff bracket
 * QF 1: 1A vs 2B
 * QF 2: 1C vs 2D
 * QF 3: 1B vs 2A
 * QF 4: 1D vs 2C
 */
export function syncPlayoffBracketWithGroups(
  currentBracket: SingleEliminationBracket,
  groups: GroupStageData[]
): SingleEliminationBracket {
  if (!groups || groups.length === 0) return currentBracket;

  const bracket: SingleEliminationBracket = JSON.parse(JSON.stringify(currentBracket));

  const getRankTeam = (groupLetter: string, rank: number) => {
    const grp = groups.find(
      (g) =>
        g.groupName.toUpperCase().includes(`GRUP ${groupLetter}`) ||
        g.groupId.toUpperCase().includes(`GROUP-${groupLetter.toLowerCase()}`)
    );
    if (!grp || !grp.standings || grp.standings.length < rank) return null;
    const nonTbd = grp.standings.filter((s) => s.teamName && !s.teamName.includes("TBD"));
    if (nonTbd.length === 0) return null;

    const sorted = [...nonTbd].sort((a, b) => {
      if ((b.points || 0) !== (a.points || 0)) return (b.points || 0) - (a.points || 0);
      if ((b.rackDiff || 0) !== (a.rackDiff || 0)) return (b.rackDiff || 0) - (a.rackDiff || 0);
      return (b.racksWon || 0) - (a.racksWon || 0);
    });

    const candidate = sorted[rank - 1];
    // Pastikan tim ini sudah bertanding (matchesPlayed > 0)
    if (!candidate || !candidate.matchesPlayed || candidate.matchesPlayed === 0) return null;
    return candidate;
  };

  const t1A = getRankTeam("A", 1);
  const t2A = getRankTeam("A", 2);
  const t1B = getRankTeam("B", 1);
  const t2B = getRankTeam("B", 2);
  const t1C = getRankTeam("C", 1);
  const t2C = getRankTeam("C", 2);
  const t1D = getRankTeam("D", 1);
  const t2D = getRankTeam("D", 2);

  const isTwoGroupMode =
    groups.length === 2 || !bracket.quarterfinals || bracket.quarterfinals.length === 0;

  if (isTwoGroupMode) {
    // 2-Group format (e.g. Single Putri): Top 2 from Grup A & B go directly to Semifinals!
    // SF 1: Juara Grup A (1A) vs Runner-up Grup B (2B)
    // SF 2: Juara Grup B (1B) vs Runner-up Grup A (2A)
    bracket.quarterfinals = [];

    if (bracket.semifinals && bracket.semifinals[0]) {
      if (t1A) {
        bracket.semifinals[0].team1 = {
          ...bracket.semifinals[0].team1,
          name: t1A.teamName,
          shortName: t1A.shortName || "1A",
          playerName: t1A.playerName,
          seed: 1,
        };
      } else if (bracket.semifinals[0].team1.name.includes("Pemenang QF")) {
        bracket.semifinals[0].team1 = {
          ...bracket.semifinals[0].team1,
          name: "Juara Grup A",
          shortName: "1A",
          seed: 1,
        };
      }
      if (t2B) {
        bracket.semifinals[0].team2 = {
          ...bracket.semifinals[0].team2,
          name: t2B.teamName,
          shortName: t2B.shortName || "2B",
          playerName: t2B.playerName,
        };
      } else if (bracket.semifinals[0].team2.name.includes("Pemenang QF")) {
        bracket.semifinals[0].team2 = {
          ...bracket.semifinals[0].team2,
          name: "Runner-up Grup B",
          shortName: "2B",
        };
      }
    }

    if (bracket.semifinals && bracket.semifinals[1]) {
      if (t1B) {
        bracket.semifinals[1].team1 = {
          ...bracket.semifinals[1].team1,
          name: t1B.teamName,
          shortName: t1B.shortName || "1B",
          playerName: t1B.playerName,
          seed: 1,
        };
      } else if (bracket.semifinals[1].team1.name.includes("Pemenang QF")) {
        bracket.semifinals[1].team1 = {
          ...bracket.semifinals[1].team1,
          name: "Juara Grup B",
          shortName: "1B",
          seed: 1,
        };
      }
      if (t2A) {
        bracket.semifinals[1].team2 = {
          ...bracket.semifinals[1].team2,
          name: t2A.teamName,
          shortName: t2A.shortName || "2A",
          playerName: t2A.playerName,
        };
      } else if (bracket.semifinals[1].team2.name.includes("Pemenang QF")) {
        bracket.semifinals[1].team2 = {
          ...bracket.semifinals[1].team2,
          name: "Runner-up Grup A",
          shortName: "2A",
        };
      }
    }
  } else {
    // 4-Group format: QF 1 (1A vs 2B), QF 2 (1C vs 2D), QF 3 (1B vs 2A), QF 4 (1D vs 2C)
    if (bracket.quarterfinals && bracket.quarterfinals[0]) {
      if (t1A) {
        bracket.quarterfinals[0].team1 = {
          ...bracket.quarterfinals[0].team1,
          name: t1A.teamName,
          shortName: t1A.shortName || "1A",
          playerName: t1A.playerName,
          seed: 1,
        };
      }
      if (t2B) {
        bracket.quarterfinals[0].team2 = {
          ...bracket.quarterfinals[0].team2,
          name: t2B.teamName,
          shortName: t2B.shortName || "2B",
          playerName: t2B.playerName,
        };
      }
    }

    if (bracket.quarterfinals && bracket.quarterfinals[1]) {
      if (t1C) {
        bracket.quarterfinals[1].team1 = {
          ...bracket.quarterfinals[1].team1,
          name: t1C.teamName,
          shortName: t1C.shortName || "1C",
          playerName: t1C.playerName,
          seed: 1,
        };
      }
      if (t2D) {
        bracket.quarterfinals[1].team2 = {
          ...bracket.quarterfinals[1].team2,
          name: t2D.teamName,
          shortName: t2D.shortName || "2D",
          playerName: t2D.playerName,
        };
      }
    }

    if (bracket.quarterfinals && bracket.quarterfinals[2]) {
      if (t1B) {
        bracket.quarterfinals[2].team1 = {
          ...bracket.quarterfinals[2].team1,
          name: t1B.teamName,
          shortName: t1B.shortName || "1B",
          playerName: t1B.playerName,
          seed: 1,
        };
      }
      if (t2A) {
        bracket.quarterfinals[2].team2 = {
          ...bracket.quarterfinals[2].team2,
          name: t2A.teamName,
          shortName: t2A.shortName || "2A",
          playerName: t2A.playerName,
        };
      }
    }

    if (bracket.quarterfinals && bracket.quarterfinals[3]) {
      if (t1D) {
        bracket.quarterfinals[3].team1 = {
          ...bracket.quarterfinals[3].team1,
          name: t1D.teamName,
          shortName: t1D.shortName || "1D",
          playerName: t1D.playerName,
          seed: 1,
        };
      }
      if (t2C) {
        bracket.quarterfinals[3].team2 = {
          ...bracket.quarterfinals[3].team2,
          name: t2C.teamName,
          shortName: t2C.shortName || "2C",
          playerName: t2C.playerName,
        };
      }
    }
  }

  // Build a lookup map of player names from all groups to enrich all rounds
  const playerNameMap: Record<string, string> = {};
  for (const g of groups) {
    if (g.standings) {
      for (const s of g.standings) {
        if (s.teamName && s.playerName) {
          playerNameMap[s.teamName.trim()] = s.playerName.trim();
        }
      }
    }
  }

  const enrichNode = (node?: any) => {
    if (!node) return;
    if (node.team1 && node.team1.name && playerNameMap[node.team1.name.trim()]) {
      node.team1.playerName = playerNameMap[node.team1.name.trim()];
    }
    if (node.team2 && node.team2.name && playerNameMap[node.team2.name.trim()]) {
      node.team2.playerName = playerNameMap[node.team2.name.trim()];
    }
  };

  bracket.quarterfinals?.forEach(enrichNode);
  bracket.semifinals?.forEach(enrichNode);
  enrichNode(bracket.bronzeMatch);
  enrichNode(bracket.grandFinal);

  return bracket;
}
