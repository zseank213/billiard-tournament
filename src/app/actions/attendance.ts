"use server";

import { supabase, isSupabaseConfigured } from "@/lib/supabase";

export interface AttendanceRecord {
  athleteKey: string;
  athleteName: string;
  bidangName: string;
  checkedIn: boolean;
  checkedInAt: string | null;
}

const ATTENDANCE_DRAW_PREFIX = "attendance-";

function normalizeNameKey(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, " ");
}

/**
 * Load attendance records for a specific date (YYYY-MM-DD).
 * Uses `participant_attendance` table when available, and automatically falls back
 * to `tournament_draws` (category = `attendance-YYYY-MM-DD`) so it works immediately
 * without requiring a manual SQL migration.
 */
export async function getAttendanceByDate(dateISO: string): Promise<{
  records: Record<string, AttendanceRecord>;
  isLiveSupabase: boolean;
  storageSource: "table" | "draws_fallback" | "none";
}> {
  if (!isSupabaseConfigured() || !supabase) {
    return { records: {}, isLiveSupabase: false, storageSource: "none" };
  }

  const cleanDate = dateISO.trim();

  // 1. Try dedicated participant_attendance table first
  try {
    const { data, error } = await supabase
      .from("participant_attendance")
      .select("athlete_key, athlete_name, bidang_name, checked_in, checked_in_at")
      .eq("attendance_date", cleanDate);

    if (!error && data) {
      const records: Record<string, AttendanceRecord> = {};
      for (const row of data) {
        if (row.athlete_key) {
          records[row.athlete_key] = {
            athleteKey: row.athlete_key,
            athleteName: row.athlete_name || row.athlete_key,
            bidangName: row.bidang_name || "",
            checkedIn: Boolean(row.checked_in),
            checkedInAt: row.checked_in_at || null,
          };
        }
      }
      return { records, isLiveSupabase: true, storageSource: "table" };
    }
  } catch {
    // Table may not exist yet — fall through to tournament_draws fallback
  }

  // 2. Fallback: read from tournament_draws with key `attendance-YYYY-MM-DD`
  try {
    const { data, error } = await supabase
      .from("tournament_draws")
      .select("groups_data")
      .eq("category", `${ATTENDANCE_DRAW_PREFIX}${cleanDate}`)
      .maybeSingle();

    if (!error && data && data.groups_data && typeof data.groups_data === "object") {
      const raw = data.groups_data as Record<string, AttendanceRecord>;
      return { records: raw, isLiveSupabase: true, storageSource: "draws_fallback" };
    }
  } catch (err) {
    console.warn("Failed reading attendance from tournament_draws fallback:", err);
  }

  return { records: {}, isLiveSupabase: true, storageSource: "draws_fallback" };
}

/**
 * Persist full attendance map for a given date (YYYY-MM-DD).
 * Writes to `participant_attendance` if it exists, and always mirrors/falls back
 * to `tournament_draws` (`attendance-YYYY-MM-DD`) for zero-downtime live sync.
 */
export async function saveAttendanceByDate(
  dateISO: string,
  records: Record<string, AttendanceRecord>
): Promise<{ success: boolean; message: string }> {
  if (!isSupabaseConfigured() || !supabase) {
    return { success: false, message: "Koneksi Supabase belum terkonfigurasi." };
  }

  const cleanDate = dateISO.trim();
  const nowIso = new Date().toISOString();

  // Keep only checked-in entries in compact payload (or full map)
  const checkedInEntries = Object.values(records).filter((r) => r.checkedIn);
  const compactMap: Record<string, AttendanceRecord> = {};
  for (const r of checkedInEntries) {
    compactMap[r.athleteKey] = r;
  }

  let savedToTable = false;

  // 1. Try syncing to dedicated participant_attendance table
  try {
    const { error: delErr } = await supabase
      .from("participant_attendance")
      .delete()
      .eq("attendance_date", cleanDate);

    if (!delErr) {
      if (checkedInEntries.length > 0) {
        const rows = checkedInEntries.map((r) => ({
          attendance_date: cleanDate,
          athlete_key: r.athleteKey,
          athlete_name: r.athleteName,
          bidang_name: r.bidangName || "",
          checked_in: true,
          checked_in_at: r.checkedInAt || nowIso,
          updated_at: nowIso,
        }));
        const { error: insErr } = await supabase.from("participant_attendance").insert(rows);
        if (!insErr) {
          savedToTable = true;
        }
      } else {
        savedToTable = true;
      }
    }
  } catch {
    // Table not created yet — fallback handles persistence
  }

  // 2. Always persist to tournament_draws fallback so zero-migration setups work seamlessly
  try {
    const { error: drawErr } = await supabase.from("tournament_draws").upsert({
      category: `${ATTENDANCE_DRAW_PREFIX}${cleanDate}`,
      groups_data: compactMap,
      updated_at: nowIso,
    });

    if (drawErr && !savedToTable) {
      return {
        success: false,
        message: `Gagal menyimpan presensi ke server: ${drawErr.message}`,
      };
    }

    return {
      success: true,
      message: `Presensi (${checkedInEntries.length} peserta hadir) tersimpan live!`,
    };
  } catch (err: unknown) {
    if (savedToTable) {
      return {
        success: true,
        message: `Presensi (${checkedInEntries.length} peserta hadir) tersimpan live!`,
      };
    }
    const msg = err instanceof Error ? err.message : "Terjadi kesalahan saat menyimpan presensi.";
    return { success: false, message: msg };
  }
}

/**
 * Fetch normalized athlete name -> WhatsApp phone number map from registrations table
 * so admin can 1-click WhatsApp a missing player when a match is almost ready.
 */
export async function getAthletePhoneDirectory(): Promise<Record<string, string>> {
  if (!isSupabaseConfigured() || !supabase) {
    return {};
  }

  const phoneMap: Record<string, string> = {};

  try {
    const { data, error } = await supabase.from("registrations").select("*");
    if (error || !data) return phoneMap;

    const addPair = (name?: string | null, phone?: string | null) => {
      if (!name || !phone) return;
      const key = normalizeNameKey(name);
      const cleanPhone = String(phone).replace(/[^\d+]/g, "");
      if (key && cleanPhone && !phoneMap[key]) {
        phoneMap[key] = cleanPhone;
      }
    };

    for (const row of data) {
      // New normalized schema
      addPair(row.player1_name, row.player1_phone);
      addPair(row.player2_name, row.player2_phone);
      // Legacy schema columns
      addPair(row.ganda_tim1_player1, row.ganda_tim1_player1_phone);
      addPair(row.ganda_tim1_player2, row.ganda_tim1_player2_phone);
      addPair(row.ganda_tim2_player1, row.ganda_tim2_player1_phone);
      addPair(row.ganda_tim2_player2, row.ganda_tim2_player2_phone);
      addPair(row.single_putra_player, row.single_putra_phone);
      addPair(row.single_putri_player, row.single_putri_phone);
    }
  } catch (err) {
    console.warn("Failed fetching athlete phone directory:", err);
  }

  return phoneMap;
}

const ARENA_SETTINGS_KEY = "arena-settings";
const DEFAULT_ACTIVE_TABLES = [1, 2, 3, 4, 5];

export interface ArenaSettings {
  activeTables: number[];
  enableTable6?: boolean;
}

function normalizeActiveTables(raw?: Partial<ArenaSettings> | null): number[] {
  if (raw && Array.isArray(raw.activeTables)) {
    const valid = Array.from(
      new Set(
        raw.activeTables
          .map((n) => Number(n))
          .filter((n) => Number.isInteger(n) && n >= 1 && n <= 6)
      )
    ).sort((a, b) => a - b);
    return valid;
  }
  if (raw && typeof raw.enableTable6 === "boolean") {
    return raw.enableTable6 ? [1, 2, 3, 4, 5, 6] : [...DEFAULT_ACTIVE_TABLES];
  }
  return [...DEFAULT_ACTIVE_TABLES];
}

/**
 * Load shared arena settings (which tables 1..6 are currently open) from Supabase
 * so admin dashboard and /live-board projector stay in sync automatically.
 */
export async function getArenaSettings(): Promise<ArenaSettings> {
  if (!isSupabaseConfigured() || !supabase) {
    return { activeTables: [...DEFAULT_ACTIVE_TABLES], enableTable6: false };
  }

  try {
    const { data, error } = await supabase
      .from("tournament_draws")
      .select("groups_data")
      .eq("category", ARENA_SETTINGS_KEY)
      .maybeSingle();

    if (!error && data?.groups_data && typeof data.groups_data === "object") {
      const raw = data.groups_data as Partial<ArenaSettings>;
      const activeTables = normalizeActiveTables(raw);
      return {
        activeTables,
        enableTable6: activeTables.includes(6),
      };
    }
  } catch (err) {
    console.warn("Failed reading arena settings:", err);
  }

  return { activeTables: [...DEFAULT_ACTIVE_TABLES], enableTable6: false };
}

/**
 * Persist shared arena settings to Supabase (triggers Realtime on tournament_draws).
 */
export async function saveArenaSettings(
  settings: ArenaSettings
): Promise<{ success: boolean; message?: string }> {
  if (!isSupabaseConfigured() || !supabase) {
    return { success: false, message: "Koneksi Supabase belum terkonfigurasi." };
  }

  const activeTables = normalizeActiveTables(settings);

  try {
    const { error } = await supabase.from("tournament_draws").upsert({
      category: ARENA_SETTINGS_KEY,
      groups_data: {
        activeTables,
        enableTable6: activeTables.includes(6),
      },
      updated_at: new Date().toISOString(),
    });

    if (error) {
      return { success: false, message: error.message };
    }
    return { success: true };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Gagal menyimpan pengaturan arena.";
    return { success: false, message: msg };
  }
}

const WAITING_LIST_PREFIX = "waiting-list-";

/**
 * Load ordered Waiting List match UIDs for a given date (YYYY-MM-DD).
 * Stored as an object `{ items, updatedAt }` in `tournament_draws` so `getGroupStageDraws()`
 * (which checks `Array.isArray(row.groups_data)`) safely ignores it.
 */
export async function getWaitingListByDate(dateISO: string): Promise<string[]> {
  if (!isSupabaseConfigured() || !supabase || !dateISO) {
    return [];
  }

  const cleanDate = dateISO.trim();
  try {
    const { data, error } = await supabase
      .from("tournament_draws")
      .select("groups_data")
      .eq("category", `${WAITING_LIST_PREFIX}${cleanDate}`)
      .maybeSingle();

    if (!error && data?.groups_data && typeof data.groups_data === "object" && !Array.isArray(data.groups_data)) {
      const raw = (data.groups_data as { items?: unknown }).items;
      if (Array.isArray(raw)) {
        const seen = new Set<string>();
        const result: string[] = [];
        for (const item of raw) {
          if (typeof item === "string" && item.trim() && !seen.has(item)) {
            seen.add(item);
            result.push(item);
          }
        }
        return result;
      }
    }
  } catch (err) {
    console.warn("Failed reading waiting list:", err);
  }

  return [];
}

/**
 * Persist ordered Waiting List match UIDs for a given date (YYYY-MM-DD).
 */
export async function saveWaitingListByDate(
  dateISO: string,
  matchUids: string[]
): Promise<{ success: boolean; message?: string }> {
  if (!isSupabaseConfigured() || !supabase || !dateISO) {
    return { success: false, message: "Koneksi Supabase belum terkonfigurasi." };
  }

  const cleanDate = dateISO.trim();
  const seen = new Set<string>();
  const uniqueUids: string[] = [];
  for (const uid of matchUids) {
    if (typeof uid === "string" && uid.trim() && !seen.has(uid)) {
      seen.add(uid);
      uniqueUids.push(uid);
    }
  }

  try {
    const { error } = await supabase.from("tournament_draws").upsert({
      category: `${WAITING_LIST_PREFIX}${cleanDate}`,
      groups_data: {
        items: uniqueUids,
        updatedAt: new Date().toISOString(),
      },
      updated_at: new Date().toISOString(),
    });

    if (error) {
      return { success: false, message: error.message };
    }
    return { success: true };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Gagal menyimpan waiting list.";
    return { success: false, message: msg };
  }
}
