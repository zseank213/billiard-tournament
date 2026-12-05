"use client";

import React, { useState, useEffect, useMemo, useRef, useCallback } from "react";
import Link from "next/link";
import {
  UserCheck,
  Search,
  RefreshCw,
  Check,
  X,
  Lock,
  Unlock,
  Eye,
  EyeOff,
  LogOut,
  RotateCcw,
  AlertCircle,
  ChevronDown,
  ChevronUp,
  LayoutDashboard,
  CheckCircle2,
} from "lucide-react";
import { GroupStageData, SingleEliminationBracket } from "@/types/tournament";
import { getGroupStageDraws } from "@/app/actions/groupStage";
import { getPlayoffsData } from "@/app/actions/playoffs";
import {
  AttendanceRecord,
  getAttendanceByDate,
  saveAttendanceByDate,
} from "@/app/actions/attendance";
import { supabase, isSupabaseConfigured } from "@/lib/supabase";
import {
  AthleteProfile,
  CATEGORY_META,
  evaluateTournamentAttendance,
  getTodayWIBDateISO,
} from "@/lib/attendance-engine";

const ADMIN_PASSWORD = "@TIBilliardCup2026";
const AUTH_STORAGE_KEY = "ti_billiard_admin_session_auth_v1";

export const MobilePresensiView: React.FC = () => {
  // Auth state (shares daily WIB session with /dashboard)
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(false);
  const [passwordInput, setPasswordInput] = useState<string>("");
  const [showPassword, setShowPassword] = useState<boolean>(false);
  const [authError, setAuthError] = useState<string>("");

  // Data state (initialized on client to satisfy Next.js 16 Cache Components prerender)
  const [selectedDate, setSelectedDate] = useState<string>("");
  const [allGroupsData, setAllGroupsData] = useState<Record<string, GroupStageData[]>>({});
  const [allPlayoffsData, setAllPlayoffsData] = useState<Record<string, SingleEliminationBracket>>(
    {}
  );
  const [attendanceRecords, setAttendanceRecords] = useState<Record<string, AttendanceRecord>>({});
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [syncError, setSyncError] = useState<string | null>(null);

  // Mobile filters
  const [search, setSearch] = useState<string>("");
  const [presenceFilter, setPresenceFilter] = useState<"all" | "absent" | "present">("all");
  const [groupMode, setGroupMode] = useState<"schedule" | "bidang">("schedule");
  const [selectedBidang, setSelectedBidang] = useState<string>("ALL");
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});

  // Confirm all absent modal
  const [showConfirmAllAbsent, setShowConfirmAllAbsent] = useState<boolean>(false);
  const [isResetting, setIsResetting] = useState<boolean>(false);

  // Toast feedback
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isLocalMutatingRef = useRef<boolean>(false);

  const flashToast = (msg: string) => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setToastMsg(msg);
    toastTimerRef.current = setTimeout(() => setToastMsg(null), 2200);
  };

  // Initialize WIB date on client only (avoids Next.js 16 prerender new Date() error)
  useEffect(() => {
    const timer = setTimeout(() => {
      setSelectedDate(getTodayWIBDateISO());
    }, 0);
    return () => clearTimeout(timer);
  }, []);

  // Restore daily session (valid until 00:00 WIB)
  useEffect(() => {
    if (typeof window === "undefined") return;
    const timer = setTimeout(() => {
      try {
        const raw = localStorage.getItem(AUTH_STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as { date?: string };
          if (parsed?.date === getTodayWIBDateISO()) {
            setIsAuthenticated(true);
          } else {
            localStorage.removeItem(AUTH_STORAGE_KEY);
          }
        }
      } catch {
        localStorage.removeItem(AUTH_STORAGE_KEY);
      }
    }, 0);
    return () => clearTimeout(timer);
  }, []);

  // Auto-expire past 00:00 WIB
  useEffect(() => {
    if (!isAuthenticated || typeof window === "undefined") return;
    const timer = setInterval(() => {
      try {
        const raw = localStorage.getItem(AUTH_STORAGE_KEY);
        const parsed = raw ? (JSON.parse(raw) as { date?: string }) : null;
        if (!parsed?.date || parsed.date !== getTodayWIBDateISO()) {
          localStorage.removeItem(AUTH_STORAGE_KEY);
          setIsAuthenticated(false);
        }
      } catch {
        setIsAuthenticated(false);
      }
    }, 60_000);
    return () => clearInterval(timer);
  }, [isAuthenticated]);

  const handleLogin = (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError("");
    if (passwordInput === ADMIN_PASSWORD) {
      setIsAuthenticated(true);
      setPasswordInput("");
      try {
        localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify({ date: getTodayWIBDateISO() }));
      } catch {}
    } else {
      setAuthError("Password akses salah. Hubungi Panitia TI.");
    }
  };

  const handleLogout = () => {
    setIsAuthenticated(false);
    setPasswordInput("");
    try {
      localStorage.removeItem(AUTH_STORAGE_KEY);
      sessionStorage.removeItem(AUTH_STORAGE_KEY);
    } catch {}
  };

  const fetchAllData = useCallback(
    async (manual = false) => {
      if (!selectedDate) return;
      if (manual) setIsRefreshing(true);
      try {
        const [groupRes, playoffRes, attRes] = await Promise.all([
          getGroupStageDraws(),
          getPlayoffsData(),
          getAttendanceByDate(selectedDate),
        ]);
        if (groupRes.draws) setAllGroupsData(groupRes.draws);
        if (playoffRes.playoffs) setAllPlayoffsData(playoffRes.playoffs);
        if (!isLocalMutatingRef.current) {
          setAttendanceRecords(attRes.records || {});
        }
        setSyncError(null);
      } catch {
        setSyncError("Gagal memuat data terbaru. Periksa koneksi internet.");
      } finally {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    },
    [selectedDate]
  );

  // Initial fetch + Supabase Realtime sync across devices
  useEffect(() => {
    if (!isAuthenticated || !selectedDate) return;
    const initTimer = setTimeout(() => {
      void fetchAllData(false);
    }, 0);

    let channel: ReturnType<NonNullable<typeof supabase>["channel"]> | null = null;
    if (isSupabaseConfigured() && supabase) {
      channel = supabase
        .channel("mobile-presensi-sync")
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "tournament_draws" },
          () => {
            if (!isLocalMutatingRef.current) void fetchAllData(false);
          }
        )
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "participant_attendance" },
          () => {
            if (!isLocalMutatingRef.current) void fetchAllData(false);
          }
        )
        .subscribe();
    }

    return () => {
      clearTimeout(initTimer);
      if (channel && supabase) {
        supabase.removeChannel(channel);
      }
    };
  }, [isAuthenticated, selectedDate, fetchAllData]);

  const schedulePersist = (nextRecords: Record<string, AttendanceRecord>) => {
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    isLocalMutatingRef.current = true;
    setIsSyncing(true);
    saveTimerRef.current = setTimeout(async () => {
      const res = await saveAttendanceByDate(selectedDate, nextRecords);
      setIsSyncing(false);
      setTimeout(() => {
        isLocalMutatingRef.current = false;
      }, 400);
      if (!res.success) {
        setSyncError(res.message);
      } else {
        setSyncError(null);
      }
    }, 300);
  };

  const checkedInKeys = useMemo(() => {
    const s = new Set<string>();
    Object.values(attendanceRecords).forEach((r) => {
      if (r.checkedIn) s.add(r.athleteKey);
    });
    return s;
  }, [attendanceRecords]);

  const evaluation = useMemo(() => {
    return evaluateTournamentAttendance({
      allGroupsData,
      allPlayoffsData,
      checkedInKeys,
      phoneDirectory: {},
      todayISO: selectedDate,
    });
  }, [allGroupsData, allPlayoffsData, checkedInKeys, selectedDate]);

  const { athletes, allUpcomingMatches, bidangList } = evaluation;
  const readyCount = useMemo(
    () => allUpcomingMatches.filter((m) => m.readiness === "ready").length,
    [allUpcomingMatches]
  );
  const absentCount = Math.max(0, athletes.length - checkedInKeys.size);

  const toggleAthlete = (athlete: AthleteProfile) => {
    const currentlyIn = Boolean(attendanceRecords[athlete.athleteKey]?.checkedIn);
    const nextRecords: Record<string, AttendanceRecord> = {
      ...attendanceRecords,
      [athlete.athleteKey]: {
        athleteKey: athlete.athleteKey,
        athleteName: athlete.displayName,
        bidangName: athlete.bidangName,
        checkedIn: !currentlyIn,
        checkedInAt: !currentlyIn ? new Date().toISOString() : null,
      },
    };
    setAttendanceRecords(nextRecords);
    schedulePersist(nextRecords);
    flashToast(!currentlyIn ? `${athlete.displayName} hadir` : `${athlete.displayName} dibatalkan`);
  };

  const toggleBidang = (bidangName: string, markPresent: boolean) => {
    const items = athletes.filter((a) => a.bidangName === bidangName);
    const nowIso = new Date().toISOString();
    const nextRecords: Record<string, AttendanceRecord> = { ...attendanceRecords };
    for (const a of items) {
      nextRecords[a.athleteKey] = {
        athleteKey: a.athleteKey,
        athleteName: a.displayName,
        bidangName: a.bidangName,
        checkedIn: markPresent,
        checkedInAt: markPresent ? nowIso : null,
      };
    }
    setAttendanceRecords(nextRecords);
    schedulePersist(nextRecords);
    flashToast(markPresent ? `${bidangName} hadir semua` : `${bidangName} dibatalkan`);
  };

  const executeMarkAllAbsent = async () => {
    setIsResetting(true);
    isLocalMutatingRef.current = true;
    setAttendanceRecords({});
    setIsSyncing(true);
    try {
      const res = await saveAttendanceByDate(selectedDate, {});
      if (res.success) {
        flashToast("Semua peserta ditandai tidak hadir");
      } else {
        setSyncError(res.message);
      }
    } finally {
      setIsSyncing(false);
      setIsResetting(false);
      setShowConfirmAllAbsent(false);
      setTimeout(() => {
        isLocalMutatingRef.current = false;
      }, 400);
    }
  };

  const groupedAthletes = useMemo(() => {
    const q = search.trim().toLowerCase();
    const filtered = athletes.filter((a) => {
      if (selectedBidang !== "ALL" && a.bidangName !== selectedBidang) return false;
      const isIn = checkedInKeys.has(a.athleteKey);
      if (presenceFilter === "present" && !isIn) return false;
      if (presenceFilter === "absent" && isIn) return false;
      if (q) {
        const hay = `${a.displayName} ${a.bidangName} ${a.teamLabels.join(" ")}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    type GroupBucket = {
      key: string;
      title: string;
      badge?: "today" | "overdue" | null;
      bidangName?: string;
      items: AthleteProfile[];
      presentCount: number;
    };

    if (groupMode === "bidang") {
      const map = new Map<string, AthleteProfile[]>();
      for (const a of filtered) {
        const list = map.get(a.bidangName) || [];
        list.push(a);
        map.set(a.bidangName, list);
      }
      return Array.from(map.keys())
        .sort((a, b) => a.localeCompare(b, "id"))
        .map((bidang): GroupBucket => {
          const items = map.get(bidang) || [];
          return {
            key: `bidang:${bidang}`,
            title: bidang,
            bidangName: bidang,
            items,
            presentCount: items.filter((i) => checkedInKeys.has(i.athleteKey)).length,
          };
        });
    }

    const map = new Map<string, GroupBucket>();
    for (const a of filtered) {
      const dateKey = a.nextMatchDate || "UNSCHEDULED";
      let grp = map.get(dateKey);
      if (!grp) {
        let title = "Selesai / Tanpa Jadwal";
        let badge: GroupBucket["badge"] = null;
        if (a.nextMatchDate) {
          title = a.nextMatchDayLabel
            ? a.nextMatchDayLabel.replace(/\s*2026\b/g, "").trim()
            : a.nextMatchDate;
          if (a.nextMatchDate === selectedDate) badge = "today";
          else if (a.nextMatchDate < selectedDate) badge = "overdue";
        }
        grp = { key: `sched:${dateKey}`, title, badge, items: [], presentCount: 0 };
        map.set(dateKey, grp);
      }
      grp.items.push(a);
      if (checkedInKeys.has(a.athleteKey)) grp.presentCount += 1;
    }
    return Array.from(map.values());
  }, [athletes, search, selectedBidang, presenceFilter, checkedInKeys, groupMode, selectedDate]);

  const formatTime = (iso: string | null | undefined) => {
    if (!iso) return "";
    try {
      return new Date(iso).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" });
    } catch {
      return "";
    }
  };

  // Password Gate (Mobile-first)
  if (!isAuthenticated) {
    return (
      <div className="fixed inset-0 z-[60] bg-[#faf8f5] flex items-center justify-center p-4 overflow-y-auto">
        <div className="w-full max-w-sm bg-white rounded-3xl border border-stone-200 shadow-xl overflow-hidden">
          <div className="bg-gradient-to-r from-[#d91b24] to-[#b91c1c] p-6 text-center text-white">
            <div className="w-12 h-12 rounded-2xl bg-white/15 border border-white/25 flex items-center justify-center mx-auto mb-3">
              <Lock className="w-6 h-6" />
            </div>
            <h1 className="text-lg font-black uppercase tracking-tight">Presensi Cepat Panitia</h1>
            <p className="text-xs text-red-100 mt-1">
              Login sekali berlaku sampai jam 00.00 WIB
            </p>
          </div>

          <form onSubmit={handleLogin} className="p-5 space-y-4">
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-stone-600 block">Password Panitia</label>
              <div className="relative">
                <input
                  type={showPassword ? "text" : "password"}
                  value={passwordInput}
                  onChange={(e) => setPasswordInput(e.target.value)}
                  placeholder="Masukkan password admin..."
                  className="w-full h-12 pl-4 pr-11 rounded-xl border border-stone-300 bg-stone-50 text-base font-semibold text-stone-900 focus:outline-none focus:ring-2 focus:ring-[#d91b24] focus:bg-white"
                  autoFocus
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 p-1.5 text-stone-400 hover:text-stone-700"
                  aria-label="Toggle password"
                >
                  {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                </button>
              </div>
              {authError && <p className="text-xs font-bold text-red-600">{authError}</p>}
            </div>

            <button
              type="submit"
              className="w-full h-12 rounded-xl bg-[#d91b24] hover:bg-[#b91c1c] active:scale-[0.99] text-white text-sm font-black uppercase tracking-wider flex items-center justify-center gap-2 transition-all"
            >
              <Unlock className="w-4 h-4" />
              <span>Buka Presensi</span>
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-[60] bg-[#f6f6f4] text-stone-900 flex flex-col">
      {/* Confirm Mark All Absent Modal */}
      {showConfirmAllAbsent && (
        <div className="fixed inset-0 z-[70] bg-stone-950/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-3 sm:p-4">
          <div className="bg-white rounded-3xl border border-stone-200 shadow-2xl w-full max-w-md p-5 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-2xl bg-red-50 border border-red-200 flex items-center justify-center text-red-600 shrink-0">
                <AlertCircle className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-black text-stone-900">
                  Tandai Semua Tidak Hadir?
                </h3>
                <p className="text-xs text-stone-600 mt-1 leading-relaxed">
                  <strong>{checkedInKeys.size} peserta</strong> yang sedang hadir pada{" "}
                  <strong className="font-mono">{selectedDate}</strong> akan diubah menjadi{" "}
                  <strong>Tidak Hadir</strong>.
                </p>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <button
                type="button"
                disabled={isResetting}
                onClick={() => setShowConfirmAllAbsent(false)}
                className="h-11 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-700 text-xs font-bold"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={isResetting}
                onClick={executeMarkAllAbsent}
                className="h-11 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-black flex items-center justify-center gap-1.5 disabled:opacity-50"
              >
                {isResetting ? (
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <RotateCcw className="w-3.5 h-3.5" />
                )}
                <span>Ya, Semua Belum</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Subtle Floating Toast */}
      {toastMsg && (
        <div className="fixed bottom-20 left-1/2 -translate-x-1/2 z-[65] pointer-events-none">
          <div className="px-4 py-2 rounded-full bg-stone-900/95 text-white text-xs font-bold shadow-lg flex items-center gap-1.5 whitespace-nowrap">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
            <span>{toastMsg}</span>
          </div>
        </div>
      )}

      {/* Top Sticky App Bar + Search + Filters */}
      <header className="bg-white border-b border-stone-200 shrink-0 shadow-2xs">
        <div className="max-w-lg mx-auto px-3.5 pt-3 pb-3 space-y-2.5">
          {/* Row 1: Title + Sync + Quick Actions */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <div className="w-8 h-8 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-700 shrink-0">
                <UserCheck className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <h1 className="text-sm font-black text-stone-900 truncate">Presensi Peserta</h1>
                  {isSyncing && (
                    <RefreshCw className="w-3 h-3 text-amber-600 animate-spin shrink-0" />
                  )}
                </div>
                <p className="text-[11px] font-semibold text-stone-500">
                  <strong className="text-emerald-700">{checkedInKeys.size}</strong>/{athletes.length}{" "}
                  hadir • <strong className="text-stone-800">{readyCount}</strong> partai siap
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => void fetchAllData(true)}
                disabled={isRefreshing}
                className="w-9 h-9 rounded-xl bg-stone-100 active:bg-stone-200 text-stone-700 flex items-center justify-center"
                title="Refresh"
                aria-label="Refresh"
              >
                <RefreshCw className={`w-4 h-4 ${isRefreshing ? "animate-spin" : ""}`} />
              </button>
              <Link
                href="/dashboard"
                className="w-9 h-9 rounded-xl bg-stone-100 active:bg-stone-200 text-stone-700 flex items-center justify-center"
                title="Buka Dashboard Lengkap"
                aria-label="Buka Dashboard Lengkap"
              >
                <LayoutDashboard className="w-4 h-4" />
              </Link>
              <button
                type="button"
                onClick={handleLogout}
                className="w-9 h-9 rounded-xl bg-stone-100 active:bg-red-50 text-stone-600 active:text-red-600 flex items-center justify-center"
                title="Logout"
                aria-label="Logout"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Row 2: Big Mobile Search Input (16px text prevents iOS Safari zoom) */}
          <div className="relative">
            <Search className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari nama peserta atau bidang..."
              className="w-full h-11 pl-10 pr-10 rounded-xl border border-stone-200 bg-stone-50 text-base font-medium text-stone-900 placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-[#d91b24] focus:bg-white"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch("")}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 w-7 h-7 rounded-lg bg-stone-200/80 text-stone-600 flex items-center justify-center"
                aria-label="Hapus pencarian"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          {/* Row 3: Status Filter Segmented Pills */}
          <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-stone-100 text-xs font-bold">
            {(
              [
                { key: "all", label: `Semua (${athletes.length})` },
                { key: "absent", label: `Belum (${absentCount})` },
                { key: "present", label: `Hadir (${checkedInKeys.size})` },
              ] as const
            ).map((opt) => (
              <button
                key={opt.key}
                type="button"
                onClick={() => setPresenceFilter(opt.key)}
                className={`py-2 rounded-lg transition-all ${
                  presenceFilter === opt.key
                    ? "bg-white text-stone-900 shadow-2xs font-black"
                    : "text-stone-500"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {/* Row 4: Bidang Filter + Group Mode Toggle */}
          <div className="flex items-center gap-2">
            <select
              value={selectedBidang}
              onChange={(e) => setSelectedBidang(e.target.value)}
              className="flex-1 min-w-0 h-9 px-2.5 rounded-xl border border-stone-200 bg-white text-xs font-bold text-stone-700 focus:outline-none focus:ring-2 focus:ring-[#d91b24]"
            >
              <option value="ALL">Semua Bidang ({bidangList.length})</option>
              {bidangList.map((b) => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
            </select>

            <div className="flex items-center bg-stone-100 p-0.5 rounded-xl text-[11px] font-bold shrink-0">
              <button
                type="button"
                onClick={() => setGroupMode("schedule")}
                className={`px-2.5 py-1.5 rounded-lg transition-all ${
                  groupMode === "schedule"
                    ? "bg-white text-stone-900 shadow-2xs font-black"
                    : "text-stone-500"
                }`}
              >
                Jadwal
              </button>
              <button
                type="button"
                onClick={() => setGroupMode("bidang")}
                className={`px-2.5 py-1.5 rounded-lg transition-all ${
                  groupMode === "bidang"
                    ? "bg-white text-stone-900 shadow-2xs font-black"
                    : "text-stone-500"
                }`}
              >
                Bidang
              </button>
            </div>
          </div>

          {syncError && (
            <div className="px-3 py-2 rounded-xl bg-red-50 border border-red-200 text-xs font-bold text-red-700 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span className="truncate">{syncError}</span>
            </div>
          )}
        </div>
      </header>

      {/* Scrollable Athlete Check-In List */}
      <main className="flex-1 overflow-y-auto overscroll-contain">
        <div className="max-w-lg mx-auto pb-24">
          {isLoading ? (
            <div className="p-10 text-center text-xs font-bold text-stone-400 space-y-2">
              <RefreshCw className="w-6 h-6 animate-spin mx-auto text-stone-400" />
              <p>Memuat daftar peserta...</p>
            </div>
          ) : groupedAthletes.length === 0 ? (
            <div className="p-10 text-center space-y-1">
              <p className="text-sm font-bold text-stone-600">Tidak ada peserta ditemukan</p>
              <p className="text-xs text-stone-400">Coba ubah kata kunci atau filter status.</p>
            </div>
          ) : (
            <div className="divide-y divide-stone-200/80">
              {groupedAthletes.map((grp) => {
                const isCollapsed = Boolean(collapsedGroups[grp.key]);
                const allIn = grp.presentCount === grp.items.length && grp.items.length > 0;
                return (
                  <section key={grp.key} className="bg-white">
                    {/* Sticky Section Header */}
                    <div className="px-3.5 py-2.5 bg-stone-100/95 backdrop-blur-xs sticky top-0 z-10 border-b border-stone-200/70 flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setCollapsedGroups((prev) => ({ ...prev, [grp.key]: !prev[grp.key] }))
                        }
                        className="flex items-center gap-1.5 min-w-0 text-left"
                      >
                        {isCollapsed ? (
                          <ChevronDown className="w-4 h-4 text-stone-400 shrink-0" />
                        ) : (
                          <ChevronUp className="w-4 h-4 text-stone-400 shrink-0" />
                        )}
                        <span className="text-xs font-black text-stone-800 truncate">
                          {grp.title}
                        </span>
                        {grp.badge === "today" && (
                          <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[9px] font-black uppercase shrink-0">
                            Hari Ini
                          </span>
                        )}
                        {grp.badge === "overdue" && (
                          <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[9px] font-black uppercase shrink-0">
                            Tertunda
                          </span>
                        )}
                        <span className="text-[11px] font-bold text-stone-500 shrink-0">
                          ({grp.presentCount}/{grp.items.length})
                        </span>
                      </button>

                      {grp.bidangName && (
                        <button
                          type="button"
                          onClick={() => toggleBidang(grp.bidangName!, !allIn)}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-black shrink-0 ${
                            allIn
                              ? "bg-stone-200 text-stone-700 active:bg-red-100 active:text-red-700"
                              : "bg-emerald-600 text-white active:bg-emerald-700"
                          }`}
                        >
                          {allIn ? "Batal Semua" : "Hadir Semua"}
                        </button>
                      )}
                    </div>

                    {/* Thumb-Friendly Athlete Rows */}
                    {!isCollapsed && (
                      <div className="divide-y divide-stone-100">
                        {grp.items.map((athlete) => {
                          const record = attendanceRecords[athlete.athleteKey];
                          const isPresent = Boolean(record?.checkedIn);
                          const shortTime = athlete.nextMatchTimeLabel
                            ? athlete.nextMatchTimeLabel.split("–")[0].split("-")[0].trim()
                            : null;

                          return (
                            <button
                              key={athlete.athleteKey}
                              type="button"
                              onClick={() => toggleAthlete(athlete)}
                              className={`w-full min-h-[66px] px-3.5 py-3 flex items-center justify-between gap-3 text-left transition-colors active:scale-[0.995] touch-manipulation ${
                                isPresent ? "bg-emerald-50/50" : "bg-white active:bg-stone-50"
                              }`}
                            >
                              <div className="flex items-center gap-3 min-w-0">
                                <div
                                  className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 border-2 transition-all ${
                                    isPresent
                                      ? "bg-emerald-600 border-emerald-600 text-white shadow-xs"
                                      : "bg-white border-stone-300 text-transparent"
                                  }`}
                                >
                                  <Check className="w-5 h-5 stroke-[3]" />
                                </div>

                                <div className="min-w-0">
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    <span
                                      className={`text-sm leading-snug truncate ${
                                        isPresent
                                          ? "font-black text-emerald-950"
                                          : "font-bold text-stone-900"
                                      }`}
                                    >
                                      {athlete.displayName}
                                    </span>
                                    {athlete.liveTable !== null && (
                                      <span className="px-1.5 py-0.5 rounded bg-red-600 text-white text-[9px] font-black uppercase">
                                        Meja {athlete.liveTable || "?"}
                                      </span>
                                    )}
                                  </div>

                                  <div className="flex items-center gap-1.5 mt-1 flex-wrap">
                                    {shortTime && (
                                      <span className="px-1.5 py-0.5 rounded bg-stone-900 text-white text-[10px] font-bold font-mono">
                                        {shortTime}
                                      </span>
                                    )}
                                    {groupMode === "schedule" && (
                                      <span className="text-[11px] font-semibold text-stone-500 truncate max-w-[140px]">
                                        {athlete.bidangName}
                                      </span>
                                    )}
                                    {athlete.categories.map((cat) => (
                                      <span
                                        key={cat}
                                        className={`px-1.5 py-0.5 rounded text-[9px] font-bold border ${CATEGORY_META[cat].badgeClass}`}
                                      >
                                        {CATEGORY_META[cat].shortLabel}
                                      </span>
                                    ))}
                                  </div>
                                </div>
                              </div>

                              <div className="text-right shrink-0">
                                <span
                                  className={`block text-[11px] font-black ${
                                    isPresent ? "text-emerald-700" : "text-stone-400"
                                  }`}
                                >
                                  {isPresent ? "HADIR" : "BELUM"}
                                </span>
                                {isPresent && record?.checkedInAt && (
                                  <span className="block text-[10px] font-mono text-emerald-600/80 mt-0.5">
                                    {formatTime(record.checkedInAt)}
                                  </span>
                                )}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </section>
                );
              })}
            </div>
          )}
        </div>
      </main>

      {/* Bottom Sticky Quick Footer */}
      <footer className="bg-white border-t border-stone-200 shrink-0 pb-[env(safe-area-inset-bottom)]">
        <div className="max-w-lg mx-auto px-3.5 py-2.5 flex items-center justify-between gap-2">
          <div className="text-xs font-bold text-stone-600">
            <span className="text-emerald-700 font-black">{readyCount}</span> partai siap main
          </div>
          <button
            type="button"
            disabled={checkedInKeys.size === 0}
            onClick={() => setShowConfirmAllAbsent(true)}
            className="px-3 py-2 rounded-xl bg-red-50 active:bg-red-100 text-red-700 border border-red-200 text-xs font-black flex items-center gap-1.5 disabled:opacity-40"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Semua Tidak Hadir</span>
          </button>
        </div>
      </footer>
    </div>
  );
};
