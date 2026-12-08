import { GroupStageData, SingleEliminationBracket } from "@/types/tournament";

export interface ScheduleSlotMeta {
  dayNumber: number;
  dateISO: string; // YYYY-MM-DD
  dayLabel: string; // e.g. "Hari 1 • Kamis, 3 Des 2026"
  shortDayLabel: string; // e.g. "Kamis, 3 Des"
  sessionNumber: number; // 1..6
  startTime: string; // "18:00"
  endTime: string; // "18:15"
  timeRangeLabel: string; // "18.00 – 18.15 WIB"
  isoTimestamp: string; // "2026-12-03T18:00:00+07:00"
}

export interface FlattenedScheduledMatch {
  id: string;
  category: string;
  categoryLabel: string;
  groupId: string;
  groupName: string;
  matchNumber: number;
  team1: string;
  team1Players: string;
  team2: string;
  team2Players: string;
  table: number; // 1..5 (Meja 6 is exclusively Mini Games)
  dayNumber: number;
  predictedDate: string;
  predictedDay: string;
  predictedTime: string;
  predictedPlayAt: string;
  sessionNumber: number;
  status: "completed" | "live" | "upcoming";
  score1: number;
  score2: number;
}

// Official match days (Senin-Jumat 18.00-20.00 WIB, Sabtu 17.00-19.00 WIB, Minggu libur)
export const TOURNAMENT_MATCH_DAYS: {
  dayNumber: number;
  dateISO: string;
  dayLabel: string;
  shortDayLabel: string;
  isSaturday?: boolean;
}[] = [
  { dayNumber: 1, dateISO: "2026-12-03", dayLabel: "Hari 1 • Kamis, 3 Des 2026", shortDayLabel: "Kamis, 3 Des" },
  { dayNumber: 2, dateISO: "2026-12-04", dayLabel: "Hari 2 • Jumat, 4 Des 2026", shortDayLabel: "Jumat, 4 Des" },
  { dayNumber: 3, dateISO: "2026-12-05", dayLabel: "Hari 3 • Sabtu, 5 Des 2026", shortDayLabel: "Sabtu, 5 Des", isSaturday: true },
  { dayNumber: 4, dateISO: "2026-12-07", dayLabel: "Hari 4 • Senin, 7 Des 2026", shortDayLabel: "Senin, 7 Des" },
  { dayNumber: 5, dateISO: "2026-12-08", dayLabel: "Hari 5 (Perempat Final) • Selasa, 8 Des 2026", shortDayLabel: "Selasa, 8 Des" },
  { dayNumber: 6, dateISO: "2026-12-09", dayLabel: "Hari 6 (Semifinal) • Rabu, 9 Des 2026", shortDayLabel: "Rabu, 9 Des" },
  { dayNumber: 7, dateISO: "2026-12-10", dayLabel: "Hari 7 (Final Day) • Kamis, 10 Des 2026", shortDayLabel: "Kamis, 10 Des" },
];

// Senin - Jumat: 8 sessions of 15 minutes each (18.00 - 20.00 WIB)
export const DAILY_GROUP_SESSIONS: {
  sessionNumber: number;
  startTime: string;
  endTime: string;
  timeRangeLabel: string;
}[] = [
  { sessionNumber: 1, startTime: "18:00", endTime: "18:15", timeRangeLabel: "18.00 – 18.15 WIB" },
  { sessionNumber: 2, startTime: "18:15", endTime: "18:30", timeRangeLabel: "18.15 – 18.30 WIB" },
  { sessionNumber: 3, startTime: "18:30", endTime: "18:45", timeRangeLabel: "18.30 – 18.45 WIB" },
  { sessionNumber: 4, startTime: "18:45", endTime: "19:00", timeRangeLabel: "18.45 – 19.00 WIB" },
  { sessionNumber: 5, startTime: "19:00", endTime: "19:15", timeRangeLabel: "19.00 – 19.15 WIB" },
  { sessionNumber: 6, startTime: "19:15", endTime: "19:30", timeRangeLabel: "19.15 – 19.30 WIB" },
  { sessionNumber: 7, startTime: "19:30", endTime: "19:45", timeRangeLabel: "19.30 – 19.45 WIB" },
  { sessionNumber: 8, startTime: "19:45", endTime: "20:00", timeRangeLabel: "19.45 – 20.00 WIB" },
];

// Khusus Sabtu: 8 sessions of 15 minutes each (17.00 - 19.00 WIB)
export const SATURDAY_GROUP_SESSIONS: {
  sessionNumber: number;
  startTime: string;
  endTime: string;
  timeRangeLabel: string;
}[] = [
  { sessionNumber: 1, startTime: "17:00", endTime: "17:15", timeRangeLabel: "17.00 – 17.15 WIB" },
  { sessionNumber: 2, startTime: "17:15", endTime: "17:30", timeRangeLabel: "17.15 – 17.30 WIB" },
  { sessionNumber: 3, startTime: "17:30", endTime: "17:45", timeRangeLabel: "17.30 – 17.45 WIB" },
  { sessionNumber: 4, startTime: "17:45", endTime: "18:00", timeRangeLabel: "17.45 – 18.00 WIB" },
  { sessionNumber: 5, startTime: "18:00", endTime: "18:15", timeRangeLabel: "18.00 – 18.15 WIB" },
  { sessionNumber: 6, startTime: "18:15", endTime: "18:30", timeRangeLabel: "18.15 – 18.30 WIB" },
  { sessionNumber: 7, startTime: "18:30", endTime: "18:45", timeRangeLabel: "18.30 – 18.45 WIB" },
  { sessionNumber: 8, startTime: "18:45", endTime: "19:00", timeRangeLabel: "18.45 – 19.00 WIB" },
];

export const ACTIVE_MATCH_TABLES = [1, 2, 3, 4, 5] as const;

/**
 * Extract normalized individual athlete names from a team's playerName string.
 * Splitting on "&" handles doubles teams so cross-category conflicts are detected accurately.
 */
function extractNormalizedAthletes(playerName?: string, teamName?: string): string[] {
  const names: string[] = [];
  if (playerName && !playerName.includes("TBD")) {
    playerName.split("&").forEach((part) => {
      const clean = part.trim().toLowerCase().replace(/\s+/g, " ");
      if (clean && clean !== "-") names.push(clean);
    });
  }
  if (names.length === 0 && teamName && !teamName.includes("TBD")) {
    names.push(teamName.trim().toLowerCase());
  }
  return names;
}

interface PendingMatch {
  category: string;
  groupIdx: number;
  groupId: string;
  groupName: string;
  matchIdx: number;
  matchId: string;
  team1: string;
  team2: string;
  team1Players: string;
  team2Players: string;
  athletes: string[];
  originalOrder: number;
}

/**
 * Generate a conflict-free 5-table schedule (Meja 1 - 5; Meja 6 reserved for Mini Games)
 * across ALL categories (ganda-putra, single-putra, single-putri) simultaneously.
 *
 * Guarantees:
 * 1. Zero player overlaps in any time slot (even for athletes registered in 2 categories).
 * 2. All 3 categories run concurrently across Meja 1 - 5 every match day.
 * 3. Minimizes back-to-back sessions for the same athlete.
 */
export function generateFiveTableGroupSchedule(
  drawsByCategory: Record<string, GroupStageData[]>
): {
  updatedDraws: Record<string, GroupStageData[]>;
  flatSchedule: FlattenedScheduledMatch[];
  stats: {
    totalMatches: number;
    totalDaysUsed: number;
    conflictsFound: number;
    perDayCounts: Record<string, number>;
  };
} {
  const clonedDraws: Record<string, GroupStageData[]> = JSON.parse(
    JSON.stringify(drawsByCategory || {})
  );

  const categoryOrder = ["ganda-putra", "single-putra", "single-putri"];
  const categoryLabels: Record<string, string> = {
    "ganda-putra": "Ganda (Campuran)",
    "single-putra": "Single Putra",
    "single-putri": "Single Putri",
  };

  // Build per-category pending queues interleaved round-by-round across groups
  const queuesByCategory: Record<string, PendingMatch[]> = {
    "ganda-putra": [],
    "single-putra": [],
    "single-putri": [],
  };

  for (const cat of categoryOrder) {
    const groups = clonedDraws[cat] || [];
    if (groups.length === 0) continue;

    // Build player lookup per group
    const groupPlayerMaps = groups.map((g) => {
      const map: Record<string, string> = {};
      (g.standings || []).forEach((st) => {
        if (st.teamName && st.playerName) {
          map[st.teamName.trim().toLowerCase()] = st.playerName.trim();
        }
      });
      return map;
    });

    const maxMatchesInAnyGroup = Math.max(0, ...groups.map((g) => (g.matches || []).length));
    let seq = 0;

    // Interleave across groups (A-m1, B-m1, C-m1, D-m1, A-m2, ...) so all groups progress evenly!
    for (let mIdx = 0; mIdx < maxMatchesInAnyGroup; mIdx++) {
      for (let gIdx = 0; gIdx < groups.length; gIdx++) {
        const g = groups[gIdx];
        const m = g.matches?.[mIdx];
        if (!m || !m.team1 || !m.team2 || m.team1.includes("TBD") || m.team2.includes("TBD")) {
          continue;
        }
        const pMap = groupPlayerMaps[gIdx];
        const p1 = pMap[m.team1.trim().toLowerCase()] || "";
        const p2 = pMap[m.team2.trim().toLowerCase()] || "";
        const athletes = Array.from(
          new Set([
            ...extractNormalizedAthletes(p1, m.team1),
            ...extractNormalizedAthletes(p2, m.team2),
          ])
        );

        queuesByCategory[cat].push({
          category: cat,
          groupIdx: gIdx,
          groupId: g.groupId,
          groupName: g.groupName,
          matchIdx: mIdx,
          matchId: m.id,
          team1: m.team1,
          team2: m.team2,
          team1Players: p1,
          team2Players: p2,
          athletes,
          originalOrder: seq++,
        });
      }
    }
  }

  // Preferred category per table as requested:
  // - Meja 1, 2, 3 -> Ganda (3 meja)
  // - Meja 4 -> Single Putra (1 meja)
  // - Meja 5 -> Single Putri (1 meja); begitu Single Putri selesai langsung dipakai Ganda!
  // (Jika Ganda selesai duluan, meja kosong otomatis membantu menyelesaikan sisa Single Putra)
  const preferredCategoryForTable: Record<number, string[]> = {
    1: ["ganda-putra", "single-putra", "single-putri"],
    2: ["ganda-putra", "single-putra", "single-putri"],
    3: ["ganda-putra", "single-putra", "single-putri"],
    4: ["single-putra", "ganda-putra", "single-putri"],
    5: ["single-putri", "ganda-putra", "single-putra"],
  };

  // Build chronological slots (Weekday 18.00-20.00 WIB, Saturday 17.00-19.00 WIB)
  const slots: ScheduleSlotMeta[] = [];
  for (const day of TOURNAMENT_MATCH_DAYS) {
    const daySessions = day.isSaturday ? SATURDAY_GROUP_SESSIONS : DAILY_GROUP_SESSIONS;
    for (const sess of daySessions) {
      slots.push({
        dayNumber: day.dayNumber,
        dateISO: day.dateISO,
        dayLabel: day.dayLabel,
        shortDayLabel: day.shortDayLabel,
        sessionNumber: sess.sessionNumber,
        startTime: sess.startTime,
        endTime: sess.endTime,
        timeRangeLabel: sess.timeRangeLabel,
        isoTimestamp: `${day.dateISO}T${sess.startTime}:00+07:00`,
      });
    }
  }

  const totalRemaining = () =>
    queuesByCategory["ganda-putra"].length +
    queuesByCategory["single-putra"].length +
    queuesByCategory["single-putri"].length;

  const flatSchedule: FlattenedScheduledMatch[] = [];
  const lastSlotPlayedByAthlete: Record<string, number> = {};
  const matchesPlayedTodayByAthlete: Record<string, number> = {};
  let currentDayTracker = -1;
  let conflictsFound = 0;

  for (let slotIdx = 0; slotIdx < slots.length && totalRemaining() > 0; slotIdx++) {
    const slot = slots[slotIdx];
    if (slot.dayNumber !== currentDayTracker) {
      currentDayTracker = slot.dayNumber;
      for (const k of Object.keys(matchesPlayedTodayByAthlete)) {
        delete matchesPlayedTodayByAthlete[k];
      }
    }

    const busyAthletesInSlot = new Set<string>();

    for (const tableNum of ACTIVE_MATCH_TABLES) {
      if (totalRemaining() === 0) break;

      // Determine category priority for this table:
      // Prefer the table's designated category, but if a category is proportionally behind, give it a boost
      const prefs = [...preferredCategoryForTable[tableNum]];
      // Keep non-empty categories only
      const candidateCats = prefs.filter((c) => queuesByCategory[c].length > 0);
      if (candidateCats.length === 0) break;

      let chosenCat: string | null = null;
      let chosenQueueIdx = -1;

      for (const cat of candidateCats) {
        const queue = queuesByCategory[cat];
        let bestIdx = -1;
        let bestScore = Infinity;

        // Look ahead across the queue to find a conflict-free match that maximizes player rest
        const searchWindow = Math.min(queue.length, 40);
        for (let i = 0; i < searchWindow; i++) {
          const item = queue[i];
          const hasConflict = item.athletes.some((a) => busyAthletesInSlot.has(a));
          if (hasConflict) continue;

          // Scoring (lower is better):
          // - Strong penalty if athlete played in the immediately previous slot (back-to-back)
          // - Moderate penalty for more matches already played today
          // - Small penalty for skipping ahead in original round-robin order
          let score = i * 0.4;
          for (const a of item.athletes) {
            if (lastSlotPlayedByAthlete[a] === slotIdx - 1) {
              score += 50; // avoid back-to-back matches
            } else if (lastSlotPlayedByAthlete[a] === slotIdx - 2) {
              score += 8;
            }
            score += (matchesPlayedTodayByAthlete[a] || 0) * 12;
          }

          if (score < bestScore) {
            bestScore = score;
            bestIdx = i;
          }
        }

        if (bestIdx !== -1) {
          chosenCat = cat;
          chosenQueueIdx = bestIdx;
          break;
        }
      }

      if (chosenCat !== null && chosenQueueIdx !== -1) {
        const [picked] = queuesByCategory[chosenCat].splice(chosenQueueIdx, 1);

        for (const a of picked.athletes) {
          if (busyAthletesInSlot.has(a)) conflictsFound++;
          busyAthletesInSlot.add(a);
          lastSlotPlayedByAthlete[a] = slotIdx;
          matchesPlayedTodayByAthlete[a] = (matchesPlayedTodayByAthlete[a] || 0) + 1;
        }

        // Write schedule metadata back onto the match in clonedDraws
        const targetMatch = clonedDraws[picked.category][picked.groupIdx].matches[picked.matchIdx];
        targetMatch.table = tableNum;
        targetMatch.predictedDate = slot.dateISO;
        targetMatch.predictedDay = slot.dayLabel;
        targetMatch.predictedTime = slot.timeRangeLabel;
        targetMatch.predictedPlayAt = slot.isoTimestamp;
        targetMatch.sessionNumber = slot.sessionNumber;
        targetMatch.time = `${slot.shortDayLabel} • ${slot.timeRangeLabel}`;

        flatSchedule.push({
          id: picked.matchId,
          category: picked.category,
          categoryLabel: categoryLabels[picked.category] || picked.category,
          groupId: picked.groupId,
          groupName: picked.groupName.split("—")[0].trim(),
          matchNumber: picked.matchIdx + 1,
          team1: picked.team1,
          team1Players: picked.team1Players,
          team2: picked.team2,
          team2Players: picked.team2Players,
          table: tableNum,
          dayNumber: slot.dayNumber,
          predictedDate: slot.dateISO,
          predictedDay: slot.dayLabel,
          predictedTime: slot.timeRangeLabel,
          predictedPlayAt: slot.isoTimestamp,
          sessionNumber: slot.sessionNumber,
          status: targetMatch.status || "upcoming",
          score1: targetMatch.score1 || 0,
          score2: targetMatch.score2 || 0,
        });
      }
    }
  }

  const perDayCounts: Record<string, number> = {};
  const usedDays = new Set<number>();
  for (const item of flatSchedule) {
    usedDays.add(item.dayNumber);
    perDayCounts[item.predictedDay] = (perDayCounts[item.predictedDay] || 0) + 1;
  }

  return {
    updatedDraws: clonedDraws,
    flatSchedule,
    stats: {
      totalMatches: flatSchedule.length,
      totalDaysUsed: usedDays.size,
      conflictsFound,
      perDayCounts,
    },
  };
}

/**
 * Assign official predicted schedule (Day 6 QF & Day 7 Semifinal/Bronze/Grand Final)
 * across Meja 1 - 5 (Meja 6 reserved for Mini Games).
 */
export function applyPlayoffSchedulePredictions(
  playoffsByCategory: Record<string, SingleEliminationBracket>
): Record<string, SingleEliminationBracket> {
  const cloned: Record<string, SingleEliminationBracket> = JSON.parse(
    JSON.stringify(playoffsByCategory || {})
  );

  const setSlot = (
    node: any,
    table: number,
    dateISO: string,
    dayLabel: string,
    shortDay: string,
    timeRange: string,
    startHourMin: string
  ) => {
    if (!node) return;
    node.tableNumber = table;
    node.predictedDate = dateISO;
    node.predictedDay = dayLabel;
    node.predictedTime = timeRange;
    node.predictedPlayAt = `${dateISO}T${startHourMin}:00+07:00`;
    node.time = `${shortDay} • ${timeRange}`;
  };

  // =========================================================================
  // HARI 5 — SELASA, 8 DES 2026 (18.00 – 20.00 WIB): PEREMPAT FINAL (8 BESAR) SAJA
  //   Aturan: 15 menit/game → Maksimal 45 menit untuk mencari 2 kemenangan (Race to 2)
  //   - 18.00 – 18.45 WIB: Quarterfinal Ganda 1–4 (Meja 1–4)
  //   - 18.45 – 19.30 WIB: Quarterfinal Single Putra 1–4 (Meja 1–4)
  // =========================================================================
  const TUE_DATE = "2026-12-08";
  const TUE_DAY = "Hari 5 (Perempat Final) • Selasa, 8 Des 2026";
  const TUE_SHORT = "Selasa, 8 Des";

  if (cloned["ganda-putra"]?.quarterfinals) {
    cloned["ganda-putra"].quarterfinals.forEach((qf, idx) => {
      setSlot(qf, idx + 1, TUE_DATE, TUE_DAY, TUE_SHORT, "18.00 – 18.45 WIB", "18:00");
    });
  }

  if (cloned["single-putra"]?.quarterfinals) {
    cloned["single-putra"].quarterfinals.forEach((qf, idx) => {
      setSlot(qf, idx + 1, TUE_DATE, TUE_DAY, TUE_SHORT, "18.45 – 19.30 WIB", "18:45");
    });
  }

  // =========================================================================
  // HARI 6 — RABU, 9 DES 2026 (18.00 – 20.00 WIB): SEMIFINAL (4 BESAR)
  //   Aturan: 15 menit/game → Maksimal 45 menit untuk mencari 2 kemenangan (Race to 2)
  //   - 18.00 – 18.45 WIB: Ganda SF 1–2 (Meja 1–2), Single Putra SF 1–2 (Meja 3–4), Single Putri SF 1 (Meja 5)
  //   - 18.45 – 19.30 WIB: Single Putri SF 2 (Meja 5)
  // =========================================================================
  const WED_DATE = "2026-12-09";
  const WED_DAY = "Hari 6 (Semifinal) • Rabu, 9 Des 2026";
  const WED_SHORT = "Rabu, 9 Des";

  // =========================================================================
  // HARI 7 (FINAL DAY) — KAMIS, 10 DES 2026 (18.00 – 20.00 WIB):
  //   - 18.00 – 18.45 WIB: Perebutan Juara 3 / Bronze Match (Meja 1 Ganda, Meja 2 Single Putra, Meja 3 Single Putri — Race to 2, maks 45 mnt)
  //   - 18.45 – 19.45 WIB: Grand Final Kejuaraan Serentak (Meja 1 Ganda, Meja 2 Single Putra, Meja 3 Single Putri — Race to 3)
  //   - 19.45 – 20.00 WIB: Penutupan, Penyerahan Piala & Hadiah!
  // =========================================================================
  const THU_DATE = "2026-12-10";
  const THU_DAY = "Hari 7 (Final Day) • Kamis, 10 Des 2026";
  const THU_SHORT = "Kamis, 10 Des";

  if (cloned["ganda-putra"]) {
    setSlot(cloned["ganda-putra"].semifinals?.[0], 1, WED_DATE, WED_DAY, WED_SHORT, "18.00 – 18.45 WIB", "18:00");
    setSlot(cloned["ganda-putra"].semifinals?.[1], 2, WED_DATE, WED_DAY, WED_SHORT, "18.00 – 18.45 WIB", "18:00");
    setSlot(cloned["ganda-putra"].bronzeMatch, 1, THU_DATE, THU_DAY, THU_SHORT, "18.00 – 18.45 WIB", "18:00");
    setSlot(cloned["ganda-putra"].grandFinal, 1, THU_DATE, THU_DAY, THU_SHORT, "18.45 – 19.45 WIB", "18:45");
  }

  if (cloned["single-putra"]) {
    setSlot(cloned["single-putra"].semifinals?.[0], 3, WED_DATE, WED_DAY, WED_SHORT, "18.00 – 18.45 WIB", "18:00");
    setSlot(cloned["single-putra"].semifinals?.[1], 4, WED_DATE, WED_DAY, WED_SHORT, "18.00 – 18.45 WIB", "18:00");
    setSlot(cloned["single-putra"].bronzeMatch, 2, THU_DATE, THU_DAY, THU_SHORT, "18.00 – 18.45 WIB", "18:00");
    setSlot(cloned["single-putra"].grandFinal, 2, THU_DATE, THU_DAY, THU_SHORT, "18.45 – 19.45 WIB", "18:45");
  }

  if (cloned["single-putri"]) {
    setSlot(cloned["single-putri"].semifinals?.[0], 5, WED_DATE, WED_DAY, WED_SHORT, "18.00 – 18.45 WIB", "18:00");
    setSlot(cloned["single-putri"].semifinals?.[1], 5, WED_DATE, WED_DAY, WED_SHORT, "18.45 – 19.30 WIB", "18:45");
    setSlot(cloned["single-putri"].bronzeMatch, 3, THU_DATE, THU_DAY, THU_SHORT, "18.00 – 18.45 WIB", "18:00");
    setSlot(cloned["single-putri"].grandFinal, 3, THU_DATE, THU_DAY, THU_SHORT, "18.45 – 19.45 WIB", "18:45");
  }

  return cloned;
}


/**
 * Table each group match has on the PRINTED schedule (panitia's paper), keyed `${category}:${matchId}`.
 * `match.table` is overwritten with the table a match is actually played on, so the printed table is
 * recomputed here by re-running the (deterministic, status-independent) generator in memory — no stored
 * data. Only kept when the recomputed Hari+Sesi equals the stored one, i.e. the paper still matches.
 */
export function getPrintedScheduleTables(
  drawsByCategory: Record<string, GroupStageData[]>
): Map<string, number> {
  const printed = new Map<string, number>();
  const { updatedDraws } = generateFiveTableGroupSchedule(drawsByCategory);
  for (const [cat, groups] of Object.entries(drawsByCategory)) {
    groups.forEach((g, gi) =>
      g.matches.forEach((m, mi) => {
        const r = updatedDraws[cat]?.[gi]?.matches?.[mi];
        // compare by date, not the label: day labels get renamed (e.g. "Hari 5 (Perempat Final)") while stored matches keep the old text
        const sameDay = r?.predictedDate && m.predictedDate ? r.predictedDate === m.predictedDate : r?.predictedDay === m.predictedDay;
        if (r?.table && r.id === m.id && sameDay && r.sessionNumber === m.sessionNumber) {
          printed.set(`${cat}:${m.id}`, r.table);
        }
      })
    );
  }
  return printed;
}
