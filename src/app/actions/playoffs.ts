"use server";

import { supabase, isSupabaseConfigured } from "@/lib/supabase";
import { GroupStageData, SingleEliminationBracket } from "@/types/tournament";
import { LIQUIPEDIA_PLAYOFFS_DATA } from "@/lib/mock-data";
import { getGroupStageDraws } from "./groupStage";
import { syncPlayoffBracketWithGroups, isTwoGroupCategory } from "@/lib/tournament-calc";
import { applyPlayoffSchedulePredictions } from "@/lib/schedule-generator";
import {
  PlayoffNodePatch,
  PlayoffRoundKey,
  applyPlayoffNodePatch,
  getPlayoffNode,
} from "@/lib/playoff-patch";

/**
 * Normalize 2-group categories (Single Putri) so stale 4-QF brackets stored in DB
 * transition cleanly to direct Semifinal (4 Besar), then inject qualified teams from groups.
 */
function normalizeAndSyncBracket(
  catKey: string,
  input: SingleEliminationBracket,
  groups: GroupStageData[]
): SingleEliminationBracket {
  let bracket = input;
  if (isTwoGroupCategory(catKey) && bracket.quarterfinals && bracket.quarterfinals.length > 0) {
    const cleanTwoGroup = LIQUIPEDIA_PLAYOFFS_DATA[catKey];
    bracket = {
      ...bracket,
      quarterfinals: [],
      semifinals: (bracket.semifinals || cleanTwoGroup.semifinals).map((sf, idx) => {
        const fallbackSf = cleanTwoGroup.semifinals[idx];
        return {
          ...sf,
          team1: sf.team1.name.includes("Pemenang QF") && fallbackSf ? fallbackSf.team1 : sf.team1,
          team2: sf.team2.name.includes("Pemenang QF") && fallbackSf ? fallbackSf.team2 : sf.team2,
        };
      }),
    };
  }
  return groups.length > 0 ? syncPlayoffBracketWithGroups(bracket, groups) : bracket;
}

/**
 * Fetch Playoffs (Bracket) Data from Supabase for all categories,
 * and automatically sync qualified teams from Group Stage standings!
 */
export async function getPlayoffsData(): Promise<{
  playoffs: Record<string, SingleEliminationBracket>;
  isLiveSupabase: boolean;
}> {
  // Always fetch latest group stage draws so we can sync qualified teams in real time
  let groupDraws: Record<string, GroupStageData[]> = {};
  try {
    const { draws } = await getGroupStageDraws();
    if (draws) groupDraws = draws;
  } catch (e) {
    console.warn("Could not load group stage for playoff sync:", e);
  }

  const basePlayoffs: Record<string, SingleEliminationBracket> = applyPlayoffSchedulePredictions(
    LIQUIPEDIA_PLAYOFFS_DATA
  );

  let isLive = false;

  if (isSupabaseConfigured() && supabase) {
    try {
      // 1. Try dedicated tournament_playoffs table
      try {
        const { data, error } = await supabase.from("tournament_playoffs").select("*");
        if (!error && data && data.length > 0) {
          for (const row of data) {
            if (row.category && row.bracket_data) {
              basePlayoffs[row.category.toLowerCase().trim()] = row.bracket_data as SingleEliminationBracket;
              isLive = true;
            }
          }
        }
      } catch {
        // Table might not exist yet
      }

      // 2. Fallback to tournament_draws with prefix 'playoff-'
      if (!isLive) {
        try {
          const { data, error } = await supabase
            .from("tournament_draws")
            .select("*")
            .ilike("category", "playoff-%");
          if (!error && data && data.length > 0) {
            for (const row of data) {
              const catKey = row.category.replace(/^playoff-/, "").toLowerCase().trim();
              if (row.groups_data) {
                basePlayoffs[catKey] = row.groups_data as SingleEliminationBracket;
                isLive = true;
              }
            }
          }
        } catch {}
      }
    } catch (e) {
      console.warn("Could not load playoffs from Supabase, using defaults:", e);
    }
  }

  // Real-time synchronization:
  // For every category, auto-inject any teams that have qualified from the group stage!
  const syncedPlayoffs: Record<string, SingleEliminationBracket> = {};
  for (const catKey of Object.keys(basePlayoffs)) {
    syncedPlayoffs[catKey] = normalizeAndSyncBracket(catKey, basePlayoffs[catKey], groupDraws[catKey] || []);
  }

  return {
    playoffs: syncedPlayoffs,
    isLiveSupabase: isLive,
  };
}

function categoryLabel(cleanKey: string): string {
  return cleanKey === "ganda-putra"
    ? "Ganda Putra"
    : cleanKey === "single-putra"
    ? "Single Putra"
    : "Single Putri";
}

/**
 * Best-effort mirrors of the bracket: legacy `playoff-<cat>` row in tournament_draws
 * and the flat playoff_matches table used by public views.
 */
async function mirrorPlayoffBracket(
  cleanKey: string,
  bracketData: SingleEliminationBracket,
  nowIso: string
): Promise<{ drawError?: string }> {
  if (!supabase) return { drawError: "Supabase belum terhubung." };
  const catLabel = categoryLabel(cleanKey);

  const matches = [
    ...(bracketData.quarterfinals || []),
    ...(bracketData.semifinals || []),
    bracketData.bronzeMatch,
    bracketData.grandFinal,
  ].filter(Boolean);

  const rowsWithSchedule = matches.map((m) => ({
    id: m.id.includes(cleanKey) ? m.id : `${cleanKey}-${m.id}`,
    category: catLabel,
    round_name: m.roundName,
    team1_name: m.team1?.name || "TBD",
    team1_short: m.team1?.shortName || null,
    team1_score: m.team1?.score ?? 0,
    team2_name: m.team2?.name || "TBD",
    team2_short: m.team2?.shortName || null,
    team2_score: m.team2?.score ?? 0,
    race_to: m.raceTo || 2,
    status:
      m.team1?.isWinner || m.team2?.isWinner || m.status === "completed"
        ? "completed"
        : m.status || "upcoming",
    winner: m.team1?.isWinner ? m.team1.name : m.team2?.isWinner ? m.team2.name : null,
    table_number: m.tableNumber && m.tableNumber <= 5 ? m.tableNumber : null,
    predicted_date: m.predictedDate || null,
    predicted_day: m.predictedDay || null,
    predicted_time: m.predictedTime || m.time || null,
    predicted_play_at: m.predictedPlayAt || null,
  }));

  const syncPlayoffMatches = async () => {
    try {
      if (!supabase) return;
      const tasks: PromiseLike<unknown>[] = [];
      if (isTwoGroupCategory(cleanKey)) {
        tasks.push(
          supabase
            .from("playoff_matches")
            .delete()
            .eq("category", catLabel)
            .ilike("round_name", "%Quarterfinal%")
            .then(() => null, () => null)
        );
      }
      tasks.push(
        supabase
          .from("playoff_matches")
          .upsert(rowsWithSchedule, { onConflict: "id" })
          .then(async ({ error: pmErr }) => {
            if (pmErr && supabase) {
              const baseRows = rowsWithSchedule.map(
                // eslint-disable-next-line @typescript-eslint/no-unused-vars
                ({ table_number, predicted_date, predicted_day, predicted_time, predicted_play_at, ...rest }) => rest
              );
              await supabase.from("playoff_matches").upsert(baseRows, { onConflict: "id" });
            }
          }, () => null)
      );
      await Promise.all(tasks);
    } catch (e) {
      console.warn("Could not mirror to playoff_matches table:", e);
    }
  };

  const [drawRes] = await Promise.all([
    supabase.from("tournament_draws").upsert({
      category: `playoff-${cleanKey}`,
      groups_data: bracketData,
      updated_at: nowIso,
    }),
    syncPlayoffMatches(),
  ]);
  return { drawError: drawRes.error?.message };
}

/**
 * Save / Update Playoffs Bracket Data to Supabase (full overwrite — used for manual
 * "save whole bracket" and resets). Concurrent-safe edits go through mutatePlayoffBracket.
 */
export async function savePlayoffsData(
  categoryKey: string,
  bracketData: SingleEliminationBracket
): Promise<{ success: boolean; message: string }> {
  if (!isSupabaseConfigured() || !supabase) {
    return { success: false, message: "Database Supabase belum terhubung." };
  }

  const cleanKey = categoryKey.toLowerCase().trim();

  try {
    const nowIso = new Date().toISOString();
    const [playRes, mirrorRes] = await Promise.all([
      supabase
        .from("tournament_playoffs")
        .upsert({
          category: cleanKey,
          bracket_data: bracketData,
          updated_at: nowIso,
        })
        .then((r) => r, () => ({ error: { message: "unavailable" } })),
      mirrorPlayoffBracket(cleanKey, bracketData, nowIso),
    ]);

    if (playRes?.error && mirrorRes.drawError) {
      return { success: false, message: `Gagal menyimpan ke server: ${mirrorRes.drawError}` };
    }

    return {
      success: true,
      message: `Bagan Playoff kategori ${categoryKey} berhasil disimpan dan dipublikasikan live!`,
    };
  } catch (err: unknown) {
    return { success: false, message: err instanceof Error ? err.message : "Terjadi kesalahan internal." };
  }
}

const MAX_WRITE_ATTEMPTS = 5;

type BracketMutation =
  | { ok: true; bracket: SingleEliminationBracket }
  | { ok: false; message: string };

/**
 * Optimistic-locked read-modify-write on one category's bracket in tournament_playoffs.
 * Reads the stored bracket + its `updated_at`, syncs qualified teams from the latest
 * group data, applies `mutate`, and only writes if nobody else saved in between
 * (otherwise re-reads and re-applies).
 */
async function mutatePlayoffBracket(
  cleanKey: string,
  mutate: (bracket: SingleEliminationBracket) => BracketMutation
): Promise<BracketMutation> {
  if (!isSupabaseConfigured() || !supabase) {
    return { ok: false, message: "Database Supabase belum terhubung." };
  }

  for (let attempt = 0; attempt < MAX_WRITE_ATTEMPTS; attempt++) {
    const [playRes, groupRes] = await Promise.all([
      supabase
        .from("tournament_playoffs")
        .select("bracket_data, updated_at")
        .eq("category", cleanKey)
        .maybeSingle(),
      supabase.from("tournament_draws").select("groups_data").eq("category", cleanKey).maybeSingle(),
    ]);
    if (playRes.error) return { ok: false, message: `Gagal membaca bagan playoff: ${playRes.error.message}` };

    const row = playRes.data;
    let stored = row?.bracket_data as SingleEliminationBracket | undefined;
    if (!stored) {
      // No primary row yet: fall back to the legacy mirror, then to the default template
      const { data: legacy } = await supabase
        .from("tournament_draws")
        .select("groups_data")
        .eq("category", `playoff-${cleanKey}`)
        .maybeSingle();
      stored =
        (legacy?.groups_data as SingleEliminationBracket | undefined) ||
        applyPlayoffSchedulePredictions(LIQUIPEDIA_PLAYOFFS_DATA)[cleanKey] ||
        LIQUIPEDIA_PLAYOFFS_DATA["ganda-putra"];
    }

    const groups = Array.isArray(groupRes.data?.groups_data)
      ? (groupRes.data.groups_data as GroupStageData[])
      : [];
    const base = normalizeAndSyncBracket(cleanKey, JSON.parse(JSON.stringify(stored)), groups);

    const result = mutate(base);
    if (!result.ok) return result;

    const nowIso = new Date().toISOString();
    let landed = false;
    if (row) {
      let query = supabase
        .from("tournament_playoffs")
        .update({ bracket_data: result.bracket, updated_at: nowIso })
        .eq("category", cleanKey);
      query = row.updated_at === null ? query.is("updated_at", null) : query.eq("updated_at", row.updated_at);
      const { data: written, error } = await query.select("category");
      if (error) return { ok: false, message: `Gagal menyimpan ke server: ${error.message}` };
      landed = !!written && written.length > 0;
    } else {
      const { error } = await supabase
        .from("tournament_playoffs")
        .insert({ category: cleanKey, bracket_data: result.bracket, updated_at: nowIso });
      if (error && error.code !== "23505") {
        return { ok: false, message: `Gagal menyimpan ke server: ${error.message}` };
      }
      landed = !error; // 23505 = another admin inserted first → retry on top of theirs
    }

    if (landed) {
      await mirrorPlayoffBracket(cleanKey, result.bracket, nowIso);
      return result;
    }
  }

  return {
    ok: false,
    message: "Server sedang sibuk menerima simpanan dari admin lain. Coba simpan lagi.",
  };
}

/**
 * Auto-populate Quarterfinal matches from Group Stage standings (1A vs 2B, 1C vs 2D, 1B vs 2A, 1D vs 2C)
 */
export async function populatePlayoffsFromGroupStage(
  categoryKey: string
): Promise<{ success: boolean; message: string; bracket?: SingleEliminationBracket }> {
  const cleanKey = categoryKey.toLowerCase().trim();
  // mutatePlayoffBracket already syncs qualified teams from the latest groups
  const res = await mutatePlayoffBracket(cleanKey, (bracket) => ({ ok: true, bracket }));
  if (!res.ok) return { success: false, message: res.message };

  return {
    success: true,
    message: isTwoGroupCategory(cleanKey)
      ? "Bagan Semifinal (4 Besar) berhasil otomatis diisi dari Juara & Runner-up Grup A dan B!"
      : "Bagan Perempat Final berhasil otomatis diisi dari tim-tim grup yang telah lolos!",
    bracket: res.bracket,
  };
}

/**
 * Update a single playoff match (from the attendance/score modal) on top of the
 * latest server bracket, auto-advancing the winner when decided.
 */
export async function updatePlayoffMatchNode(
  categoryKey: string,
  roundKey: PlayoffRoundKey,
  matchIndex: number,
  patch: {
    score1: number;
    score2: number;
    status: "upcoming" | "live" | "completed";
    tableNumber?: number;
  },
  /** Status the admin saw on screen; reject if another admin already moved this match on */
  expectedStatus?: "upcoming" | "live" | "completed"
): Promise<{ success: boolean; message: string; updatedBracket?: SingleEliminationBracket }> {
  const res = await mutatePlayoffBracket(categoryKey.toLowerCase().trim(), (bracket) => {
    const node = getPlayoffNode(bracket, roundKey, matchIndex);
    if (!node) return { ok: false, message: "Pertandingan playoff tidak ditemukan." };
    if (expectedStatus && node.status !== expectedStatus) {
      return { ok: false, message: stalePlayoffMessage(node.status) };
    }
    const decided = patch.status === "completed" && patch.score1 !== patch.score2;

    applyPlayoffNodePatch(bracket, {
      roundKey,
      matchIndex,
      fields: {
        team1Score: patch.score1,
        team2Score: patch.score2,
        status: patch.status,
        tableNumber: patch.tableNumber,
        winnerName: decided
          ? patch.score1 > patch.score2
            ? node.team1.name
            : node.team2.name
          : "",
      },
    });
    return { ok: true, bracket };
  });

  if (!res.ok) return { success: false, message: res.message };
  return {
    success: true,
    message: `Pertandingan playoff ${categoryKey} berhasil diperbarui live!`,
    updatedBracket: res.bracket,
  };
}

function stalePlayoffMessage(status: "upcoming" | "live" | "completed"): string {
  const label = status === "live" ? "sedang LIVE" : status === "completed" ? "sudah selesai" : "belum dimulai";
  return `Partai playoff ini ${label} — baru diubah admin lain. Data sudah dimuat ulang, cek lagi sebelum menyimpan.`;
}

/**
 * Upcoming → live for one playoff match; fails if another admin already started/finished it
 * or the table is used by another LIVE match in this bracket.
 */
export async function startPlayoffMatch(
  categoryKey: string,
  roundKey: PlayoffRoundKey,
  matchIndex: number,
  tableNumber: number
): Promise<{ success: boolean; message: string; updatedBracket?: SingleEliminationBracket }> {
  const res = await mutatePlayoffBracket(categoryKey.toLowerCase().trim(), (bracket) => {
    const node = getPlayoffNode(bracket, roundKey, matchIndex);
    if (!node) return { ok: false, message: "Pertandingan playoff tidak ditemukan." };
    if (node.status !== "upcoming") return { ok: false, message: stalePlayoffMessage(node.status) };
    const all = [...(bracket.quarterfinals || []), ...(bracket.semifinals || []), bracket.bronzeMatch, bracket.grandFinal];
    if (all.some((n) => n && n !== node && n.status === "live" && n.tableNumber === tableNumber)) {
      return { ok: false, message: `Meja ${tableNumber} sudah dipakai partai lain yang sedang LIVE.` };
    }
    applyPlayoffNodePatch(bracket, { roundKey, matchIndex, fields: { status: "live", tableNumber } });
    return { ok: true, bracket };
  });

  if (!res.ok) return { success: false, message: res.message };
  return { success: true, message: `Partai playoff dimulai di Meja ${tableNumber}.`, updatedBracket: res.bracket };
}

/**
 * Apply field-level playoff patches onto the latest server snapshot.
 */
export async function patchPlayoffMatches(
  categoryKey: string,
  patches: PlayoffNodePatch[]
): Promise<{
  success: boolean;
  message: string;
  updatedBracket?: SingleEliminationBracket;
  conflicts?: { roundKey: PlayoffRoundKey; matchIndex: number; label: string }[];
}> {
  let conflicts: { roundKey: PlayoffRoundKey; matchIndex: number; label: string }[] = [];
  const res = await mutatePlayoffBracket(categoryKey.toLowerCase().trim(), (bracket) => {
    conflicts = []; // recomputed on every optimistic-lock retry
    for (const p of patches) {
      const node = getPlayoffNode(bracket, p.roundKey, p.matchIndex);
      if (node && p.baseUpdatedAt !== undefined && (node.updated_at ?? "") !== p.baseUpdatedAt) {
        const label = node.status === "live" ? "sedang LIVE" : node.status === "completed" ? "sudah selesai" : "diubah";
        conflicts.push({
          roundKey: p.roundKey,
          matchIndex: p.matchIndex,
          label: `${node.team1.name} vs ${node.team2.name} — sekarang ${label} (${node.team1.score}-${node.team2.score})`,
        });
        continue;
      }
      applyPlayoffNodePatch(bracket, p);
    }
    return { ok: true, bracket };
  });

  if (!res.ok) return { success: false, message: res.message };
  return {
    success: true,
    message: conflicts.length
      ? `Sebagian disimpan. ${conflicts.length} partai playoff dilewati karena sudah diubah admin lain.`
      : `Bagan Playoff kategori ${categoryKey} berhasil digabungkan dan dipublikasikan live!`,
    updatedBracket: res.bracket,
    conflicts,
  };
}
