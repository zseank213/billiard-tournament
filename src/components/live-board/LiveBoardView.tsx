"use client";

import React, { useState, useEffect, useMemo, useCallback } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  Maximize2,
  Minimize2,
  Play,
  Pause,
  ChevronLeft,
  ChevronRight,
  AlertCircle,
  RefreshCw,
  ArrowLeft,
} from "lucide-react";
import { GroupStageData, SingleEliminationBracket } from "@/types/tournament";
import { getGroupStageDraws } from "@/app/actions/groupStage";
import { getPlayoffsData } from "@/app/actions/playoffs";
import {
  AttendanceRecord,
  getAttendanceByDate,
  getArenaSettings,
  saveArenaSettings,
} from "@/app/actions/attendance";
import { supabase, isSupabaseConfigured } from "@/lib/supabase";
import {
  CATEGORY_META,
  CategoryKey,
  EvaluableMatch,
  evaluateTournamentAttendance,
  getTodayWIBDateISO,
} from "@/lib/attendance-engine";

interface StandingSlide {
  category: CategoryKey;
  categoryLabel: string;
  groupShortName: string;
  group: GroupStageData;
}

const POLL_INTERVAL_MS = 10_000;
const ROTATE_INTERVAL_MS = 25_000;

export const LiveBoardView: React.FC = () => {
  const [todayISO, setTodayISO] = useState<string>("");
  const [allGroupsData, setAllGroupsData] = useState<Record<string, GroupStageData[]>>({});
  const [allPlayoffsData, setAllPlayoffsData] = useState<Record<string, SingleEliminationBracket>>(
    {}
  );
  const [attendanceRecords, setAttendanceRecords] = useState<Record<string, AttendanceRecord>>({});

  // Explicit network & UI states
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isRetrying, setIsRetrying] = useState<boolean>(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [realtimeConnected, setRealtimeConnected] = useState<boolean>(false);
  const [lastUpdatedLabel, setLastUpdatedLabel] = useState<string>("");
  const [clockLabel, setClockLabel] = useState<string>("");

  // Arena controls
  const [activeTables, setActiveTables] = useState<number[]>([1, 2, 3, 4, 5]);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [slideIndex, setSlideIndex] = useState<number>(0);
  const [isPausedRotate, setIsPausedRotate] = useState<boolean>(false);

  // Initialize WIB date on client only (avoids Next.js 16 prerender new Date() error)
  useEffect(() => {
    const timer = setTimeout(() => {
      setTodayISO(getTodayWIBDateISO());
    }, 0);
    return () => clearTimeout(timer);
  }, []);

  // Live WIB Clock
  useEffect(() => {
    const tick = () => {
      setClockLabel(
        new Date().toLocaleTimeString("id-ID", {
          timeZone: "Asia/Jakarta",
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
        })
      );
    };
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, []);

  // Fullscreen listener
  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", onFsChange);
    return () => document.removeEventListener("fullscreenchange", onFsChange);
  }, []);

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // Browser may block fullscreen if not user-initiated
    }
  };

  // Unified data fetch with explicit error recovery
  const fetchAllData = useCallback(
    async (manualRetry = false) => {
      if (!todayISO) return;
      if (manualRetry) setIsRetrying(true);
      try {
        const [groupRes, playoffRes, attRes, arenaRes] = await Promise.all([
          getGroupStageDraws(),
          getPlayoffsData(),
          getAttendanceByDate(todayISO),
          getArenaSettings(),
        ]);
        if (groupRes.draws) setAllGroupsData(groupRes.draws);
        if (playoffRes.playoffs) setAllPlayoffsData(playoffRes.playoffs);
        setAttendanceRecords(attRes.records || {});
        setActiveTables(arenaRes.activeTables);
        setSyncError(null);
        setLastUpdatedLabel(
          new Date().toLocaleTimeString("id-ID", {
            timeZone: "Asia/Jakarta",
            hour: "2-digit",
            minute: "2-digit",
          })
        );
      } catch (err) {
        console.warn("LiveBoard fetch failed:", err);
        setSyncError("Koneksi terganggu — menampilkan data terakhir.");
      } finally {
        setIsLoading(false);
        setIsRetrying(false);
      }
    },
    [todayISO]
  );

  // Hybrid Realtime + fallback polling (polling only fetches if Realtime is disconnected)
  useEffect(() => {
    if (!todayISO) return;
    let isRealtimeActive = false;
    const initTimer = setTimeout(() => {
      void fetchAllData(false);
    }, 0);
    const pollTimer = setInterval(() => {
      if (!isRealtimeActive) {
        void fetchAllData(false);
      }
    }, POLL_INTERVAL_MS);

    let channel: ReturnType<NonNullable<typeof supabase>["channel"]> | null = null;
    if (isSupabaseConfigured() && supabase) {
      channel = supabase
        .channel("arena-live-board-poster")
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "tournament_draws" },
          () => {
            void fetchAllData(false);
          }
        )
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "participant_attendance" },
          () => {
            void fetchAllData(false);
          }
        )
        .subscribe((status) => {
          isRealtimeActive = status === "SUBSCRIBED";
          setRealtimeConnected(isRealtimeActive);
        });
    }

    return () => {
      clearTimeout(initTimer);
      clearInterval(pollTimer);
      if (channel && supabase) {
        supabase.removeChannel(channel);
      }
    };
  }, [fetchAllData, todayISO]);

  const checkedInKeys = useMemo(() => {
    const set = new Set<string>();
    Object.values(attendanceRecords).forEach((r) => {
      if (r.checkedIn) set.add(r.athleteKey);
    });
    return set;
  }, [attendanceRecords]);

  const evaluation = useMemo(() => {
    return evaluateTournamentAttendance({
      allGroupsData,
      allPlayoffsData,
      checkedInKeys,
      phoneDirectory: {},
      todayISO,
      activeTables,
    });
  }, [allGroupsData, allPlayoffsData, checkedInKeys, todayISO, activeTables]);

  const { allUpcomingMatches, tablesStatus, hasLiveOnTable6, athletes } = evaluation;
  const isTable6Active = tablesStatus.some((t) => t.tableNumber === 6);

  const readyQueue = useMemo(
    () => allUpcomingMatches.filter((m) => m.readiness === "ready"),
    [allUpcomingMatches]
  );
  const queuedBusyMatches = useMemo(
    () => allUpcomingMatches.filter((m) => m.readiness === "queued"),
    [allUpcomingMatches]
  );
  const emptyTablesCount = useMemo(
    () => tablesStatus.filter((t) => !t.isOccupied).length,
    [tablesStatus]
  );

  // Build standings carousel slides
  const standingSlides = useMemo<StandingSlide[]>(() => {
    const slides: StandingSlide[] = [];
    const cats: CategoryKey[] = ["ganda-putra", "single-putra", "single-putri"];
    for (const cat of cats) {
      const groups = allGroupsData[cat] || [];
      for (const g of groups) {
        const hasRealTeams = (g.standings || []).some(
          (st) => st.teamName && !st.teamName.toUpperCase().includes("TBD")
        );
        if (hasRealTeams) {
          slides.push({
            category: cat,
            categoryLabel: CATEGORY_META[cat].label,
            groupShortName: g.groupName.split("—")[0].trim(),
            group: g,
          });
        }
      }
    }
    return slides;
  }, [allGroupsData]);

  // Auto-rotate standings every 25s
  useEffect(() => {
    if (isPausedRotate || standingSlides.length <= 1) return;
    const timer = setInterval(() => {
      setSlideIndex((prev) => (prev + 1) % standingSlides.length);
    }, ROTATE_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [isPausedRotate, standingSlides.length]);

  const safeSlideIndex =
    standingSlides.length > 0 ? slideIndex % standingSlides.length : 0;
  const currentSlide = standingSlides[safeSlideIndex] || null;

  const formatTimingNote = (match: EvaluableMatch): string | null => {
    if (match.scheduleBucket === "overdue") return "Tertunda";
    if (match.scheduleBucket === "advance") return "Maju jadwal";
    return null;
  };

  const formatBusyTables = (match: EvaluableMatch): string | null => {
    if (match.readiness !== "queued" || match.busyPlayers.length === 0) return null;
    const tables = Array.from(
      new Set(
        match.busyPlayers
          .map((p) => (p.busyTable ? `M${p.busyTable}` : null))
          .filter(Boolean)
      )
    );
    return tables.length > 0 ? `Tunggu ${tables.join("/")}` : "Tunggu meja";
  };

  const nextHeroMatch = readyQueue[0] || null;
  const upcomingRest = readyQueue.slice(1, 5);
  const visibleQueuedBusy = queuedBusyMatches.slice(0, 4);

  return (
    <div className="fixed inset-0 z-[60] bg-[#faf8f5] text-[#141414] flex flex-col overflow-y-auto xl:overflow-hidden selection:bg-[#d91b24] selection:text-white">
      {/* Poster-Matched Geometric Crimson/Gold Corner Ribbons & Gold Circuit Lines */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 overflow-hidden"
      >
        {/* Top-right warm golden glow */}
        <div className="absolute -top-24 -right-24 w-[460px] h-[460px] rounded-full bg-gradient-to-br from-[#facc15]/28 via-[#d91b24]/14 to-transparent blur-3xl" />
        {/* Bottom-left warm crimson glow */}
        <div className="absolute -bottom-28 -left-28 w-[460px] h-[460px] rounded-full bg-gradient-to-tr from-[#d91b24]/18 via-[#facc15]/20 to-transparent blur-3xl" />
        {/* Top-right poster ribbon + crisp gold circuit lines */}
        <svg
          className="absolute top-14 right-0 w-80 h-52 opacity-90"
          viewBox="0 0 320 208"
          fill="none"
        >
          <path d="M320 0H210L320 110Z" fill="#d91b24" opacity="0.22" />
          <path d="M320 0H252L320 68Z" fill="#facc15" opacity="0.55" />
          <path d="M320 28H224L188 64H118" stroke="#eab308" strokeWidth="2" />
          <circle cx="118" cy="64" r="4" fill="#eab308" />
          <path d="M320 56H248L216 88H164" stroke="#d91b24" strokeWidth="1.5" opacity="0.65" />
          <circle cx="164" cy="88" r="3.5" fill="#d91b24" opacity="0.75" />
        </svg>
        {/* Bottom-left poster ribbon + crisp gold circuit lines */}
        <svg
          className="absolute bottom-0 left-0 w-80 h-48 opacity-90"
          viewBox="0 0 320 192"
          fill="none"
        >
          <path d="M0 192H112L0 80Z" fill="#d91b24" opacity="0.24" />
          <path d="M0 192H64L0 128Z" fill="#facc15" opacity="0.55" />
          <path d="M0 154H96L132 118H204" stroke="#eab308" strokeWidth="2" />
          <circle cx="204" cy="118" r="4" fill="#eab308" />
          <path d="M0 128H64L96 96H148" stroke="#d91b24" strokeWidth="1.5" opacity="0.65" />
          <circle cx="148" cy="96" r="3.5" fill="#d91b24" opacity="0.75" />
        </svg>
        {/* Subtle gold dot matrix */}
        <div
          className="absolute inset-0 opacity-45"
          style={{
            backgroundImage: "radial-gradient(rgba(217, 155, 20, 0.22) 1.2px, transparent 1.2px)",
            backgroundSize: "28px 28px",
          }}
        />
      </div>

      {/* Top Accent Strip (Bold Poster Crimson + Sunburst Gold) */}
      <div className="relative z-10 h-1.5 bg-gradient-to-r from-[#b91c1c] via-[#facc15] to-[#b91c1c] shrink-0" />

      {/* Calm Light Header Matched to Official Poster */}
      <header className="relative z-10 h-16 px-5 sm:px-8 bg-white/85 backdrop-blur-md border-b border-stone-200/80 flex items-center justify-between gap-4 shrink-0">
        {/* Left: Official Dual Logos + Poster Wordmark */}
        <div className="flex items-center gap-3.5 min-w-0">
          <Link
            href="/"
            className="w-8 h-8 rounded-full flex items-center justify-center text-stone-400 hover:text-stone-900 hover:bg-stone-100 transition-colors shrink-0"
            title="Kembali ke Beranda"
            aria-label="Kembali ke Beranda"
          >
            <ArrowLeft className="w-4 h-4" />
          </Link>

          {/* Dual Logos with Crimson Divider (matching poster top-left) */}
          <div className="hidden sm:flex items-center gap-2 shrink-0">
            <div className="w-8 h-8 rounded-full bg-white border border-red-200/80 p-1 flex items-center justify-center shadow-2xs">
              <Image
                src="/images/logo-it-dept.png"
                alt="IT DEPT"
                width={26}
                height={26}
                className="w-full h-full object-contain"
              />
            </div>
            <span className="h-5 w-px bg-[#d91b24]/40" />
            <div className="w-8 h-8 rounded-lg bg-white border border-stone-200/80 p-1 flex items-center justify-center shadow-2xs">
              <Image
                src="/images/logo-ganesha-operation.png"
                alt="Ganesha Operation"
                width={26}
                height={26}
                className="w-full h-full object-contain"
              />
            </div>
          </div>

          {/* Poster-Inspired Wordmark */}
          <div className="flex items-center gap-2 min-w-0">
            <h1 className="text-sm sm:text-lg font-black italic tracking-tight text-[#141414] uppercase truncate flex items-center gap-1.5">
              <span>
                TI BILLI<span className="text-[#d91b24]">A</span>RD
              </span>
              <span className="px-2 py-0.5 rounded-md bg-gradient-to-r from-[#d91b24] to-[#b91c1c] text-white text-xs sm:text-sm font-black not-italic -skew-x-12 inline-block shadow-2xs">
                <span className="skew-x-12 inline-block">CUP</span>
              </span>
              <span className="text-[#eab308] font-black not-italic text-xs sm:text-sm tracking-tighter">
                {"//"}
              </span>
              <span className="text-stone-700 font-extrabold not-italic text-xs sm:text-sm tracking-wider">
                2026
              </span>
            </h1>
            <span className="hidden lg:inline-flex items-center gap-1.5 pl-2">
              <span className="text-[#d91b24] font-black text-xs tracking-tighter">{"//"}</span>
              <span className="px-2.5 py-0.5 rounded bg-[#facc15] text-[#141414] text-[11px] font-black uppercase tracking-wider">
                Antar Bidang
              </span>
              <span className="text-[#d91b24] font-black text-xs tracking-tighter">{"//"}</span>
            </span>
          </div>
        </div>

        {/* Right: Calm Telemetry, Controls & Clock */}
        <div className="flex items-center gap-3 sm:gap-4 shrink-0">
          <div className="hidden lg:flex items-center gap-4 text-xs text-stone-500">
            <span>
              Hadir{" "}
              <span className="font-semibold text-stone-900 font-mono tabular-nums">
                {checkedInKeys.size}/{athletes.length}
              </span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span
                className={`w-1.5 h-1.5 rounded-full ${syncError
                  ? "bg-amber-500"
                  : realtimeConnected
                    ? "bg-emerald-500"
                    : "bg-emerald-400"
                  }`}
              />
              <span className="text-stone-600 font-medium">
                {syncError ? "Offline" : realtimeConnected ? "Live" : "Sync"}
              </span>
            </span>
          </div>

          <div className="h-4 w-px bg-stone-200 hidden lg:block" />

          <button
            type="button"
            disabled={hasLiveOnTable6}
            onClick={() => {
              const nextTables = isTable6Active
                ? tablesStatus.map((t) => t.tableNumber).filter((n) => n !== 6)
                : [...tablesStatus.map((t) => t.tableNumber), 6].sort((a, b) => a - b);
              setActiveTables(nextTables);
              void saveArenaSettings({ activeTables: nextTables });
            }}
            title={
              hasLiveOnTable6
                ? "Meja 6 sedang digunakan"
                : isTable6Active
                  ? "Tutup Meja 6"
                  : "Aktifkan Meja 6"
            }
            className={`h-8 px-3 rounded-full text-xs font-semibold border transition-colors disabled:opacity-85 disabled:cursor-not-allowed ${isTable6Active
              ? "bg-[#d91b24] text-white border-[#d91b24]"
              : "bg-white text-stone-600 border-stone-200 hover:border-stone-300 hover:text-stone-900"
              }`}
          >
            {tablesStatus.length} Meja
          </button>

          <button
            type="button"
            onClick={toggleFullscreen}
            className="h-8 w-8 rounded-full flex items-center justify-center text-stone-500 hover:text-stone-900 bg-white hover:bg-stone-100 border border-stone-200 transition-colors"
            title={isFullscreen ? "Keluar Layar Penuh" : "Layar Penuh"}
            aria-label={isFullscreen ? "Keluar Layar Penuh" : "Layar Penuh"}
          >
            {isFullscreen ? (
              <Minimize2 className="w-3.5 h-3.5" />
            ) : (
              <Maximize2 className="w-3.5 h-3.5" />
            )}
          </button>

          <div className="pl-2 border-l border-stone-200 flex items-baseline gap-1 font-mono tabular-nums">
            <span className="text-base sm:text-lg font-semibold text-stone-900 tracking-tight">
              {clockLabel || "--:--:--"}
            </span>
            <span className="text-[11px] font-sans font-medium text-stone-400">WIB</span>
          </div>
        </div>
      </header>

      {/* Calm Non-Blocking Error Banner */}
      {syncError && (
        <div className="relative z-10 px-5 sm:px-8 py-2.5 bg-amber-50/95 border-b border-amber-200/80 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2 text-xs text-amber-900">
            <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
            <span>
              {syncError}
              {lastUpdatedLabel ? ` (Terakhir sinkron ${lastUpdatedLabel} WIB)` : ""}
            </span>
          </div>
          <button
            type="button"
            disabled={isRetrying}
            onClick={() => fetchAllData(true)}
            className="px-3 py-1 rounded-full bg-white hover:bg-amber-100/60 text-amber-900 border border-amber-300/80 text-xs font-medium flex items-center gap-1.5 transition-colors disabled:opacity-50 shrink-0"
          >
            <RefreshCw className={`w-3 h-3 ${isRetrying ? "animate-spin" : ""}`} />
            <span>Muat ulang</span>
          </button>
        </div>
      )}

      {/* Main Content */}
      <main className="relative z-10 flex-1 min-h-0 p-5 sm:p-6 lg:p-7 flex flex-col gap-5 lg:gap-6 max-w-[1920px] w-full mx-auto">
        {isLoading ? (
          <div className="flex-1 flex flex-col gap-6 animate-pulse">
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-4">
              {[1, 2, 3, 4, 5].map((i) => (
                <div
                  key={i}
                  className="h-36 rounded-2xl bg-white/90 border border-stone-200/70"
                />
              ))}
            </div>
            <div className="flex-1 grid grid-cols-1 xl:grid-cols-12 gap-6">
              <div className="xl:col-span-4 rounded-2xl bg-white/90 border border-stone-200/70 min-h-[300px]" />
              <div className="xl:col-span-8 rounded-2xl bg-white/90 border border-stone-200/70 min-h-[300px]" />
            </div>
          </div>
        ) : (
          <>
            {/* SECTION 1: TABLES STRIP */}
            <section className="shrink-0 space-y-2.5">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-bold uppercase tracking-[0.14em] text-stone-500 flex items-center gap-1.5">
                  <span className="text-[#eab308] font-black tracking-tighter">{"//"}</span>
                  <span>Meja Pertandingan</span>
                </h2>
                <span className="text-xs text-stone-500 tabular-nums font-medium">
                  {emptyTablesCount > 0
                    ? `${emptyTablesCount} dari ${tablesStatus.length} meja tersedia`
                    : `Semua ${tablesStatus.length} meja sedang dipakai`}
                </span>
              </div>

              {tablesStatus.length === 0 ? (
                <div className="rounded-2xl bg-white/80 border border-stone-200 p-6 text-center text-sm font-semibold text-stone-500">
                  Seluruh meja pertandingan telah ditutup untuk sesi ini.
                </div>
              ) : (
                <div
                  className={`grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5 ${tablesStatus.length >= 6
                    ? "xl:grid-cols-6"
                    : tablesStatus.length === 5
                      ? "xl:grid-cols-5"
                      : tablesStatus.length === 4
                        ? "xl:grid-cols-4"
                        : tablesStatus.length === 3
                          ? "xl:grid-cols-3"
                          : "xl:grid-cols-2"
                    }`}
                >
                  {tablesStatus.map((tbl) => {
                    const active = tbl.liveMatches[0];
                    return (
                      <div
                        key={tbl.tableNumber}
                        className={`rounded-2xl overflow-hidden flex flex-col justify-between min-h-[146px] transition-all ${active
                          ? "bg-gradient-to-b from-[#fff5f5] via-white to-white border-2 border-[#d91b24]/45 shadow-[0_4px_16px_rgba(217,27,36,0.09)]"
                          : "bg-white/90 border border-emerald-500/40 shadow-[0_2px_8px_rgba(16,185,129,0.05)]"
                          }`}
                      >
                        {/* Bold poster-matched top rail */}
                        <div
                          className={`h-1.5 w-full ${active
                            ? "bg-gradient-to-r from-[#d91b24] via-[#facc15] to-[#d91b24]"
                            : "bg-emerald-500"
                            }`}
                        />

                        <div className="p-4 flex-1 flex flex-col justify-between">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-extrabold text-stone-700 font-mono tabular-nums">
                              Meja 0{tbl.tableNumber}
                            </span>
                            {active ? (
                              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#d91b24] text-white text-[11px] font-bold shadow-2xs">
                                <span className="w-1.5 h-1.5 rounded-full bg-[#fef08a] animate-pulse" />
                                Main
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-600 text-white text-[11px] font-bold">
                                Tersedia
                              </span>
                            )}
                          </div>

                          {active ? (
                            <div className="mt-3 space-y-1.5">
                              <p className="text-[11px] text-amber-700 font-semibold truncate">
                                {CATEGORY_META[active.category].shortLabel} · {active.groupName}
                              </p>
                              <div className="space-y-1">
                                <p
                                  className={`font-bold text-[#141414] leading-snug line-clamp-2 ${
                                    tablesStatus.length >= 6
                                      ? "text-[13px]"
                                      : "text-sm sm:text-[15px]"
                                  }`}
                                >
                                  {active.team1Players.map((p) => p.displayName).join(" & ")}
                                </p>
                                <p className="text-[10px] font-bold uppercase tracking-widest text-stone-400">
                                  vs
                                </p>
                                <p
                                  className={`font-bold text-[#141414] leading-snug line-clamp-2 ${
                                    tablesStatus.length >= 6
                                      ? "text-[13px]"
                                      : "text-sm sm:text-[15px]"
                                  }`}
                                >
                                  {active.team2Players.map((p) => p.displayName).join(" & ")}
                                </p>
                              </div>
                            </div>
                          ) : (
                            <div className="mt-4">
                              <p className="text-sm font-semibold text-stone-700">Siap digunakan</p>
                              <p className="text-xs text-stone-400 mt-0.5">
                                {readyQueue.length > 0
                                  ? "Menunggu antrian 01"
                                  : "Belum ada antrian"}
                              </p>
                            </div>
                          )}
                        </div>
                      </div>
                        );
                  })}
                      </div>
                    )
                  }
            </section>

            {/* SECTION 2: SPLIT QUEUE CARDS (4 cols) + WIDE STANDINGS (8 cols) */}
              <section className="flex-1 min-h-0 grid grid-cols-1 xl:grid-cols-12 gap-4 lg:gap-5">
                {/* LEFT (4 cols): 2 SEPARATE STACKED CARDS */}
                <div className="xl:col-span-4 flex flex-col gap-3.5 min-h-0">
                  {/* CARD 1: ANTRIAN SIAP MAIN */}
                  <div className="flex-1 bg-white rounded-2xl border border-stone-200/90 shadow-[0_4px_20px_rgba(15,23,42,0.04)] overflow-hidden flex flex-col min-h-0">
                    <div className="px-4 py-2.5 bg-gradient-to-r from-[#d91b24] to-[#b91c1c] text-white flex items-center justify-between gap-2 shrink-0">
                      <h2 className="text-xs sm:text-sm font-bold tracking-tight flex items-center gap-1.5">
                        <span className="text-[#facc15] font-black tracking-tighter">{"//"}</span>
                        <span>Antrian Siap Main</span>
                      </h2>
                      <span className="px-2 py-0.5 rounded-full bg-[#facc15] text-[#141414] text-[11px] font-extrabold font-mono tabular-nums">
                        {readyQueue.length} siap
                      </span>
                    </div>

                    {!nextHeroMatch ? (
                      <div className="flex-1 flex flex-col items-center justify-center text-center p-5 space-y-1">
                        <p className="text-sm font-semibold text-stone-700">
                          Belum ada antrian siap main
                        </p>
                        <p className="text-xs text-stone-400">
                          Peserta yang hadir silakan lapor ke meja panitia.
                        </p>
                      </div>
                    ) : (
                      <div className="flex-1 min-h-0 p-3.5 flex flex-col justify-between gap-2.5">
                        {/* COMPACT SPOTLIGHT: ANTRIAN #01 */}
                        <div className="rounded-xl bg-gradient-to-br from-[#fef9c3]/75 via-[#fffdf5] to-[#fee2e2]/70 border-2 border-[#d91b24]/45 p-3 shrink-0">
                          <div className="flex items-center justify-between gap-2 mb-1.5">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span className="px-2 py-0.5 rounded bg-gradient-to-r from-[#d91b24] to-[#b91c1c] text-white text-[10px] font-bold -skew-x-12 inline-block shrink-0">
                                <span className="skew-x-12 inline-block">#01 BERSIAP</span>
                              </span>
                              <span className="text-[11px] font-semibold text-stone-600 truncate">
                                {CATEGORY_META[nextHeroMatch.category].shortLabel} ·{" "}
                                {nextHeroMatch.groupName}
                              </span>
                            </div>
                            {formatTimingNote(nextHeroMatch) && (
                              <span className="px-1.5 py-0.5 rounded bg-[#facc15] text-[#141414] text-[10px] font-bold shrink-0">
                                {formatTimingNote(nextHeroMatch)}
                              </span>
                            )}
                          </div>

                          <div className="space-y-0.5">
                            <p className="text-sm sm:text-base font-bold tracking-tight text-[#141414] leading-snug truncate">
                              {nextHeroMatch.team1Players.map((p) => p.displayName).join(" & ")}
                            </p>
                            <div className="flex items-center gap-2">
                              <span className="h-px flex-1 bg-[#d91b24]/20" />
                              <span className="text-[9px] font-black uppercase tracking-widest text-[#d91b24]">
                                vs
                              </span>
                              <span className="h-px flex-1 bg-[#d91b24]/20" />
                            </div>
                            <p className="text-sm sm:text-base font-bold tracking-tight text-[#141414] leading-snug truncate">
                              {nextHeroMatch.team2Players.map((p) => p.displayName).join(" & ")}
                            </p>
                          </div>
                        </div>

                        {/* COMPACT QUEUE LIST 02 - 05 */}
                        {upcomingRest.length > 0 && (
                          <div className="divide-y divide-stone-100 flex-1 overflow-y-auto">
                            {upcomingRest.map((match, idx) => {
                              const qNum = String(idx + 2).padStart(2, "0");
                              const note = formatTimingNote(match);
                              return (
                                <div key={match.uid} className="py-2 flex items-start gap-2">
                                  <span className="font-mono tabular-nums text-xs font-bold text-stone-400 pt-0.5 w-5 shrink-0">
                                    {qNum}
                                  </span>
                                  <div className="flex-1 min-w-0">
                                    <p className="text-xs sm:text-[13px] font-semibold text-[#141414] leading-snug truncate">
                                      {match.team1Players.map((p) => p.displayName).join(" & ")}{" "}
                                      <span className="text-stone-400 font-normal">vs</span>{" "}
                                      {match.team2Players.map((p) => p.displayName).join(" & ")}
                                    </p>
                                    <div className="flex items-center gap-1.5 mt-0.5 text-[10px] text-stone-500">
                                      <span className="truncate">
                                        {CATEGORY_META[match.category].shortLabel} · {match.groupName}
                                      </span>
                                      {note && (
                                        <span className="text-amber-700 font-semibold shrink-0">
                                          · {note}
                                        </span>
                                      )}
                                    </div>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}

                        {readyQueue.length > 5 && (
                          <p className="pt-1.5 border-t border-stone-100 text-[11px] text-stone-400 shrink-0">
                            +{readyQueue.length - 5} partai siap main lainnya
                          </p>
                        )}
                      </div>
                    )}
                  </div>

                  {/* CARD 2: BERPOTENSI LANJUT (MENUNGGU MEJA SELESAI) */}
                  <div className="bg-white rounded-2xl border border-amber-300/80 shadow-[0_4px_16px_rgba(234,179,8,0.08)] overflow-hidden flex flex-col shrink-0">
                    <div className="px-4 py-2.5 bg-[#fef08a] border-b border-amber-300/80 text-[#141414] flex items-center justify-between gap-2 shrink-0">
                      <h2 className="text-xs font-black tracking-tight flex items-center gap-1.5">
                        <span className="text-[#d91b24] font-black tracking-tighter">{"//"}</span>
                        <span>Berpotensi Lanjut</span>
                      </h2>
                      <span className="px-2 py-0.5 rounded-full bg-[#141414] text-[#facc15] text-[10px] font-extrabold font-mono tabular-nums">
                        {queuedBusyMatches.length} partai
                      </span>
                    </div>

                    {visibleQueuedBusy.length === 0 ? (
                      <div className="px-4 py-3 text-xs text-stone-400">
                        Belum ada partai lanjutan yang menunggu meja selesai.
                      </div>
                    ) : (
                      <div className="px-3.5 py-2 divide-y divide-stone-100 max-h-[210px] overflow-y-auto">
                        {visibleQueuedBusy.map((match) => {
                          const busyLabel = formatBusyTables(match);
                          return (
                            <div
                              key={match.uid}
                              className="py-2 flex items-center justify-between gap-2"
                            >
                              <div className="min-w-0">
                                <p className="text-xs font-semibold text-[#141414] leading-snug truncate">
                                  {match.team1Players.map((p) => p.displayName).join(" & ")}{" "}
                                  <span className="text-stone-400 font-normal">vs</span>{" "}
                                  {match.team2Players.map((p) => p.displayName).join(" & ")}
                                </p>
                                <p className="text-[10px] text-stone-500 truncate mt-0.5">
                                  {CATEGORY_META[match.category].shortLabel} · {match.groupName}
                                </p>
                              </div>
                              {busyLabel && (
                                <span className="px-2 py-0.5 rounded-md bg-amber-100 text-amber-900 border border-amber-300/70 font-bold text-[10px] shrink-0">
                                  {busyLabel}
                                </span>
                              )}
                            </div>
                          );
                        })}
                        {queuedBusyMatches.length > 4 && (
                          <p className="pt-1.5 text-[10px] text-amber-800 font-semibold">
                            +{queuedBusyMatches.length - 4} partai lanjutan lainnya
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                {/* RIGHT (8 cols): WIDE KLASEMEN GRUP (AUTO-ROTATE 25s) */}
                <div className="xl:col-span-8 bg-white rounded-2xl border border-stone-200/90 shadow-[0_4px_20px_rgba(15,23,42,0.04)] overflow-hidden flex flex-col min-h-0">
                  <div className="px-5 sm:px-6 py-3.5 bg-[#141414] text-white border-b-2 border-[#facc15] flex items-center justify-between gap-3 shrink-0">
                    <div className="min-w-0">
                      <h2 className="text-sm font-bold text-white tracking-tight truncate flex items-center gap-2">
                        <span className="text-[#facc15] font-black tracking-tighter">{"//"}</span>
                        <span>
                          Klasemen {currentSlide ? currentSlide.groupShortName : "Grup"}
                        </span>
                      </h2>
                      <p className="text-xs text-[#facc15] font-medium mt-0.5 truncate pl-5">
                        {currentSlide ? currentSlide.categoryLabel : "Menunggu data undian"}
                      </p>
                    </div>

                    {standingSlides.length > 1 && (
                      <div className="flex items-center gap-1 shrink-0">
                        <span className="font-mono tabular-nums text-xs text-stone-300 mr-1.5">
                          {String(safeSlideIndex + 1).padStart(2, "0")}/
                          {String(standingSlides.length).padStart(2, "0")}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setSlideIndex(
                              (prev) => (prev - 1 + standingSlides.length) % standingSlides.length
                            )
                          }
                          className="w-7 h-7 rounded-full hover:bg-white/15 flex items-center justify-center text-stone-200 hover:text-white transition-colors"
                          title="Grup Sebelumnya"
                          aria-label="Grup Sebelumnya"
                        >
                          <ChevronLeft className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setIsPausedRotate((prev) => !prev)}
                          className={`w-7 h-7 rounded-full flex items-center justify-center transition-colors ${isPausedRotate
                            ? "bg-[#facc15] text-[#141414]"
                            : "hover:bg-white/15 text-stone-200 hover:text-white"
                            }`}
                          title={isPausedRotate ? "Lanjutkan Auto-Slide" : "Jeda Auto-Slide"}
                          aria-label={isPausedRotate ? "Lanjutkan Auto-Slide" : "Jeda Auto-Slide"}
                        >
                          {isPausedRotate ? (
                            <Play className="w-3.5 h-3.5" />
                          ) : (
                            <Pause className="w-3.5 h-3.5" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setSlideIndex((prev) => (prev + 1) % standingSlides.length)
                          }
                          className="w-7 h-7 rounded-full hover:bg-white/15 flex items-center justify-center text-stone-200 hover:text-white transition-colors"
                          title="Grup Berikutnya"
                          aria-label="Grup Berikutnya"
                        >
                          <ChevronRight className="w-4 h-4" />
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Standings Table */}
                  {currentSlide ? (
                    <div className="flex-1 min-h-0 overflow-y-auto px-5 sm:px-6 pt-2">
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="border-b border-stone-100 text-[11px] font-semibold text-stone-400">
                            <th className="py-2.5 pr-2 w-8">#</th>
                            <th className="py-2.5 px-2">Atlet / Bidang</th>
                            <th className="py-2.5 px-2 text-center w-9">M</th>
                            <th className="py-2.5 px-2 text-center w-14">W-L</th>
                            <th className="py-2.5 px-2 text-center w-11">+/-</th>
                            <th className="py-2.5 pl-2 pr-3 text-right w-14">Pts</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-stone-100 text-sm">
                          {currentSlide.group.standings
                            .filter(
                              (st) => st.teamName && !st.teamName.toUpperCase().includes("TBD")
                            )
                            .map((st, idx) => {
                              const isTop2 = idx < 2;
                              return (
                                <tr
                                  key={st.teamId || `${st.teamName}-${idx}`}
                                  className={
                                    isTop2
                                      ? "bg-[#fef9c3]/65 border-l-4 border-l-[#eab308]"
                                      : "border-l-4 border-l-transparent"
                                  }
                                >
                                  <td className="py-3.5 pl-2 pr-2 font-mono tabular-nums text-xs">
                                    <span
                                      className={`inline-flex items-center justify-center w-6 h-6 rounded-full font-extrabold ${isTop2
                                        ? "bg-[#facc15] text-[#141414]"
                                        : "text-stone-400"
                                        }`}
                                    >
                                      {st.pos || idx + 1}
                                    </span>
                                  </td>
                                  <td className="py-3.5 px-2 min-w-0">
                                    <p className="font-semibold text-[#141414] text-sm sm:text-base leading-snug truncate">
                                      {st.playerName || st.teamName}
                                    </p>
                                    {st.playerName && (
                                      <p className="text-xs text-stone-400 truncate">
                                        {st.teamName}
                                      </p>
                                    )}
                                  </td>
                                  <td className="py-3.5 px-2 text-center font-mono tabular-nums text-stone-500">
                                    {st.matchesPlayed}
                                  </td>
                                  <td className="py-3.5 px-2 text-center font-mono tabular-nums text-stone-500">
                                    {st.seriesWon}-{st.seriesLost}
                                  </td>
                                  <td
                                    className={`py-3.5 px-2 text-center font-mono tabular-nums font-medium ${st.rackDiff > 0
                                      ? "text-emerald-600"
                                      : st.rackDiff < 0
                                        ? "text-[#d91b24]"
                                        : "text-stone-400"
                                      }`}
                                  >
                                    {st.rackDiff > 0 ? `+${st.rackDiff}` : st.rackDiff}
                                  </td>
                                  <td
                                    className={`py-3.5 pl-2 pr-3 text-right font-mono tabular-nums font-bold ${isTop2 ? "text-[#d91b24]" : "text-[#141414]"
                                      }`}
                                  >
                                    {st.points}
                                  </td>
                                </tr>
                              );
                            })}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <div className="flex-1 flex items-center justify-center text-center p-8 text-sm text-stone-400">
                      Data klasemen grup belum tersedia.
                    </div>
                  )}

                  {/* Minimal Footer */}
                  <div className="px-5 sm:px-6 py-3 mt-2 bg-stone-50/80 border-t border-stone-200/80 flex items-center justify-between text-xs text-stone-500 shrink-0">
                    <span className="flex items-center gap-2 font-medium">
                      <span className="w-2.5 h-2.5 rounded-full bg-[#facc15] border border-amber-500" />
                      <span>Top 2 lolos babak gugur</span>
                    </span>
                    {lastUpdatedLabel && (
                      <span className="font-mono tabular-nums text-[11px]">
                        Sinkron {lastUpdatedLabel}
                      </span>
                    )}
                  </div>
                </div>
              </section>
            </>
        )}
          </main>
    </div>
  );
};
