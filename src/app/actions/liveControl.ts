"use server";

import { supabase, isSupabaseConfigured } from "@/lib/supabase";
import { evaluateTournamentAttendance, getTodayWIBDateISO } from "@/lib/attendance-engine";
import type { GroupStageData, SingleEliminationBracket } from "@/types/tournament";
import type { PlayoffRoundKey } from "@/lib/playoff-patch";
import { getGroupStageDraws, startGroupMatch } from "./groupStage";
import { getPlayoffsData, startPlayoffMatch } from "./playoffs";

/**
 * Short-lived reservations so two admins can't start two matches on the same table / with the
 * same player at the same moment — even across categories, whose data live in different rows.
 * Stored as an object in tournament_draws (getGroupStageDraws ignores non-array rows).
 */
const CLAIMS_KEY = "live-start-claims";
const CLAIM_TTL_MS = 30_000;
const MAX_ATTEMPTS = 5;

type Claim = { table: number; players: string[]; label: string; at: string };
type Claims = Record<string, Claim>; // match uid -> claim

export interface StartMatchInput {
  uid: string;
  category: string;
  stage: "group" | "playoff";
  groupId: string; // group id, or playoff round key
  groupIndex: number; // playoff match index
  matchId: string;
  table: number;
}

export interface StartMatchResult {
  success: boolean;
  message: string;
  updatedGroups?: GroupStageData[];
  updatedBracket?: SingleEliminationBracket;
}

async function readClaims(): Promise<{ claims: Claims; version: string | null; exists: boolean }> {
  const { data } = await supabase!
    .from("tournament_draws")
    .select("groups_data, updated_at")
    .eq("category", CLAIMS_KEY)
    .maybeSingle();
  const claims = (data?.groups_data as { claims?: Claims } | null)?.claims ?? {};
  return { claims, version: data?.updated_at ?? null, exists: !!data };
}

/** Conditional write of the claims row; false = someone else wrote it first (caller retries). */
async function writeClaims(claims: Claims, version: string | null, exists: boolean): Promise<boolean> {
  const row = { groups_data: { claims }, updated_at: new Date().toISOString() };
  if (!exists) {
    const { error } = await supabase!.from("tournament_draws").insert({ category: CLAIMS_KEY, ...row });
    return !error;
  }
  let q = supabase!.from("tournament_draws").update(row).eq("category", CLAIMS_KEY);
  q = version === null ? q.is("updated_at", null) : q.eq("updated_at", version);
  const { data } = await q.select("category");
  return !!data && data.length > 0;
}

async function releaseClaim(uid: string) {
  for (let i = 0; i < MAX_ATTEMPTS; i++) {
    const { claims, version, exists } = await readClaims();
    if (!claims[uid]) return;
    delete claims[uid];
    if (await writeClaims(claims, version, exists)) return;
  }
  // ponytail: if release keeps losing races the claim simply expires after CLAIM_TTL_MS
}

/**
 * Upcoming → LIVE, safe against other admins:
 * 1. reserve table + players in the global claims row (optimistic lock), checking fresh data that
 *    the match is still upcoming & eligible, the table is free and no player is LIVE elsewhere
 * 2. flip the match to LIVE inside its category row (its own optimistic lock re-checks status/table)
 * 3. release the reservation
 */
export async function startMatchLive(input: StartMatchInput): Promise<StartMatchResult> {
  if (!isSupabaseConfigured() || !supabase) {
    return { success: false, message: "Koneksi Supabase belum terkonfigurasi." };
  }
  const { uid, table } = input;

  let reserved = false;
  for (let attempt = 0; attempt < MAX_ATTEMPTS && !reserved; attempt++) {
    const [{ claims, version, exists }, { draws }, { playoffs }] = await Promise.all([
      readClaims(),
      getGroupStageDraws(),
      getPlayoffsData(),
    ]);
    const ev = evaluateTournamentAttendance({
      allGroupsData: draws,
      allPlayoffsData: playoffs,
      checkedInKeys: new Set(),
      phoneDirectory: {},
      todayISO: getTodayWIBDateISO(),
    });

    const target = ev.allUpcomingMatches.find((m) => m.uid === uid);
    if (!target) {
      const live = ev.liveMatches.find((m) => m.uid === uid);
      return {
        success: false,
        message: live
          ? `Partai ini sudah LIVE di Meja ${live.table ?? "?"} — baru dimulai admin lain.`
          : "Partai ini sudah selesai atau belum bisa dimulai — baru diubah admin lain. Data sudah dimuat ulang.",
      };
    }

    const label = `${target.team1Name} vs ${target.team2Name}`;
    const players = [...target.team1Players, ...target.team2Players];
    const playerKeys = players.map((p) => p.athleteKey);
    const nameOf = (key: string) => players.find((p) => p.athleteKey === key)?.displayName ?? key;

    const onTable = ev.liveMatches.find((m) => m.table === table);
    if (onTable) {
      return { success: false, message: `Meja ${table} masih dipakai: ${onTable.team1Name} vs ${onTable.team2Name} (LIVE).` };
    }
    for (const m of ev.liveMatches) {
      const busy = [...m.team1Players, ...m.team2Players].find((p) => playerKeys.includes(p.athleteKey));
      if (busy) return { success: false, message: `${busy.displayName} sedang main di Meja ${m.table ?? "?"}.` };
    }

    const now = Date.now();
    for (const [k, c] of Object.entries(claims)) {
      if (now - Date.parse(c.at) > CLAIM_TTL_MS) delete claims[k]; // expired reservation
    }
    if (claims[uid]) {
      return { success: false, message: `Partai ini sedang dipanggil admin lain ke Meja ${claims[uid].table}.` };
    }
    for (const c of Object.values(claims)) {
      if (c.table === table) {
        return { success: false, message: `Meja ${table} sedang dipanggil admin lain untuk ${c.label}.` };
      }
      const shared = c.players.find((k) => playerKeys.includes(k));
      if (shared) {
        return { success: false, message: `${nameOf(shared)} sedang dipanggil admin lain untuk ${c.label}.` };
      }
    }

    claims[uid] = { table, players: playerKeys, label, at: new Date().toISOString() };
    reserved = await writeClaims(claims, version, exists);
  }
  if (!reserved) {
    return { success: false, message: "Banyak admin memanggil partai bersamaan. Coba lagi sebentar." };
  }

  try {
    if (input.stage === "group") {
      const res = await startGroupMatch(input.category, input.groupId, input.matchId, table);
      return { success: res.success, message: res.message, updatedGroups: res.updatedGroups };
    }
    const res = await startPlayoffMatch(input.category, input.groupId as PlayoffRoundKey, input.groupIndex, table);
    return { success: res.success, message: res.message, updatedBracket: res.updatedBracket };
  } finally {
    await releaseClaim(uid);
  }
}
