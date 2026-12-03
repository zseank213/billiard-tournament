"use server";

import { GroupStageData } from "@/types/tournament";
import { supabase, isSupabaseConfigured } from "@/lib/supabase";
import { recalculateGroupStandings } from "@/lib/tournament-calc";
import { generateFiveTableGroupSchedule } from "@/lib/schedule-generator";

export interface GroupStageSaveResult {
  success: boolean;
  message: string;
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
    const payloadNotes = JSON.stringify(groups);

    // 1. Save to primary dedicated tournament_draws table
    const { error: drawErr } = await supabase.from("tournament_draws").upsert({
      category: cleanKey,
      groups_data: groups,
      updated_at: new Date().toISOString(),
    });

    if (drawErr) {
      console.warn("Failed to upsert to tournament_draws:", drawErr);
      return {
        success: false,
        message: `Gagal menyimpan ke server: ${drawErr.message}`,
      };
    }

    // Try optional sync to group_standings and group_matches if tables have open policies
    try {
      if (supabase) {
        for (const group of groups) {
          for (const standing of group.standings) {
            if (standing.teamName && !standing.teamName.includes("TBD")) {
              await supabase.from("group_standings").upsert({
                group_name: group.groupName.split("—")[0].trim(),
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
        // Optional mirror to group_match_schedules if relational schedule table exists
        const catLabel =
          cleanKey === "ganda-putra"
            ? "Ganda (Campuran)"
            : cleanKey === "single-putra"
            ? "Single Putra"
            : "Single Putri";

        const scheduleRows: any[] = [];
        for (const group of groups) {
          const pMap: Record<string, string> = {};
          (group.standings || []).forEach((st) => {
            if (st.teamName && st.playerName) {
              pMap[st.teamName.trim().toLowerCase()] = st.playerName.trim();
            }
          });
          (group.matches || []).forEach((m, idx) => {
            if (m.predictedPlayAt && m.table && m.table >= 1 && m.table <= 5) {
              scheduleRows.push({
                id: m.id,
                category: cleanKey,
                category_label: catLabel,
                group_id: group.groupId,
                group_name: group.groupName.split("—")[0].trim(),
                match_number: idx + 1,
                team1_name: m.team1,
                team1_players: pMap[m.team1.trim().toLowerCase()] || "",
                team2_name: m.team2,
                team2_players: pMap[m.team2.trim().toLowerCase()] || "",
                table_number: m.table,
                day_number: parseInt((m.predictedDay || "").match(/Hari\s+(\d+)/i)?.[1] || "1", 10),
                session_number: m.sessionNumber || 1,
                predicted_date: m.predictedDate || m.predictedPlayAt.slice(0, 10),
                predicted_day: m.predictedDay || "",
                predicted_time: m.predictedTime || m.time || "",
                predicted_play_at: m.predictedPlayAt,
                status: m.status || "upcoming",
                score1: m.score1 || 0,
                score2: m.score2 || 0,
                updated_at: new Date().toISOString(),
              });
            }
          });
        }
        if (scheduleRows.length > 0) {
          await supabase.from("group_match_schedules").upsert(scheduleRows, { onConflict: "id" });
        }
      }
    } catch (e) {
      // Non-critical, group_standings / group_match_schedules direct sync is optional
    }

    return {
      success: true,
      message: `Hasil undian kategori ${categoryKey} berhasil disimpan secara permanen ke server!`,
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
  tableNumber?: number
): Promise<{ success: boolean; message: string; updatedGroups?: GroupStageData[] }> {
  const { draws } = await getGroupStageDraws();
  const cleanKey = categoryKey.toLowerCase().trim();
  const groups = draws[cleanKey];

  if (!groups || groups.length === 0) {
    return { success: false, message: "Data undian grup belum tersedia." };
  }

  const groupIndex = groups.findIndex(
    (g) => g.groupId === groupId || g.groupName.toLowerCase().includes(groupId.toLowerCase())
  );

  if (groupIndex === -1) {
    return { success: false, message: "Grup tidak ditemukan." };
  }

  const targetGroup = groups[groupIndex];
  const matchIndex = targetGroup.matches.findIndex((m) => m.id === matchId);

  if (matchIndex === -1) {
    return { success: false, message: "Pertandingan tidak ditemukan." };
  }

  // Update match
  targetGroup.matches[matchIndex] = {
    ...targetGroup.matches[matchIndex],
    score1,
    score2,
    status,
    table: tableNumber || targetGroup.matches[matchIndex].table,
  };

  // Recalculate standings
  groups[groupIndex] = recalculateGroupStandings(targetGroup);

  // Save to database
  const saveRes = await saveGroupStageDraw(cleanKey, groups);
  if (!saveRes.success) {
    return { success: false, message: saveRes.message };
  }

  return {
    success: true,
    message: "Skor pertandingan dan klasemen grup berhasil diperbarui & dipublikasikan live!",
    updatedGroups: groups,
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

