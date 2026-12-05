"use client";

import React, { useState, useEffect, useMemo, useRef } from "react";
import {
  UserCheck,
  Users,
  Search,
  RefreshCw,
  CheckCircle2,
  Clock,
  PlayCircle,
  Calendar,
  Sparkles,
  AlertCircle,
  Phone,
  RotateCcw,
  ChevronDown,
  ChevronUp,
  ArrowUpRight,
  Layers,
  X,
  Save,
  Radio,
  Filter,
  Check,
} from "lucide-react";
import { GroupStageData, SingleEliminationBracket } from "@/types/tournament";
import {
  AttendanceRecord,
  getAttendanceByDate,
  saveAttendanceByDate,
  getAthletePhoneDirectory,
  getArenaSettings,
  saveArenaSettings,
} from "@/app/actions/attendance";
import { supabase, isSupabaseConfigured } from "@/lib/supabase";
import {
  AthleteProfile,
  CATEGORY_META,
  CategoryKey,
  EvaluableMatch,
  MatchReadiness,
  ScheduleBucket,
  buildWhatsAppLink,
  evaluateTournamentAttendance,
  getTodayWIBDateISO,
} from "@/lib/attendance-engine";
import { TOURNAMENT_MATCH_DAYS } from "@/lib/schedule-generator";

interface AttendanceDashboardProps {
  allGroupsData: Record<string, GroupStageData[]>;
  allPlayoffsData: Record<string, SingleEliminationBracket>;
  isLoadingDraws: boolean;
  onStartMatch: (match: EvaluableMatch, tableNumber: number) => Promise<void>;
  onUpdateLiveMatchScore: (
    match: EvaluableMatch,
    score1: number,
    score2: number,
    status: "upcoming" | "live" | "completed",
    tableNumber?: number
  ) => Promise<void>;
  onJumpToMatch: (match: EvaluableMatch) => void;
  onRefreshTournamentData: () => Promise<void>;
  showToast: (type: "success" | "error", title: string, message: string) => void;
}

export const AttendanceDashboard: React.FC<AttendanceDashboardProps> = ({
  allGroupsData,
  allPlayoffsData,
  isLoadingDraws,
  onStartMatch,
  onUpdateLiveMatchScore,
  onJumpToMatch,
  onRefreshTournamentData,
  showToast,
}) => {
  // Date & Attendance persistence state (initialized on client for Next.js 16 prerender)
  const [selectedDate, setSelectedDate] = useState<string>("");
  const [attendanceRecords, setAttendanceRecords] = useState<Record<string, AttendanceRecord>>({});
  const [phoneDirectory, setPhoneDirectory] = useState<Record<string, string>>({});
  const [isLoadingAttendance, setIsLoadingAttendance] = useState<boolean>(true);
  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [isRefreshingAll, setIsRefreshingAll] = useState<boolean>(false);
  const [lastSyncedTime, setLastSyncedTime] = useState<string>("");

  // Left Panel (Check-in) filters
  const [athleteSearch, setAthleteSearch] = useState<string>("");
  const [selectedBidangFilter, setSelectedBidangFilter] = useState<string>("ALL");
  const [presenceFilter, setPresenceFilter] = useState<"all" | "present" | "absent">("all");
  const [athleteGroupMode, setAthleteGroupMode] = useState<"schedule" | "bidang">("schedule");
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});

  // Right Panel (Available Matches) filters
  const [readinessTab, setReadinessTab] = useState<"ready" | "queued" | "almost">("ready");
  const [scheduleFilter, setScheduleFilter] = useState<"all" | ScheduleBucket>("all");
  const [categoryFilter, setCategoryFilter] = useState<"all" | CategoryKey>("all");
  const [matchSearch, setMatchSearch] = useState<string>("");

  // Mobile view switcher (on < lg screens)
  const [mobilePanel, setMobilePanel] = useState<"matches" | "checkin">("matches");

  // Selected table per ready match card + starting spinner + active tables (1..6)
  const [activeTables, setActiveTables] = useState<number[]>([1, 2, 3, 4, 5]);
  const [selectedTableByMatch, setSelectedTableByMatch] = useState<Record<string, number>>({});
  const [startingMatchUid, setStartingMatchUid] = useState<string | null>(null);

  // Confirm modal for marking all participants absent
  const [showConfirmAllAbsent, setShowConfirmAllAbsent] = useState<boolean>(false);
  const [isResettingAttendance, setIsResettingAttendance] = useState<boolean>(false);

  // Quick Score Modal for Live Tables
  const [scoringMatch, setScoringMatch] = useState<EvaluableMatch | null>(null);
  const [modalScore1, setModalScore1] = useState<number>(0);
  const [modalScore2, setModalScore2] = useState<number>(0);
  const [modalTable, setModalTable] = useState<number>(1);
  const [isSavingModalScore, setIsSavingModalScore] = useState<boolean>(false);

  // Save queue ref so rapid check-ins don't race + local mutation guard for Realtime
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isLocalMutatingRef = useRef<boolean>(false);

  // Load phone directory & shared arena settings once
  useEffect(() => {
    let mounted = true;
    getAthletePhoneDirectory().then((dir) => {
      if (mounted) setPhoneDirectory(dir);
    });
    getArenaSettings().then((settings) => {
      if (mounted) setActiveTables(settings.activeTables);
    });
    return () => {
      mounted = false;
    };
  }, []);

  // Initialize WIB date on client only
  useEffect(() => {
    const timer = setTimeout(() => {
      setSelectedDate((prev) => prev || getTodayWIBDateISO());
    }, 0);
    return () => clearTimeout(timer);
  }, []);

  // Load attendance whenever selectedDate changes
  useEffect(() => {
    if (!selectedDate) return;
    let mounted = true;
    setIsLoadingAttendance(true);
    getAttendanceByDate(selectedDate)
      .then((res) => {
        if (!mounted) return;
        setAttendanceRecords(res.records || {});
        setIsLoadingAttendance(false);
        setLastSyncedTime(
          new Date().toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" })
        );
      })
      .catch(() => {
        if (mounted) setIsLoadingAttendance(false);
      });

    return () => {
      mounted = false;
    };
  }, [selectedDate]);

  // Subscribe to Supabase Realtime so check-ins from /presensi (HP) appear instantly in /dashboard
  useEffect(() => {
    if (!selectedDate || !isSupabaseConfigured() || !supabase) return;

    const refreshFromRealtime = () => {
      if (isLocalMutatingRef.current) return;
      void Promise.all([
        getAttendanceByDate(selectedDate),
        getArenaSettings(),
      ]).then(([attRes, arenaRes]) => {
        if (isLocalMutatingRef.current) return;
        setAttendanceRecords(attRes.records || {});
        setActiveTables(arenaRes.activeTables);
        setLastSyncedTime(
          new Date().toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" })
        );
      });
    };

    const channel = supabase
      .channel(`admin-attendance-sync-${selectedDate}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "participant_attendance" },
        refreshFromRealtime
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "tournament_draws" },
        () => {
          refreshFromRealtime();
          if (!isLocalMutatingRef.current) {
            void onRefreshTournamentData();
          }
        }
      )
      .subscribe();

    return () => {
      if (supabase) {
        supabase.removeChannel(channel);
      }
    };
  }, [selectedDate, onRefreshTournamentData]);

  // Persist attendance records with short debounce so rapid multi-taps batch cleanly
  const schedulePersistAttendance = (nextRecords: Record<string, AttendanceRecord>) => {
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    isLocalMutatingRef.current = true;
    setIsSyncing(true);
    saveTimerRef.current = setTimeout(async () => {
      const res = await saveAttendanceByDate(selectedDate, nextRecords);
      setIsSyncing(false);
      setTimeout(() => {
        isLocalMutatingRef.current = false;
      }, 400);
      if (res.success) {
        setLastSyncedTime(
          new Date().toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" })
        );
      } else {
        showToast("error", "Gagal Simpan Presensi", res.message);
      }
    }, 350);
  };

  const checkedInKeys = useMemo(() => {
    const s = new Set<string>();
    Object.values(attendanceRecords).forEach((r) => {
      if (r.checkedIn) s.add(r.athleteKey);
    });
    return s;
  }, [attendanceRecords]);

  // Core tournament attendance & match readiness evaluation
  const evaluation = useMemo(() => {
    return evaluateTournamentAttendance({
      allGroupsData,
      allPlayoffsData,
      checkedInKeys,
      phoneDirectory,
      todayISO: selectedDate,
      activeTables,
    });
  }, [allGroupsData, allPlayoffsData, checkedInKeys, phoneDirectory, selectedDate, activeTables]);

  const {
    athletes,
    allUpcomingMatches,
    liveMatches,
    tablesStatus,
    bidangList,
    liveTableNumbers,
    matchStats,
  } = evaluation;
  const effectiveActiveTables = useMemo(
    () => tablesStatus.map((t) => t.tableNumber),
    [tablesStatus]
  );
  const totalTablesCount = tablesStatus.length;

  // Toggle single athlete check-in
  const toggleAthletePresence = (athlete: {
    athleteKey: string;
    displayName: string;
    bidangName: string;
  }) => {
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
    schedulePersistAttendance(nextRecords);
  };

  // Bulk toggle all athletes in a Bidang
  const toggleBidangPresence = (bidangName: string, markPresent: boolean) => {
    const bidangAthletes = athletes.filter((a) => a.bidangName === bidangName);
    const nowIso = new Date().toISOString();
    const nextRecords: Record<string, AttendanceRecord> = { ...attendanceRecords };
    for (const a of bidangAthletes) {
      nextRecords[a.athleteKey] = {
        athleteKey: a.athleteKey,
        athleteName: a.displayName,
        bidangName: a.bidangName,
        checkedIn: markPresent,
        checkedInAt: markPresent ? nowIso : null,
      };
    }
    setAttendanceRecords(nextRecords);
    schedulePersistAttendance(nextRecords);
  };

  // Open confirmation modal to flag all participants as absent for selected date
  const handleResetDateAttendance = () => {
    if (checkedInKeys.size === 0) return;
    setShowConfirmAllAbsent(true);
  };

  const executeMarkAllAbsent = async () => {
    setIsResettingAttendance(true);
    setAttendanceRecords({});
    setIsSyncing(true);
    try {
      const res = await saveAttendanceByDate(selectedDate, {});
      if (res.success) {
        showToast(
          "success",
          "Semua Ditandai Tidak Hadir",
          `Seluruh peserta pada tanggal ${selectedDate} telah diubah menjadi Tidak Hadir.`
        );
      } else {
        showToast("error", "Gagal Reset Presensi", res.message);
      }
    } finally {
      setIsSyncing(false);
      setIsResettingAttendance(false);
      setShowConfirmAllAbsent(false);
    }
  };

  const handleToggleTableOpen = async (tableNum: number) => {
    if (liveTableNumbers.includes(tableNum)) {
      showToast(
        "error",
        `Meja ${tableNum} Sedang Dipakai`,
        "Selesaikan pertandingan LIVE di meja ini terlebih dahulu sebelum menutup meja."
      );
      return;
    }
    const isCurrentlyOpen = effectiveActiveTables.includes(tableNum);
    const nextTables = isCurrentlyOpen
      ? effectiveActiveTables.filter((n) => n !== tableNum)
      : [...effectiveActiveTables, tableNum].sort((a, b) => a - b);

    setActiveTables(nextTables);
    const res = await saveArenaSettings({ activeTables: nextTables });
    if (res.success) {
      showToast(
        "success",
        isCurrentlyOpen ? `Meja ${tableNum} Ditutup` : `Meja ${tableNum} Dibuka`,
        isCurrentlyOpen
          ? `Meja ${tableNum} ditutup dan otomatis disembunyikan dari layar proyektor.`
          : `Meja ${tableNum} aktif kembali dan tampil di admin & layar proyektor.`
      );
    } else {
      showToast("error", "Gagal Update Meja", res.message || "Coba lagi.");
    }
  };

  // Refresh both attendance & tournament draws
  const handleRefreshAll = async () => {
    setIsRefreshingAll(true);
    try {
      const [attRes, arenaRes] = await Promise.all([
        getAttendanceByDate(selectedDate),
        getArenaSettings(),
        onRefreshTournamentData(),
      ]);
      setAttendanceRecords(attRes.records || {});
      setActiveTables(arenaRes.activeTables);
      setLastSyncedTime(
        new Date().toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" })
      );
      showToast("success", "Data Disinkronkan", "Presensi & status meja terbaru telah dimuat.");
    } finally {
      setIsRefreshingAll(false);
    }
  };

  // Available (empty) tables
  const emptyTables = useMemo(
    () => tablesStatus.filter((t) => !t.isOccupied).map((t) => t.tableNumber),
    [tablesStatus]
  );

  const getDefaultTableForMatch = (match: EvaluableMatch): number | null => {
    const manual = selectedTableByMatch[match.uid];
    if (manual && emptyTables.includes(manual)) return manual;
    // Dynamic queue: always pick the first currently empty table (ignore pre-scheduled table numbers)
    return emptyTables.length > 0 ? emptyTables[0] : null;
  };

  const handleStartMatchClick = async (match: EvaluableMatch, explicitTable?: number) => {
    const targetTable = explicitTable ?? getDefaultTableForMatch(match);
    if (!targetTable) return;
    setStartingMatchUid(match.uid);
    try {
      await onStartMatch(match, targetTable);
    } finally {
      setStartingMatchUid(null);
    }
  };

  // Open Quick Score Modal for a live match
  const openScoreModal = (match: EvaluableMatch) => {
    setScoringMatch(match);
    setModalScore1(match.score1);
    setModalScore2(match.score2);
    setModalTable(match.table || 1);
  };

  const handleSaveModalScore = async (newStatus: "live" | "completed" | "upcoming") => {
    if (!scoringMatch) return;
    setIsSavingModalScore(true);
    try {
      await onUpdateLiveMatchScore(scoringMatch, modalScore1, modalScore2, newStatus, modalTable);
      setScoringMatch(null);
    } finally {
      setIsSavingModalScore(false);
    }
  };

  // Derived KPI counts
  const readyMatchesAll = useMemo(
    () => allUpcomingMatches.filter((m) => m.readiness === "ready"),
    [allUpcomingMatches]
  );
  const queuedMatchesAll = useMemo(
    () => allUpcomingMatches.filter((m) => m.readiness === "queued"),
    [allUpcomingMatches]
  );
  const almostMatchesAll = useMemo(
    () => allUpcomingMatches.filter((m) => m.readiness === "almost"),
    [allUpcomingMatches]
  );

  const readyTodayCount = useMemo(
    () => readyMatchesAll.filter((m) => m.scheduleBucket === "today").length,
    [readyMatchesAll]
  );
  const readyOverdueCount = useMemo(
    () => readyMatchesAll.filter((m) => m.scheduleBucket === "overdue").length,
    [readyMatchesAll]
  );
  const readyAdvanceCount = useMemo(
    () => readyMatchesAll.filter((m) => m.scheduleBucket === "advance").length,
    [readyMatchesAll]
  );

  // Filtered athletes grouped by generated Schedule (default) or by Bidang
  const filteredAthleteGroups = useMemo(() => {
    const q = athleteSearch.trim().toLowerCase();
    const filtered = athletes.filter((a) => {
      if (selectedBidangFilter !== "ALL" && a.bidangName !== selectedBidangFilter) return false;
      const isIn = checkedInKeys.has(a.athleteKey);
      if (presenceFilter === "present" && !isIn) return false;
      if (presenceFilter === "absent" && isIn) return false;
      if (q) {
        const hay = `${a.displayName} ${a.bidangName} ${a.teamLabels.join(" ")} ${a.nextMatchDayLabel || ""} ${a.nextMatchTimeLabel || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    type AthleteGroup = {
      key: string;
      title: string;
      subtitle?: string;
      badge?: "today" | "overdue" | "upcoming" | null;
      bidangName?: string;
      items: AthleteProfile[];
      presentCount: number;
    };

    if (athleteGroupMode === "bidang") {
      const map = new Map<string, AthleteProfile[]>();
      for (const a of filtered) {
        const list = map.get(a.bidangName) || [];
        list.push(a);
        map.set(a.bidangName, list);
      }
      const grouped: AthleteGroup[] = [];
      Array.from(map.keys())
        .sort((a, b) => a.localeCompare(b, "id"))
        .forEach((bidang) => {
          const items = map.get(bidang) || [];
          grouped.push({
            key: `bidang:${bidang}`,
            title: bidang,
            bidangName: bidang,
            items,
            presentCount: items.filter((i) => checkedInKeys.has(i.athleteKey)).length,
          });
        });
      return grouped;
    }

    // Default: Group chronologically by earliest generated schedule day
    const map = new Map<string, AthleteGroup>();
    for (const a of filtered) {
      const dateKey = a.nextMatchDate || "UNSCHEDULED";
      let group = map.get(dateKey);
      if (!group) {
        let title = "Selesai Semua Partai / Tanpa Jadwal";
        let badge: AthleteGroup["badge"] = null;
        if (a.nextMatchDate) {
          title = a.nextMatchDayLabel
            ? a.nextMatchDayLabel.replace(/\s*2026\b/g, "").trim()
            : a.nextMatchDate;
          if (a.nextMatchDate === selectedDate) badge = "today";
          else if (a.nextMatchDate < selectedDate) badge = "overdue";
          else badge = "upcoming";
        }
        group = {
          key: `sched:${dateKey}`,
          title,
          badge,
          items: [],
          presentCount: 0,
        };
        map.set(dateKey, group);
      }
      group.items.push(a);
      if (checkedInKeys.has(a.athleteKey)) {
        group.presentCount += 1;
      }
    }

    return Array.from(map.values());
  }, [
    athletes,
    athleteSearch,
    selectedBidangFilter,
    presenceFilter,
    checkedInKeys,
    athleteGroupMode,
    selectedDate,
  ]);

  // Filtered matches for right panel
  const visibleMatches = useMemo(() => {
    const base =
      readinessTab === "ready"
        ? readyMatchesAll
        : readinessTab === "queued"
          ? queuedMatchesAll
          : almostMatchesAll;

    const q = matchSearch.trim().toLowerCase();
    return base.filter((m) => {
      if (scheduleFilter !== "all" && m.scheduleBucket !== scheduleFilter) return false;
      if (categoryFilter !== "all" && m.category !== categoryFilter) return false;
      if (q) {
        const playerText = [
          ...m.team1Players.map((p) => p.displayName),
          ...m.team2Players.map((p) => p.displayName),
        ].join(" ");
        const hay = `${m.team1Name} ${m.team2Name} ${playerText} ${m.groupName} ${m.predictedDay || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    readinessTab,
    readyMatchesAll,
    queuedMatchesAll,
    almostMatchesAll,
    scheduleFilter,
    categoryFilter,
    matchSearch,
  ]);

  const formatTimeWIB = (iso: string | null | undefined) => {
    if (!iso) return "";
    try {
      return new Date(iso).toLocaleTimeString("id-ID", {
        hour: "2-digit",
        minute: "2-digit",
      });
    } catch {
      return "";
    }
  };

  const renderScheduleBadge = (match: EvaluableMatch) => {
    if (match.scheduleBucket === "today") {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black bg-emerald-50 text-emerald-700 border border-emerald-200">
          <Calendar className="w-3 h-3" />
          Jadwal Hari Ini{match.predictedTime ? ` • ${match.predictedTime.split(" ")[0]}` : ""}
        </span>
      );
    }
    if (match.scheduleBucket === "overdue") {
      const shortDay = match.predictedDay?.split("•")[0]?.trim() || match.predictedDate;
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black bg-amber-50 text-amber-800 border border-amber-200">
          <Clock className="w-3 h-3" />
          Tertunda ({shortDay})
        </span>
      );
    }
    if (match.scheduleBucket === "advance") {
      const dayTitle = match.predictedDay
        ? match.predictedDay.replace(/2026/g, "").trim()
        : match.predictedDate;
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black bg-indigo-50 text-indigo-700 border border-indigo-200">
          <Sparkles className="w-3 h-3" />
          Maju Jadwal • {dayTitle}
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-600 border border-slate-200">
        {match.stage === "playoff" ? "Babak Gugur" : "Fleksibel"}
      </span>
    );
  };

  if (isLoadingDraws && athletes.length === 0) {
    return (
      <div className="bg-white rounded-3xl border border-slate-200 p-12 text-center space-y-3">
        <RefreshCw className="w-8 h-8 text-red-500 animate-spin mx-auto" />
        <p className="text-sm font-bold text-slate-600">
          Memuat daftar peserta &amp; jadwal pertandingan...
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Confirmation Modal: Mark All Participants Absent */}
      {showConfirmAllAbsent && (
        <div className="fixed inset-0 z-50 bg-slate-900/55 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl border border-slate-200 shadow-2xl max-w-md w-full p-5 sm:p-6 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-2xl bg-red-50 border border-red-200 flex items-center justify-center text-red-600 shrink-0">
                <AlertCircle className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h3 className="text-base font-black text-slate-900">
                  Tandai Reset Kehadiran?
                </h3>
                <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                  Sebanyak <strong className="text-slate-900">{checkedInKeys.size} peserta</strong>{" "}
                  yang sedang berstatus hadir pada tanggal{" "}
                  <strong className="font-mono text-slate-900">{selectedDate}</strong> akan diubah
                  menjadi <strong>Tidak Hadir</strong>. Antrian partai siap main akan ikut kosong.
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={isResettingAttendance}
                onClick={() => setShowConfirmAllAbsent(false)}
                className="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition-colors disabled:opacity-50"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={isResettingAttendance}
                onClick={executeMarkAllAbsent}
                className="px-4 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-black uppercase tracking-wider flex items-center gap-1.5 transition-colors disabled:opacity-50"
              >
                {isResettingAttendance ? (
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <RotateCcw className="w-3.5 h-3.5" />
                )}
                <span>Ya, Reset Kehadiran</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Quick Score / Finish Modal for Live Tables */}
      {scoringMatch && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl border border-slate-200 shadow-2xl max-w-md w-full p-5 sm:p-6 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-black uppercase bg-red-100 text-red-700">
                    Meja {modalTable}
                  </span>
                  <span className="text-xs font-bold text-slate-500">
                    {scoringMatch.categoryLabel} • {scoringMatch.groupName}
                  </span>
                </div>
                <h3 className="text-base font-black text-slate-900 mt-1">
                  Update Skor / Selesaikan Partai
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setScoringMatch(null)}
                className="p-1.5 rounded-xl hover:bg-slate-100 text-slate-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 bg-slate-50 rounded-2xl p-4 border border-slate-200/80">
              {/* Team 1 */}
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs font-black text-slate-900 truncate">
                    {scoringMatch.team1Name}
                  </p>
                  <p className="text-[11px] text-slate-500 truncate">
                    {scoringMatch.team1Players.map((p) => p.displayName).join(" & ")}
                  </p>
                </div>
                <input
                  type="number"
                  min={0}
                  max={10}
                  value={modalScore1}
                  onChange={(e) => setModalScore1(Math.max(0, parseInt(e.target.value, 10) || 0))}
                  className="w-16 h-10 text-center text-base font-black rounded-xl border border-slate-300 bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-red-500"
                />
              </div>

              <div className="border-t border-slate-200" />

              {/* Team 2 */}
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs font-black text-slate-900 truncate">
                    {scoringMatch.team2Name}
                  </p>
                  <p className="text-[11px] text-slate-500 truncate">
                    {scoringMatch.team2Players.map((p) => p.displayName).join(" & ")}
                  </p>
                </div>
                <input
                  type="number"
                  min={0}
                  max={10}
                  value={modalScore2}
                  onChange={(e) => setModalScore2(Math.max(0, parseInt(e.target.value, 10) || 0))}
                  className="w-16 h-10 text-center text-base font-black rounded-xl border border-slate-300 bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-red-500"
                />
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-2 pt-1">
              <button
                type="button"
                disabled={isSavingModalScore}
                onClick={() => handleSaveModalScore("completed")}
                className="flex-1 py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black uppercase tracking-wider flex items-center justify-center gap-1.5 transition-all disabled:opacity-50"
              >
                {isSavingModalScore ? (
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <CheckCircle2 className="w-4 h-4" />
                )}
                <span>Selesai (Completed)</span>
              </button>
              <button
                type="button"
                disabled={isSavingModalScore}
                onClick={() => handleSaveModalScore("live")}
                className="py-2.5 px-3.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold flex items-center justify-center gap-1.5 transition-all disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                <span>Simpan Live</span>
              </button>
              <button
                type="button"
                disabled={isSavingModalScore}
                onClick={() => handleSaveModalScore("upcoming")}
                className="py-2.5 px-3 rounded-xl bg-slate-100 hover:bg-red-50 hover:text-red-700 text-slate-600 text-xs font-bold transition-all disabled:opacity-50"
                title="Batalkan status live dan kembalikan ke upcoming"
              >
                Batal Live
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Top Control Bar: Date Selector + Live Sync Status + Actions */}
      <div className="bg-white rounded-2xl border border-slate-200 p-3.5 sm:p-4 shadow-2xs space-y-3">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 flex-wrap">
            <div className="w-9 h-9 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-700 shrink-0">
              <UserCheck className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-sm sm:text-base font-black text-slate-900 uppercase tracking-tight">
                  Presensi &amp; Pencari Partai Siap Main
                </h2>
                {isSyncing ? (
                  <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200">
                    <RefreshCw className="w-3 h-3 animate-spin" />
                    Menyimpan...
                  </span>
                ) : lastSyncedTime ? (
                  <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                    <CheckCircle2 className="w-3 h-3" />
                    Sync {lastSyncedTime} WIB
                  </span>
                ) : null}
              </div>
              <p className="text-xs text-slate-500">
                Centang peserta yang sudah datang di venue — sistem otomatis menampilkan semua partai yang bisa langsung main (termasuk maju jadwal dari hari lain).
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap shrink-0">
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              className="h-9 px-3 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-red-500"
              aria-label="Tanggal Presensi"
            />
            <button
              type="button"
              onClick={handleRefreshAll}
              disabled={isRefreshingAll}
              className="h-9 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold flex items-center gap-1.5 transition-colors"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isRefreshingAll ? "animate-spin" : ""}`} />
              <span>Refresh</span>
            </button>
            <button
              type="button"
              onClick={handleResetDateAttendance}
              disabled={checkedInKeys.size === 0}
              className="h-9 px-3 rounded-xl bg-white hover:bg-red-50 text-slate-600 hover:text-red-700 border border-slate-200 text-xs font-bold flex items-center gap-1.5 transition-colors disabled:opacity-40"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Reset Hari Ini</span>
            </button>
          </div>
        </div>

        {/* Quick Tournament Day Pills */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
          <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 shrink-0 mr-1">
            Hari Turnamen:
          </span>
          {TOURNAMENT_MATCH_DAYS.map((d) => {
            const isSelected = selectedDate === d.dateISO;
            return (
              <button
                key={d.dateISO}
                type="button"
                onClick={() => setSelectedDate(d.dateISO)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold whitespace-nowrap transition-all ${isSelected
                    ? "bg-slate-900 text-white shadow-2xs"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                  }`}
              >
                H{d.dayNumber} • {d.shortDayLabel}
              </button>
            );
          })}
        </div>
      </div>

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        <div className="bg-white rounded-2xl border border-slate-200 p-3.5 sm:p-4 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-black uppercase tracking-wider text-slate-400">
              Partai Selesai
            </span>
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="mt-1.5 flex items-baseline gap-1.5">
            <span className="text-2xl font-black text-slate-900">
              {matchStats.completedToday}
            </span>
            <span className="text-xs font-bold text-emerald-600">hari ini</span>
          </div>
          <p className="text-[11px] text-slate-500 mt-1 truncate">
            Total: <strong className="text-slate-700">{matchStats.completedTotal}</strong> /{" "}
            {matchStats.totalMatches} partai
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-3.5 sm:p-4 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-black uppercase tracking-wider text-slate-400">
              Peserta Hadir
            </span>
            <Users className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="mt-1.5 flex items-baseline gap-1.5">
            <span className="text-2xl font-black text-slate-900">{checkedInKeys.size}</span>
            <span className="text-xs font-bold text-slate-400">/ {athletes.length} atlet</span>
          </div>
          <p className="text-[11px] text-slate-500 mt-1">
            {athletes.length > 0
              ? `${Math.round((checkedInKeys.size / athletes.length) * 100)}% sudah check-in`
              : "Belum ada data undian"}
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setReadinessTab("ready");
            setMobilePanel("matches");
          }}
          className="text-left bg-emerald-50/70 hover:bg-emerald-50 rounded-2xl border border-emerald-200 p-3.5 sm:p-4 shadow-2xs transition-colors"
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-black uppercase tracking-wider text-emerald-700">
              Siap Panggil
            </span>
            <PlayCircle className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="mt-1.5 flex items-baseline gap-1.5">
            <span className="text-2xl font-black text-emerald-800">{readyMatchesAll.length}</span>
            <span className="text-xs font-bold text-emerald-600">partai</span>
          </div>
          <p className="text-[11px] text-emerald-700/90 mt-1 truncate">
            {readyTodayCount} hari ini • {readyOverdueCount} tunda • {readyAdvanceCount} maju
          </p>
        </button>

        <div className="bg-white rounded-2xl border border-slate-200 p-3.5 sm:p-4 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-black uppercase tracking-wider text-slate-400">
              Meja Kosong
            </span>
            <Layers className="w-4 h-4 text-red-600" />
          </div>
          <div className="mt-1.5 flex items-baseline gap-1.5">
            <span className="text-2xl font-black text-slate-900">{emptyTables.length}</span>
            <span className="text-xs font-bold text-slate-400">/ {totalTablesCount} meja</span>
          </div>
          <p className="text-[11px] text-slate-500 mt-1 truncate">
            {emptyTables.length > 0
              ? `Tersedia: Meja ${emptyTables.join(", ")}`
              : "Semua meja sedang LIVE"}
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setReadinessTab("almost");
            setMobilePanel("matches");
          }}
          className="text-left bg-white hover:bg-sky-50/40 rounded-2xl border border-slate-200 p-3.5 sm:p-4 shadow-2xs transition-colors"
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-black uppercase tracking-wider text-slate-400">
              Lawan Belum Datang
            </span>
            <Phone className="w-4 h-4 text-sky-600" />
          </div>
          <div className="mt-1.5 flex items-baseline gap-1.5">
            <span className="text-2xl font-black text-slate-900">{almostMatchesAll.length}</span>
            <span className="text-xs font-bold text-slate-400">partai</span>
          </div>
          <p className="text-[11px] text-slate-500 mt-1">
            {queuedMatchesAll.length} partai antre meja selesai
          </p>
        </button>
      </div>

      {/* Live Tables Occupancy Strip (Meja 1 - 6, open/close any table) */}
      <div className="bg-white rounded-2xl border border-slate-200 p-3.5 sm:p-4 shadow-2xs space-y-2.5">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2">
            <Radio className="w-4 h-4 text-red-600" />
            <h3 className="text-xs font-black uppercase tracking-wider text-slate-700">
              Status Meja Pertandingan ({totalTablesCount} Meja Aktif)
            </h3>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-[11px] font-bold text-slate-400">
              {liveMatches.length} LIVE • Atur Meja:
            </span>
            <div className="flex items-center gap-1">
              {[1, 2, 3, 4, 5, 6].map((tNum) => {
                const isOpen = effectiveActiveTables.includes(tNum);
                const isLive = liveTableNumbers.includes(tNum);
                return (
                  <button
                    key={tNum}
                    type="button"
                    disabled={isLive}
                    onClick={() => handleToggleTableOpen(tNum)}
                    title={
                      isLive
                        ? `Meja ${tNum} sedang dipakai LIVE`
                        : isOpen
                          ? `Klik untuk tutup Meja ${tNum}`
                          : `Klik untuk buka Meja ${tNum}`
                    }
                    className={`px-2 py-1 rounded-lg text-[11px] font-black border transition-all disabled:cursor-not-allowed ${isLive
                        ? "bg-red-600 text-white border-red-600"
                        : isOpen
                          ? tNum === 6
                            ? "bg-indigo-600 text-white border-indigo-600 hover:bg-indigo-700"
                            : "bg-slate-900 text-white border-slate-900 hover:bg-slate-700"
                          : "bg-slate-100 text-slate-400 border-slate-200 line-through hover:bg-emerald-50 hover:text-emerald-700 hover:border-emerald-200 hover:no-underline"
                      }`}
                  >
                    M{tNum}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {tablesStatus.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 p-6 text-center text-xs font-bold text-slate-500">
            Semua meja sedang ditutup. Klik tombol M1–M6 di kanan atas untuk membuka meja kembali.
          </div>
        ) : (
          <div
            className={`grid grid-cols-1 sm:grid-cols-2 gap-2.5 ${totalTablesCount >= 6
                ? "lg:grid-cols-6"
                : totalTablesCount === 5
                  ? "lg:grid-cols-5"
                  : totalTablesCount === 4
                    ? "lg:grid-cols-4"
                    : totalTablesCount === 3
                      ? "lg:grid-cols-3"
                      : "lg:grid-cols-2"
              }`}
          >
            {tablesStatus.map((tbl) => {
              const activeMatch = tbl.liveMatches[0];
              return (
                <div
                  key={tbl.tableNumber}
                  className={`rounded-xl border p-3 transition-all ${tbl.isOccupied
                      ? "bg-red-50/60 border-red-200"
                      : tbl.tableNumber === 6
                        ? "bg-indigo-50/40 border-indigo-200/80"
                        : "bg-emerald-50/40 border-emerald-200/80"
                    }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs font-black text-slate-900">
                        Meja {tbl.tableNumber}
                      </span>
                      {tbl.tableNumber === 6 && (
                        <span className="px-1.5 py-0.2 rounded text-[9px] font-black uppercase bg-indigo-100 text-indigo-700">
                          Extend
                        </span>
                      )}
                    </div>
                    {tbl.isOccupied ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black bg-red-600 text-white">
                        <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />
                        LIVE
                      </span>
                    ) : (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-emerald-100 text-emerald-700">
                        KOSONG
                      </span>
                    )}
                  </div>

                  {activeMatch ? (
                    <div className="mt-2 space-y-1.5">
                      <p className="text-[10px] font-bold text-red-700 truncate">
                        {CATEGORY_META[activeMatch.category].shortLabel} • {activeMatch.groupName}
                      </p>
                      <p className="text-[11px] font-bold text-slate-800 leading-tight line-clamp-2">
                        {activeMatch.team1Players.map((p) => p.displayName).join(" & ")}{" "}
                        <span className="text-red-600 font-black">
                          ({activeMatch.score1}-{activeMatch.score2})
                        </span>{" "}
                        {activeMatch.team2Players.map((p) => p.displayName).join(" & ")}
                      </p>
                      <button
                        type="button"
                        onClick={() => openScoreModal(activeMatch)}
                        className="w-full mt-1 py-1.5 px-2 rounded-lg bg-white hover:bg-emerald-600 hover:text-white text-slate-800 border border-red-200 hover:border-emerald-600 text-[11px] font-black transition-colors"
                      >
                        Input Skor / Selesai
                      </button>
                    </div>
                  ) : (
                    <div className="mt-2 space-y-2">
                      {readyMatchesAll[0] ? (
                        <>
                          <p className="text-[10px] font-black uppercase text-emerald-700">
                            Berikutnya: Antrian #1
                          </p>
                          <p className="text-[11px] font-bold text-slate-700 leading-tight line-clamp-2">
                            {readyMatchesAll[0].team1Players.map((p) => p.displayName).join(" & ")}{" "}
                            <span className="text-slate-400">vs</span>{" "}
                            {readyMatchesAll[0].team2Players.map((p) => p.displayName).join(" & ")}
                          </p>
                          <button
                            type="button"
                            disabled={startingMatchUid === readyMatchesAll[0].uid}
                            onClick={() => handleStartMatchClick(readyMatchesAll[0], tbl.tableNumber)}
                            className="w-full py-1.5 px-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-black transition-colors flex items-center justify-center gap-1 disabled:opacity-50"
                          >
                            {startingMatchUid === readyMatchesAll[0].uid ? (
                              <RefreshCw className="w-3 h-3 animate-spin" />
                            ) : (
                              <PlayCircle className="w-3.5 h-3.5" />
                            )}
                            <span>Panggil ke Meja {tbl.tableNumber}</span>
                          </button>
                        </>
                      ) : (
                        <p className="text-[11px] text-emerald-700/80 font-medium">
                          Kosong — belum ada antrian siap main
                        </p>
                      )}
                      <button
                        type="button"
                        onClick={() => handleToggleTableOpen(tbl.tableNumber)}
                        className="w-full py-1 rounded-lg text-[10px] font-bold text-slate-400 hover:text-red-600 hover:bg-red-50/70 transition-colors"
                      >
                        Tutup Meja {tbl.tableNumber}
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Mobile Sub-View Switcher (< lg) */}
      <div className="grid grid-cols-2 lg:hidden p-1 bg-slate-100 rounded-xl border border-slate-200 gap-1">
        <button
          type="button"
          onClick={() => setMobilePanel("matches")}
          className={`py-2.5 rounded-lg text-xs font-black flex items-center justify-center gap-1.5 transition-all ${mobilePanel === "matches"
              ? "bg-white text-slate-900 shadow-2xs"
              : "text-slate-600"
            }`}
        >
          <PlayCircle className="w-4 h-4 text-emerald-600" />
          <span>Partai Siap ({readyMatchesAll.length})</span>
        </button>
        <button
          type="button"
          onClick={() => setMobilePanel("checkin")}
          className={`py-2.5 rounded-lg text-xs font-black flex items-center justify-center gap-1.5 transition-all ${mobilePanel === "checkin"
              ? "bg-white text-slate-900 shadow-2xs"
              : "text-slate-600"
            }`}
        >
          <UserCheck className="w-4 h-4 text-red-600" />
          <span>Presensi ({checkedInKeys.size}/{athletes.length})</span>
        </button>
      </div>

      {/* Main 2-Column Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* LEFT COLUMN (5 cols): Participant Check-In List */}
        <div
          className={`lg:col-span-5 bg-white rounded-3xl border border-slate-200 shadow-2xs overflow-hidden ${mobilePanel === "checkin" ? "block" : "hidden lg:block"
            }`}
        >
          <div className="p-4 border-b border-slate-100 space-y-3 bg-slate-50/70">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <h3 className="text-sm font-black text-slate-900 uppercase tracking-tight flex items-center gap-2">
                <UserCheck className="w-4 h-4 text-emerald-600" />
                <span>Daftar Presensi Peserta</span>
              </h3>
              <div className="flex items-center gap-1.5">
                <div className="flex items-center bg-slate-200/70 p-0.5 rounded-lg text-[10px] font-bold">
                  <button
                    type="button"
                    onClick={() => setAthleteGroupMode("schedule")}
                    className={`px-2 py-0.5 rounded-md transition-all ${athleteGroupMode === "schedule"
                        ? "bg-white text-slate-900 shadow-2xs font-black"
                        : "text-slate-600 hover:text-slate-900"
                      }`}
                  >
                    Urut Jadwal
                  </button>
                  <button
                    type="button"
                    onClick={() => setAthleteGroupMode("bidang")}
                    className={`px-2 py-0.5 rounded-md transition-all ${athleteGroupMode === "bidang"
                        ? "bg-white text-slate-900 shadow-2xs font-black"
                        : "text-slate-600 hover:text-slate-900"
                      }`}
                  >
                    Per Bidang
                  </button>
                </div>
                <span className="text-xs font-black text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full">
                  {checkedInKeys.size}/{athletes.length}
                </span>
              </div>
            </div>

            {/* Search Input */}
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={athleteSearch}
                onChange={(e) => setAthleteSearch(e.target.value)}
                placeholder="Cari nama peserta atau bidang..."
                className="w-full h-10 pl-9 pr-8 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-red-500"
              />
              {athleteSearch && (
                <button
                  type="button"
                  onClick={() => setAthleteSearch("")}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {/* Bidang Dropdown + Status Pills */}
            <div className="flex items-center gap-2 flex-wrap">
              <select
                value={selectedBidangFilter}
                onChange={(e) => setSelectedBidangFilter(e.target.value)}
                className="flex-1 min-w-[140px] h-8 px-2.5 rounded-lg border border-slate-200 bg-white text-xs font-bold text-slate-700 focus:outline-none focus:ring-2 focus:ring-red-500"
              >
                <option value="ALL">Semua Bidang ({bidangList.length})</option>
                {bidangList.map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))}
              </select>

              <div className="flex items-center bg-slate-200/70 p-0.5 rounded-lg text-[11px] font-bold">
                {(
                  [
                    { key: "all", label: "Semua" },
                    { key: "absent", label: "Belum" },
                    { key: "present", label: "Hadir" },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => setPresenceFilter(opt.key)}
                    className={`px-2.5 py-1 rounded-md transition-all ${presenceFilter === opt.key
                        ? "bg-white text-slate-900 shadow-2xs font-black"
                        : "text-slate-600 hover:text-slate-900"
                      }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
            {/* Bulk Action Strip: Flag All Absent */}
            <div className="flex items-center justify-between gap-2 pt-0.5">
              <span className="text-[11px] font-semibold text-slate-500">
                {checkedInKeys.size > 0
                  ? `${checkedInKeys.size} peserta sedang ditandai hadir`
                  : "Semua peserta berstatus tidak hadir"}
              </span>
              <button
                type="button"
                disabled={checkedInKeys.size === 0}
                onClick={handleResetDateAttendance}
                className="px-2.5 py-1 rounded-lg bg-white hover:bg-red-50 text-red-600 border border-red-200 text-[11px] font-black flex items-center gap-1 transition-colors disabled:opacity-40 disabled:cursor-not-allowed shrink-0"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Reset Kehadiran</span>
              </button>
            </div>
          </div>

          {/* Athlete Check-in List */}
          <div className="max-h-[72vh] overflow-y-auto divide-y divide-slate-100">
            {isLoadingAttendance ? (
              <div className="p-8 text-center text-xs font-bold text-slate-400">
                <RefreshCw className="w-5 h-5 animate-spin mx-auto mb-2 text-slate-400" />
                Memuat data presensi...
              </div>
            ) : filteredAthleteGroups.length === 0 ? (
              <div className="p-8 text-center text-xs font-bold text-slate-400">
                Tidak ada peserta yang cocok dengan filter.
              </div>
            ) : (
              filteredAthleteGroups.map((group) => {
                const isCollapsed = Boolean(collapsedGroups[group.key]);
                const allPresentInGroup =
                  group.presentCount === group.items.length && group.items.length > 0;
                return (
                  <div key={group.key} className="bg-white">
                    {/* Group Header (Schedule Day or Bidang) */}
                    <div className="px-4 py-2.5 bg-slate-50/90 flex items-center justify-between gap-2 sticky top-0 z-10 border-b border-slate-100">
                      <button
                        type="button"
                        onClick={() =>
                          setCollapsedGroups((prev) => ({
                            ...prev,
                            [group.key]: !prev[group.key],
                          }))
                        }
                        className="flex items-center gap-1.5 min-w-0 text-left"
                      >
                        {isCollapsed ? (
                          <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        ) : (
                          <ChevronUp className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        )}
                        <span className="text-xs font-black text-slate-800 truncate">
                          {group.title}
                        </span>
                        {group.badge === "today" && (
                          <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[9px] font-black uppercase shrink-0">
                            Hari Ini
                          </span>
                        )}
                        {group.badge === "overdue" && (
                          <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[9px] font-black uppercase shrink-0">
                            Tertunda
                          </span>
                        )}
                        <span className="text-[10px] font-bold text-slate-500 shrink-0">
                          ({group.presentCount}/{group.items.length})
                        </span>
                      </button>

                      {group.bidangName && (
                        <button
                          type="button"
                          onClick={() =>
                            toggleBidangPresence(group.bidangName!, !allPresentInGroup)
                          }
                          className={`px-2 py-1 rounded-lg text-[10px] font-black transition-colors shrink-0 ${allPresentInGroup
                              ? "bg-slate-200 hover:bg-red-100 text-slate-700 hover:text-red-700"
                              : "bg-emerald-100 hover:bg-emerald-200 text-emerald-800"
                            }`}
                        >
                          {allPresentInGroup ? "Batal Semua" : "Hadir Semua"}
                        </button>
                      )}
                    </div>

                    {/* Athletes in Group */}
                    {!isCollapsed && (
                      <div className="divide-y divide-slate-100/80">
                        {group.items.map((athlete) => {
                          const record = attendanceRecords[athlete.athleteKey];
                          const isPresent = Boolean(record?.checkedIn);
                          const shortTime = athlete.nextMatchTimeLabel
                            ? athlete.nextMatchTimeLabel.split("–")[0].split("-")[0].trim()
                            : null;
                          return (
                            <button
                              key={athlete.athleteKey}
                              type="button"
                              onClick={() => toggleAthletePresence(athlete)}
                              className={`w-full px-4 py-2.5 flex items-center justify-between gap-3 text-left transition-colors ${isPresent
                                  ? "bg-emerald-50/40 hover:bg-emerald-50/80"
                                  : "bg-white hover:bg-slate-50"
                                }`}
                            >
                              <div className="flex items-center gap-3 min-w-0">
                                <div
                                  className={`w-6 h-6 rounded-lg flex items-center justify-center shrink-0 border transition-all ${isPresent
                                      ? "bg-emerald-600 border-emerald-600 text-white shadow-2xs"
                                      : "bg-white border-slate-300 text-transparent"
                                    }`}
                                >
                                  <Check className="w-4 h-4 stroke-[3]" />
                                </div>
                                <div className="min-w-0">
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    <span
                                      className={`text-xs font-bold truncate ${isPresent ? "text-emerald-950 font-black" : "text-slate-800"
                                        }`}
                                    >
                                      {athlete.displayName}
                                    </span>
                                    {athlete.liveTable !== null && (
                                      <span className="px-1.5 py-0.5 rounded bg-red-600 text-white text-[9px] font-black uppercase">
                                        Main Meja {athlete.liveTable || "?"}
                                      </span>
                                    )}
                                  </div>
                                  <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
                                    {shortTime && (
                                      <span className="px-1.5 py-0.2 rounded text-[9px] font-black bg-slate-900 text-white">
                                        {shortTime}
                                      </span>
                                    )}
                                    {athleteGroupMode === "schedule" && (
                                      <span className="text-[10px] font-bold text-slate-600 truncate max-w-[140px]">
                                        {athlete.bidangName}
                                      </span>
                                    )}
                                    {athlete.categories.map((cat) => (
                                      <span
                                        key={cat}
                                        className={`px-1.5 py-0.2 rounded text-[9px] font-bold border ${CATEGORY_META[cat].badgeClass}`}
                                      >
                                        {CATEGORY_META[cat].shortLabel}
                                      </span>
                                    ))}
                                    <span className="text-[10px] text-slate-400 font-semibold">
                                      Sisa {athlete.remainingMatchesCount}
                                    </span>
                                  </div>
                                </div>
                              </div>

                              <div className="text-right shrink-0">
                                {isPresent ? (
                                  <span className="block text-[10px] font-black text-emerald-700">
                                    HADIR
                                  </span>
                                ) : (
                                  <span className="block text-[10px] font-bold text-slate-400">
                                    Belum
                                  </span>
                                )}
                                {isPresent && record?.checkedInAt && (
                                  <span className="block text-[9px] font-mono text-emerald-600/80">
                                    {formatTimeWIB(record.checkedInAt)}
                                  </span>
                                )}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* RIGHT COLUMN (7 cols): Available / Ready Matches Finder */}
        <div
          className={`lg:col-span-7 space-y-4 ${mobilePanel === "matches" ? "block" : "hidden lg:block"
            }`}
        >
          {/* Readiness Sub-Tabs & Filters */}
          <div className="bg-white rounded-3xl border border-slate-200 p-4 shadow-2xs space-y-3">
            {/* Readiness Tabs */}
            <div className="grid grid-cols-3 gap-1.5 p-1 bg-slate-100 rounded-2xl">
              <button
                type="button"
                onClick={() => setReadinessTab("ready")}
                className={`py-2 px-2 rounded-xl text-xs font-black flex items-center justify-center gap-1.5 transition-all ${readinessTab === "ready"
                    ? "bg-emerald-600 text-white shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                  }`}
              >
                <PlayCircle className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">Antrian Siap</span>
                <span
                  className={`px-1.5 py-0.2 rounded-full text-[10px] ${readinessTab === "ready"
                      ? "bg-white/20 text-white"
                      : "bg-emerald-100 text-emerald-700"
                    }`}
                >
                  {readyMatchesAll.length}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setReadinessTab("queued")}
                className={`py-2 px-2 rounded-xl text-xs font-black flex items-center justify-center gap-1.5 transition-all ${readinessTab === "queued"
                    ? "bg-amber-500 text-white shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                  }`}
              >
                <Clock className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">Antre Meja</span>
                <span
                  className={`px-1.5 py-0.2 rounded-full text-[10px] ${readinessTab === "queued"
                      ? "bg-white/20 text-white"
                      : "bg-amber-100 text-amber-800"
                    }`}
                >
                  {queuedMatchesAll.length}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setReadinessTab("almost")}
                className={`py-2 px-2 rounded-xl text-xs font-black flex items-center justify-center gap-1.5 transition-all ${readinessTab === "almost"
                    ? "bg-sky-600 text-white shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                  }`}
              >
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">Lawan Belum Datang</span>
                <span
                  className={`px-1.5 py-0.2 rounded-full text-[10px] ${readinessTab === "almost"
                      ? "bg-white/20 text-white"
                      : "bg-sky-100 text-sky-700"
                    }`}
                >
                  {almostMatchesAll.length}
                </span>
              </button>
            </div>

            {/* Filter Row: Schedule Bucket + Category + Match Search */}
            <div className="space-y-2">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 flex items-center gap-1 mr-1">
                  <Filter className="w-3 h-3" />
                  Jadwal:
                </span>
                {(
                  [
                    { key: "all", label: "Semua Hari" },
                    { key: "overdue", label: "Tertunda" },
                    { key: "today", label: "Hari Ini" },
                    { key: "advance", label: "Maju Jadwal (Hari Lain)" },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => setScheduleFilter(item.key)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all ${scheduleFilter === item.key
                        ? "bg-slate-900 text-white"
                        : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                      }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                <div className="flex items-center gap-1 flex-wrap">
                  {(
                    [
                      { key: "all", label: "Semua Kategori" },
                      { key: "ganda-putra", label: "Ganda" },
                      { key: "single-putra", label: "Single Pa" },
                      { key: "single-putri", label: "Single Pi" },
                    ] as const
                  ).map((cat) => (
                    <button
                      key={cat.key}
                      type="button"
                      onClick={() => setCategoryFilter(cat.key)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all ${categoryFilter === cat.key
                          ? "bg-red-600 text-white"
                          : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                        }`}
                    >
                      {cat.label}
                    </button>
                  ))}
                </div>

                <div className="relative flex-1 min-w-[160px]">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={matchSearch}
                    onChange={(e) => setMatchSearch(e.target.value)}
                    placeholder="Filter nama/tim/grup..."
                    className="w-full h-8 pl-8 pr-3 rounded-lg border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-red-500"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Match List */}
          {visibleMatches.length === 0 ? (
            <div className="bg-white rounded-3xl border border-dashed border-slate-300 p-10 text-center space-y-2">
              <div className="w-12 h-12 rounded-2xl bg-slate-100 flex items-center justify-center mx-auto text-slate-400">
                {readinessTab === "ready" ? (
                  <PlayCircle className="w-6 h-6" />
                ) : readinessTab === "queued" ? (
                  <Clock className="w-6 h-6" />
                ) : (
                  <Users className="w-6 h-6" />
                )}
              </div>
              <p className="text-sm font-black text-slate-700">
                {checkedInKeys.size === 0
                  ? "Belum ada peserta yang di-check-in"
                  : readinessTab === "ready"
                    ? "Belum ada partai yang siap dipanggil saat ini"
                    : readinessTab === "queued"
                      ? "Tidak ada partai yang sedang mengantre meja"
                      : "Tidak ada partai yang menunggu lawan"}
              </p>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                {checkedInKeys.size === 0
                  ? "Mulai centang kehadiran peserta di panel Daftar Presensi. Begitu kedua tim/pemain hadir, partai mereka langsung muncul di sini — termasuk partai dari jadwal hari lain!"
                  : "Coba ubah filter hari/kategori, atau tandai kehadiran peserta lain di panel presensi."}
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {visibleMatches.map((match, idx) => {
                const chosenTable = getDefaultTableForMatch(match);
                const isStarting = startingMatchUid === match.uid;
                const catMeta = CATEGORY_META[match.category];
                const queueNumber =
                  match.readiness === "ready"
                    ? readyMatchesAll.findIndex((m) => m.uid === match.uid) + 1
                    : idx + 1;

                return (
                  <div
                    key={match.uid}
                    className={`bg-white rounded-2xl border p-4 shadow-2xs transition-all space-y-3 ${match.readiness === "ready"
                        ? queueNumber === 1
                          ? "border-emerald-400 ring-1 ring-emerald-200/70"
                          : "border-emerald-200 hover:border-emerald-300"
                        : match.readiness === "queued"
                          ? "border-amber-200"
                          : "border-slate-200"
                      }`}
                  >
                    {/* Card Header: Queue Number + Category + Group + Schedule Bucket */}
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {match.readiness === "ready" && (
                          <span
                            className={`px-2 py-0.5 rounded-md text-[10px] font-black uppercase ${queueNumber === 1
                                ? "bg-emerald-600 text-white"
                                : "bg-slate-900 text-white"
                              }`}
                          >
                            Antrian #{queueNumber}
                          </span>
                        )}
                        <span
                          className={`px-2 py-0.5 rounded-md text-[10px] font-black border ${catMeta.badgeClass}`}
                        >
                          {catMeta.label}
                        </span>
                        <span className="px-2 py-0.5 rounded-md text-[10px] font-black bg-slate-100 text-slate-700">
                          {match.groupName}
                        </span>
                        {renderScheduleBadge(match)}
                      </div>

                      <span className="text-[11px] font-black text-slate-500">
                        Hadir {match.presentCount}/{match.requiredCount}
                      </span>
                    </div>

                    {/* Teams & Individual Players */}
                    <div className="grid grid-cols-1 sm:grid-cols-11 gap-2 items-center bg-slate-50/80 rounded-xl p-3 border border-slate-100">
                      {/* Team 1 */}
                      <div className="sm:col-span-5 space-y-1">
                        <p className="text-xs font-black text-slate-900 leading-snug">
                          {match.team1Name}
                        </p>
                        <div className="flex flex-wrap gap-1">
                          {match.team1Players.map((p) => (
                            <span
                              key={p.athleteKey}
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold border ${p.isBusy
                                  ? "bg-amber-50 text-amber-800 border-amber-200"
                                  : p.isPresent
                                    ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                                    : "bg-red-50 text-red-700 border-red-200"
                                }`}
                            >
                              {p.isBusy ? (
                                <Clock className="w-3 h-3 shrink-0" />
                              ) : p.isPresent ? (
                                <CheckCircle2 className="w-3 h-3 shrink-0" />
                              ) : (
                                <X className="w-3 h-3 shrink-0" />
                              )}
                              <span>{p.displayName}</span>
                              {p.isBusy && p.busyTable ? (
                                <span className="text-[9px] font-black">(M{p.busyTable})</span>
                              ) : null}
                            </span>
                          ))}
                        </div>
                      </div>

                      {/* VS Divider */}
                      <div className="sm:col-span-1 flex items-center justify-center">
                        <span className="px-2 py-0.5 rounded-full bg-slate-200 text-slate-600 text-[10px] font-black">
                          VS
                        </span>
                      </div>

                      {/* Team 2 */}
                      <div className="sm:col-span-5 space-y-1">
                        <p className="text-xs font-black text-slate-900 leading-snug">
                          {match.team2Name}
                        </p>
                        <div className="flex flex-wrap gap-1">
                          {match.team2Players.map((p) => (
                            <span
                              key={p.athleteKey}
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold border ${p.isBusy
                                  ? "bg-amber-50 text-amber-800 border-amber-200"
                                  : p.isPresent
                                    ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                                    : "bg-red-50 text-red-700 border-red-200"
                                }`}
                            >
                              {p.isBusy ? (
                                <Clock className="w-3 h-3 shrink-0" />
                              ) : p.isPresent ? (
                                <CheckCircle2 className="w-3 h-3 shrink-0" />
                              ) : (
                                <X className="w-3 h-3 shrink-0" />
                              )}
                              <span>{p.displayName}</span>
                              {p.isBusy && p.busyTable ? (
                                <span className="text-[9px] font-black">(M{p.busyTable})</span>
                              ) : null}
                            </span>
                          ))}
                        </div>
                      </div>
                    </div>

                    {/* Action Footer based on readiness */}
                    {match.readiness === "ready" && (
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pt-0.5">
                        {emptyTables.length > 0 && chosenTable !== null ? (
                          <>
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="text-[11px] font-bold text-slate-500">
                                Meja Kosong:
                              </span>
                              {emptyTables.map((tNum) => {
                                const isChosen = chosenTable === tNum;
                                return (
                                  <button
                                    key={tNum}
                                    type="button"
                                    onClick={() =>
                                      setSelectedTableByMatch((prev) => ({
                                        ...prev,
                                        [match.uid]: tNum,
                                      }))
                                    }
                                    className={`px-2.5 py-1 rounded-lg text-[11px] font-black border transition-all ${isChosen
                                        ? "bg-slate-900 text-white border-slate-900"
                                        : "bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100"
                                      }`}
                                    title={`Meja ${tNum} kosong dan siap dipakai`}
                                  >
                                    Meja {tNum}
                                  </button>
                                );
                              })}
                            </div>

                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => onJumpToMatch(match)}
                                className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold flex items-center gap-1 transition-colors"
                              >
                                <span>Tab Skor</span>
                                <ArrowUpRight className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                disabled={isStarting}
                                onClick={() => handleStartMatchClick(match, chosenTable)}
                                className="flex-1 sm:flex-none px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 active:scale-[0.98] text-white text-xs font-black uppercase tracking-wider flex items-center justify-center gap-1.5 shadow-xs transition-all disabled:opacity-50"
                              >
                                {isStarting ? (
                                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                  <PlayCircle className="w-4 h-4" />
                                )}
                                <span>Masuk Meja {chosenTable}</span>
                              </button>
                            </div>
                          </>
                        ) : (
                          <div className="w-full flex items-center justify-between gap-2 flex-wrap bg-amber-50/70 border border-amber-200/80 rounded-xl px-3 py-2">
                            <span className="text-xs font-bold text-amber-900 flex items-center gap-1.5">
                              <Clock className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                              Semua meja (1–{totalTablesCount}) sedang LIVE — masuk Antrian #{queueNumber}, langsung main begitu ada meja selesai.
                            </span>
                            <button
                              type="button"
                              onClick={() => onJumpToMatch(match)}
                              className="px-2.5 py-1 rounded-lg bg-white hover:bg-slate-100 text-slate-700 border border-amber-200 text-[11px] font-bold flex items-center gap-1 shrink-0"
                            >
                              <span>Tab Skor</span>
                              <ArrowUpRight className="w-3 h-3" />
                            </button>
                          </div>
                        )}
                      </div>
                    )}

                    {match.readiness === "queued" && (
                      <div className="flex items-center justify-between gap-2 flex-wrap bg-amber-50/70 border border-amber-200/80 rounded-xl px-3 py-2">
                        <p className="text-xs font-bold text-amber-900 flex items-center gap-1.5">
                          <Clock className="w-4 h-4 text-amber-600 shrink-0" />
                          <span>
                            Semua pemain sudah hadir, menunggu{" "}
                            {match.busyPlayers
                              .map((p) => `${p.displayName} (Meja ${p.busyTable || "?"})`)
                              .join(", ")}{" "}
                            selesai bermain.
                          </span>
                        </p>
                      </div>
                    )}

                    {match.readiness === "almost" && match.missingPlayers.length > 0 && (
                      <div className="space-y-1.5 bg-sky-50/70 border border-sky-200/80 rounded-xl px-3 py-2.5">
                        <p className="text-[11px] font-black uppercase tracking-wider text-sky-800">
                          Menunggu Lawan ({match.missingPlayers.length} orang belum hadir):
                        </p>
                        <div className="space-y-1.5">
                          {match.missingPlayers.map((mp) => (
                            <div
                              key={mp.athleteKey}
                              className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5"
                            >
                              <p className="text-xs font-bold text-sky-950 truncate">
                                <span className="font-black">{mp.displayName}</span>{" "}
                                <span className="text-sky-700 font-semibold">
                                  ({mp.bidangName})
                                </span>
                              </p>
                              <div className="flex items-center gap-1.5 shrink-0">
                                {mp.phone && (
                                  <a
                                    href={buildWhatsAppLink(
                                      mp.phone,
                                      `Halo ${mp.displayName}, lawan tanding untuk partai ${match.categoryLabel} (${match.team1Name} vs ${match.team2Name}) sudah hadir lengkap di venue TI Billiard Cup 2026. Bisa segera merapat ke meja pertandingan? Terima kasih!`
                                    )}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-black flex items-center gap-1 transition-colors"
                                  >
                                    <Phone className="w-3 h-3" />
                                    <span>WA</span>
                                  </a>
                                )}
                                <button
                                  type="button"
                                  onClick={() => toggleAthletePresence(mp)}
                                  className="px-2.5 py-1 rounded-lg bg-white hover:bg-emerald-50 text-emerald-700 border border-emerald-300 text-[11px] font-black transition-colors"
                                >
                                  + Tandai Hadir
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
