"use server";

import { GroupStageData } from "@/types/tournament";
import { supabase, isSupabaseConfigured } from "@/lib/supabase";
import { recalculateGroupStandings } from "@/lib/tournament-calc";
import { generateFiveTableGroupSchedule } from "@/lib/schedule-generator";
import { getTodayWIBDateISO } from "@/lib/attendance-engine";

export interface GroupStageSaveResult {
  success: boolean;
  message: string;
}

export interface GroupMatchPatch {
  groupId: string;
  matchId: string;
  score1?: number;
  score2?: number;
  ballDiff?: number;
  status?: "upcoming" | "live" | "completed";
  table?: number;
  completedDate?: string;
  completedAt?: string;
  updated_at?: string;
}

export interface GroupStandingRackDiffPatch {
  groupId: string;
  teamId: string;
  rackDiff: number;
}

const MAX_WRITE_ATTEMPTS = 5;

type GroupsMutation =
  | { ok: true; groups: GroupStageData[] }
  | { ok: false; message: string };

/**
 * Optimistic-locked read-modify-write on one category's groups JSON.
 * The UPDATE only lands if `updated_at` is still what we read; otherwise another
 * admin saved in between, so we re-read fresh data and re-apply `mutate`.
 */
async function mutateCategoryGroups(
  cleanKey: string,
  mutate: (groups: GroupStageData[]) => GroupsMutation
): Promise<GroupsMutation> {
  if (!isSupabaseConfigured() || !supabase) {
    return { ok: false, message: "Koneksi Supabase belum terkonfigurasi." };
  }

  for (let attempt = 0; attempt < MAX_WRITE_ATTEMPTS; attempt++) {
    const { data, error } = await supabase
      .from("tournament_draws")
      .select("groups_data, updated_at")
      .eq("category", cleanKey)
      .maybeSingle();

    if (error) return { ok: false, message: `Gagal membaca data grup: ${error.message}` };
    if (!data || !Array.isArray(data.groups_data) || data.groups_data.length === 0) {
      return { ok: false, message: "Data undian grup belum tersedia." };
    }

    const result = mutate(data.groups_data as GroupStageData[]);
    if (!result.ok) return result;

    let query = supabase
      .from("tournament_draws")
      .update({ groups_data: result.groups, updated_at: new Date().toISOString() })
      .eq("category", cleanKey);
    query = data.updated_at === null ? query.is("updated_at", null) : query.eq("updated_at", data.updated_at);
    const { data: written, error: writeErr } = await query.select("category");

    if (writeErr) return { ok: false, message: `Gagal menyimpan ke server: ${writeErr.message}` };
    if (written && written.length > 0) {
      await mirrorGroupStandings(cleanKey, result.groups);
      return result;
    }
    // 0 rows updated → someone else saved first; loop re-reads and re-applies
  }

  return {
    ok: false,
    message: "Server sedang sibuk menerima simpanan dari admin lain. Coba simpan lagi.",
  };
}

/** Best-effort mirror into the flat group_standings table (used by public views). */
async function mirrorGroupStandings(cleanKey: string, groups: GroupStageData[]) {
  if (!supabase) return;
  const standingRows = [];
  for (const group of groups) {
    const shortGroupName = group.groupName.split("—")[0].trim();
    for (const standing of group.standings) {
      if (standing.teamName && !standing.teamName.includes("TBD")) {
        standingRows.push({
          group_name: shortGroupName,
          category: cleanKey,
          pos: standing.pos,
          team_id: standing.teamId,
          team_name: standing.teamName,
          short_name: standing.shortName,
          matches_played: standing.matchesPlayed,
          series_won: standing.seriesWon,
          series_lost: standing.seriesLost,
          racks_won: standing.racksWon,
          racks_lost: standing.racksLost,
          rack_diff: standing.rackDiff,
          points: standing.points,
          status: standing.status,
        });
      }
    }
  }
  if (standingRows.length === 0) return;
  try {
    // Rows carry no `id`, so upsert must key on the natural key or every save inserts duplicates.
    // Needs UNIQUE (category, group_name, team_id) — present on dev; prod lacks it (errors are swallowed).
    await supabase
      .from("group_standings")
      .upsert(standingRows, { onConflict: "category,group_name,team_id" });
  } catch {
    // mirror only; primary data already saved
  }
}

function findGroupIndex(groups: GroupStageData[], groupId: string): number {
  return groups.findIndex(
    (g) => g.groupId === groupId || g.groupName.toLowerCase().includes(groupId.toLowerCase())
  );
}

/**
 * Save drawn group stage data to Supabase (persisted in database so all users across devices see it)
 */
export async function saveGroupStageDraw(
  categoryKey: string,
  groups: GroupStageData[]
): Promise<GroupStageSaveResult> {
  if (!isSupabaseConfigured() || !supabase) {
    return {
      success: false,
      message: "Koneksi Supabase belum terkonfigurasi.",
    };
  }

  try {
    const cleanKey = categoryKey.trim().toLowerCase();
    const nowIso = new Date().toISOString();

    const [drawResult] = await Promise.all([
      supabase.from("tournament_draws").upsert({
        category: cleanKey,
        groups_data: groups,
        updated_at: nowIso,
      }),
      mirrorGroupStandings(cleanKey, groups),
    ]);

    if (drawResult.error) {
      console.warn("Failed to upsert to tournament_draws:", drawResult.error);
      return {
        success: false,
        message: `Gagal menyimpan ke server: ${drawResult.error.message}`,
      };
    }

    return {
      success: true,
      message: `Data klasemen & skor kategori ${categoryKey} berhasil disimpan live ke server!`,
    };
  } catch (err: any) {
    console.error("Error saving group stage draw:", err);
    return {
      success: false,
      message: err?.message || "Terjadi kesalahan internal saat menyimpan.",
    };
  }
}

/**
 * Get the latest drawn group stage data for all categories from Supabase
 */
export async function getGroupStageDraws(): Promise<{
  draws: Record<string, GroupStageData[]>;
  isLiveSupabase: boolean;
}> {
  if (!isSupabaseConfigured() || !supabase) {
    return {
      draws: {},
      isLiveSupabase: false,
    };
  }

  // 1. Try reading from dedicated tournament_draws table first
  try {
    const { data: drawRows, error: drawErr } = await supabase
      .from("tournament_draws")
      .select("category, groups_data");

    if (!drawErr && drawRows && drawRows.length > 0) {
      const parsedDraws: Record<string, GroupStageData[]> = {};
      for (const row of drawRows) {
        if (Array.isArray(row.groups_data) && row.groups_data.length > 0) {
          parsedDraws[row.category.toLowerCase().trim()] = row.groups_data as GroupStageData[];
        }
      }
      if (Object.keys(parsedDraws).length > 0) {
        return {
          draws: parsedDraws,
          isLiveSupabase: true,
        };
      }
    }
  } catch (err) {
    console.warn("Error reading from tournament_draws:", err);
  }

  return {
    draws: {},
    isLiveSupabase: true,
  };
}

type GroupWriteResult = { success: boolean; message: string; updatedGroups?: GroupStageData[] };

function applyMatchPatch(groups: GroupStageData[], patch: GroupMatchPatch): number {
  const groupIndex = findGroupIndex(groups, patch.groupId);
  if (groupIndex === -1) return -1;
  const targetGroup = groups[groupIndex];
  const matchIndex = targetGroup.matches.findIndex((m) => m.id === patch.matchId);
  if (matchIndex === -1) return -1;

  const existing = targetGroup.matches[matchIndex];
  const nextStatus = patch.status ?? existing.status;
  const nowIso = new Date().toISOString();

  targetGroup.matches[matchIndex] = {
    ...existing,
    ...(patch.score1 !== undefined ? { score1: patch.score1 } : {}),
    ...(patch.score2 !== undefined ? { score2: patch.score2 } : {}),
    ...(patch.ballDiff !== undefined ? { ballDiff: Math.max(0, patch.ballDiff) } : {}),
    ...(patch.table !== undefined ? { table: patch.table } : {}),
    status: nextStatus,
    completedDate:
      nextStatus === "completed"
        ? patch.completedDate || existing.completedDate || getTodayWIBDateISO()
        : undefined,
    completedAt:
      nextStatus === "completed" ? patch.completedAt || existing.completedAt || nowIso : undefined,
    updated_at: patch.updated_at || nowIso,
  };
  return groupIndex;
}

function applyRackDiffOverrides(groups: GroupStageData[], overrides: GroupStandingRackDiffPatch[]) {
  const overridden = new Set<number>();
  for (const ov of overrides) {
    const groupIndex = findGroupIndex(groups, ov.groupId);
    if (groupIndex === -1) continue;
    groups[groupIndex] = {
      ...groups[groupIndex],
      standings: groups[groupIndex].standings.map((st) =>
        st.teamId === ov.teamId ? { ...st, rackDiff: ov.rackDiff } : st
      ),
    };
    overridden.add(groupIndex);
  }

  for (const gIdx of overridden) {
    const sorted = [...groups[gIdx].standings].sort((a, b) => {
      if (a.teamName.includes("TBD")) return 1;
      if (b.teamName.includes("TBD")) return -1;
      if (b.points !== a.points) return b.points - a.points;
      if (b.rackDiff !== a.rackDiff) return b.rackDiff - a.rackDiff;
      return b.racksWon - a.racksWon;
    });
    groups[gIdx] = {
      ...groups[gIdx],
      standings: sorted.map((st, idx) => ({
        ...st,
        pos: idx + 1,
        status:
          !st.teamName.includes("TBD") && st.matchesPlayed > 0
            ? idx + 1 <= 2
              ? ("qualified" as const)
              : ("eliminated" as const)
            : null,
      })),
    };
  }
}

/**
 * Update a specific match score and sync auto-recalculated standings to Supabase
 */
export async function updateGroupMatchScore(
  categoryKey: string,
  groupId: string,
  matchId: string,
  score1: number,
  score2: number,
  status: "upcoming" | "live" | "completed",
  tableNumber?: number,
  ballDiff?: number
): Promise<GroupWriteResult> {
  const res = await mutateCategoryGroups(categoryKey.toLowerCase().trim(), (groups) => {
    const groupIndex = applyMatchPatch(groups, {
      groupId,
      matchId,
      score1,
      score2,
      status,
      ballDiff,
      ...(tableNumber ? { table: tableNumber } : {}),
    });
    if (groupIndex === -1) return { ok: false, message: "Grup atau pertandingan tidak ditemukan." };
    groups[groupIndex] = recalculateGroupStandings(groups[groupIndex]);
    return { ok: true, groups };
  });

  if (!res.ok) return { success: false, message: res.message };
  return {
    success: true,
    message: "Skor pertandingan dan klasemen grup berhasil diperbarui & dipublikasikan live!",
    updatedGroups: res.groups,
  };
}

/**
 * Patch only modified matches & manual rackDiff overrides onto the latest server snapshot
 * so concurrent edits from multiple admin tabs never overwrite each other.
 */
export async function patchGroupStageMatches(
  categoryKey: string,
  matchPatches: GroupMatchPatch[],
  rackDiffOverrides?: GroupStandingRackDiffPatch[]
): Promise<GroupWriteResult> {
  const res = await mutateCategoryGroups(categoryKey.toLowerCase().trim(), (groups) => {
    const touched = new Set<number>();
    for (const patch of matchPatches) {
      const gIdx = applyMatchPatch(groups, patch);
      if (gIdx !== -1) touched.add(gIdx);
    }
    for (const gIdx of touched) {
      groups[gIdx] = recalculateGroupStandings(groups[gIdx]);
    }
    if (rackDiffOverrides && rackDiffOverrides.length > 0) {
      applyRackDiffOverrides(groups, rackDiffOverrides);
    }
    return { ok: true, groups };
  });

  if (!res.ok) return { success: false, message: res.message };
  return {
    success: true,
    message: `Perubahan skor kategori ${categoryKey} berhasil digabungkan & disimpan live ke server!`,
    updatedGroups: res.groups,
  };
}

/**
 * Reset only one specific group's scores on top of fresh server data.
 */
export async function resetSingleGroupScores(
  categoryKey: string,
  groupId: string
): Promise<GroupWriteResult> {
  let groupName = groupId;
  const res = await mutateCategoryGroups(categoryKey.toLowerCase().trim(), (groups) => {
    const groupIndex = findGroupIndex(groups, groupId);
    if (groupIndex === -1) return { ok: false, message: "Grup tidak ditemukan." };

    const nowIso = new Date().toISOString();
    const targetGroup = groups[groupIndex];
    groupName = targetGroup.groupName;
    groups[groupIndex] = recalculateGroupStandings({
      ...targetGroup,
      matches: targetGroup.matches.map((m) => ({
        ...m,
        score1: 0,
        score2: 0,
        ballDiff: 0,
        status: "upcoming" as const,
        winner: undefined,
        completedDate: undefined,
        completedAt: undefined,
        updated_at: nowIso,
      })),
    });
    return { ok: true, groups };
  });

  if (!res.ok) return { success: false, message: res.message };
  return {
    success: true,
    message: `Semua skor & klasemen ${groupName} berhasil di-reset ke 0 - 0!`,
    updatedGroups: res.groups,
  };
}

/**
 * Reset group stage draw from Supabase (delete tournament_draws row for this category)
 */
export async function resetGroupStageDraw(categoryKey: string): Promise<{
  success: boolean;
  message: string;
}> {
  if (!isSupabaseConfigured() || !supabase) {
    return {
      success: false,
      message: "Koneksi Supabase belum terkonfigurasi.",
    };
  }

  try {
    const cleanKey = categoryKey.trim().toLowerCase();
    const { error } = await supabase
      .from("tournament_draws")
      .delete()
      .eq("category", cleanKey);

    if (error) {
      return { success: false, message: `Gagal mereset: ${error.message}` };
    }

    // Optional: also clean group_standings for this category
    try {
      await supabase.from("group_standings").delete().eq("category", cleanKey);
    } catch (e) {}

    return {
      success: true,
      message: `Hasil pembagian grup kategori ${categoryKey} berhasil di-reset ke kondisi awal (kosong/TBD).`,
    };
  } catch (err: any) {
    return {
      success: false,
      message: err?.message || "Terjadi kesalahan saat mereset.",
    };
  }
}

/**
 * Regenerate conflict-free 5-table predicted schedule across all 3 categories
 * (Meja 1 - 5 active match tables, Meja 6 reserved for Mini Games)
 */
export async function regenerateAllPredictedSchedules(): Promise<{
  success: boolean;
  message: string;
  draws?: Record<string, GroupStageData[]>;
}> {
  if (!isSupabaseConfigured() || !supabase) {
    return { success: false, message: "Koneksi Supabase belum terkonfigurasi." };
  }

  try {
    const { draws } = await getGroupStageDraws();
    const activeDraws: Record<string, GroupStageData[]> = {};
    for (const cat of ["ganda-putra", "single-putra", "single-putri"]) {
      if (draws[cat] && draws[cat].length > 0) {
        activeDraws[cat] = draws[cat];
      }
    }

    if (Object.keys(activeDraws).length === 0) {
      return { success: false, message: "Belum ada data undian grup di database." };
    }

    const { updatedDraws, stats } = generateFiveTableGroupSchedule(activeDraws);

    for (const cat of Object.keys(updatedDraws)) {
      await saveGroupStageDraw(cat, updatedDraws[cat]);
    }

    return {
      success: true,
      message: `Prediksi jadwal 5 meja berhasil dibuat untuk ${stats.totalMatches} pertandingan (${stats.totalDaysUsed} hari, ${stats.conflictsFound} bentrok pemain)! Meja 6 khusus Mini Games.`,
      draws: updatedDraws,
    };
  } catch (err: any) {
    return {
      success: false,
      message: err?.message || "Gagal membuat ulang prediksi jadwal.",
    };
  }
}

