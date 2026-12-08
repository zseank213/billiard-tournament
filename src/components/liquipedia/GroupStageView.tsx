"use client";

import React, { useState, useEffect, useMemo } from "react";
import { ParticipantTeam, GroupStageData, GroupTeamStanding } from "@/types/tournament";
import { getGroupStageDraws } from "@/app/actions/groupStage";
import { getPrintedScheduleTables } from "@/lib/schedule-generator";
import {
  getCategoryGroupLetters,
  generateRoundRobinPairs,
  isTwoGroupCategory,
  getDefendingChampionBadge,
} from "@/lib/tournament-calc";
import {
  Trophy,
  TableProperties,
  Users2,
  User,
  ShieldCheck,
  CheckCircle2,
  Calendar,
  Clock,
  Sparkles,
  AlertCircle,
  Search,
  Gamepad2,
} from "lucide-react";

interface CategoryStageConfig {
  id: string;
  title: string;
  subtitle: string;
  badge: string;
  badgeColor: string;
  icon: typeof Trophy;
}

export const STORAGE_KEY_ROULETTE = "ti_billiard_drawn_groups_v3_";

export const GroupStageView: React.FC = () => {
  const [isLoading, setIsLoading] = useState(true);
  const [drawnGroupsMap, setDrawnGroupsMap] = useState<Record<string, GroupStageData[]>>({});
  const [activeView, setActiveView] = useState<"standings" | "schedule">("standings");
  const [selectedDay, setSelectedDay] = useState<string>("all");
  const [selectedTableFilter, setSelectedTableFilter] = useState<number | "all">("all");
  const [selectedCatFilter, setSelectedCatFilter] = useState<string>("all");
  const [scheduleSearch, setScheduleSearch] = useState<string>("");
  const [scheduleTableMode, setScheduleTableMode] = useState<"matrix" | "list">("matrix");

  const categories: CategoryStageConfig[] = [
    {
      id: "ganda-putra",
      title: "Kategori Ganda (Campuran / Bebas)",
      subtitle: "Maksimal 2 Tim / Bidang • Boleh Campuran Putra-Putri, Putra-Putra, Putri-Putri • Piala Bergilir DirRen",
      badge: "Piala Bergilir Utama",
      badgeColor: "bg-red-50 text-red-700 border-red-200",
      icon: Users2,
    },
    {
      id: "single-putra",
      title: "Kategori Single Putra",
      subtitle: "1 Tim (1 Atlet) / Bidang • 20 Atlet Antar Bidang Ganesha Operation",
      badge: "Trophy Tetap Juara 1, 2, 3",
      badgeColor: "bg-amber-50 text-amber-800 border-amber-200",
      icon: User,
    },
    {
      id: "single-putri",
      title: "Kategori Single Putri",
      subtitle: "Format 2 Grup (A & B) • Top 2 Masing-masing Grup Langsung ke Semifinal (4 Besar)",
      badge: "2 Grup → Semifinal",
      badgeColor: "bg-rose-50 text-rose-700 border-rose-200",
      icon: User,
    },
  ];

  // Fetch saved drawings from Supabase server with localStorage fallback
  useEffect(() => {
    let isMounted = true;
    setIsLoading(true);

    getGroupStageDraws()
      .then((res) => {
        if (!isMounted) return;
        const restored: Record<string, GroupStageData[]> = { ...(res.draws || {}) };

        // Only fallback to localStorage if Supabase is offline / not configured
        if (!res.isLiveSupabase && typeof window !== "undefined") {
          categories.forEach((cat) => {
            if (!restored[cat.id]) {
              try {
                const saved = localStorage.getItem(`${STORAGE_KEY_ROULETTE}${cat.id}`);
                const expectedLen = getCategoryGroupLetters(cat.id).length;
                if (saved) {
                  const parsed = JSON.parse(saved);
                  if (Array.isArray(parsed) && parsed.length === expectedLen) {
                    restored[cat.id] = parsed;
                  }
                }
              } catch (e) {
                console.warn("Failed reading saved draw from localStorage:", e);
              }
            }
          });
        } else if (res.isLiveSupabase && typeof window !== "undefined") {
          // When connected to live Supabase, server is the single source of truth.
          // Clear any local cache for categories that are empty on server (e.g. after a reset/delete)
          categories.forEach((cat) => {
            if (!restored[cat.id]) {
              try {
                localStorage.removeItem(`${STORAGE_KEY_ROULETTE}${cat.id}`);
              } catch (e) {}
            }
          });
        }

        setDrawnGroupsMap(restored);
        setIsLoading(false);
      })
      .catch((err) => {
        console.warn("Failed fetching draws from server:", err);
        // Fallback to localStorage on error
        if (typeof window !== "undefined") {
          const restored: Record<string, GroupStageData[]> = {};
          categories.forEach((cat) => {
            try {
              const saved = localStorage.getItem(`${STORAGE_KEY_ROULETTE}${cat.id}`);
              const expectedLen = getCategoryGroupLetters(cat.id).length;
              if (saved) {
                const parsed = JSON.parse(saved);
                if (Array.isArray(parsed) && parsed.length === expectedLen) {
                  restored[cat.id] = parsed;
                }
              }
            } catch (e) {}
          });
          if (isMounted) setDrawnGroupsMap(restored);
        }
        if (isMounted) setIsLoading(false);
      });

    return () => {
      isMounted = false;
    };
  }, []);

  // Helper to generate default groups with TBD slots (2 groups A & B for Single Putri, 4 groups A-D for others)
  const generateDefaultGroups = (categoryKey: string): GroupStageData[] => {
    const groupLetters = getCategoryGroupLetters(categoryKey);
    const isTwoGroup = isTwoGroupCategory(categoryKey);

    return groupLetters.map((letter) => {
      const slotCount = isTwoGroup ? (letter === "A" ? 6 : 5) : 5;
      const standings: GroupTeamStanding[] = Array.from({ length: slotCount }, (_, idx) => ({
        pos: idx + 1,
        teamId: `${categoryKey}-${letter.toLowerCase()}-slot-${idx + 1}`,
        teamName: "TBD",
        shortName: "TBD",
        matchesPlayed: 0,
        seriesWon: 0,
        seriesLost: 0,
        racksWon: 0,
        racksLost: 0,
        rackDiff: 0,
        points: 0,
        status: null,
      }));

      const roundRobinPairs = generateRoundRobinPairs(slotCount);

      const matches = roundRobinPairs.map(([t1, t2], mIdx) => ({
        id: `${categoryKey}-${letter}-m${mIdx + 1}`,
        team1: "TBD",
        team2: "TBD",
        score1: 0,
        score2: 0,
        status: "upcoming" as const,
      }));

      return {
        groupId: `${categoryKey}-group-${letter.toLowerCase()}`,
        groupName: `Grup ${letter} — Babak Penyisihan`,
        standings,
        matches,
      };
    });
  };

  const renderGroupTable = (group: GroupStageData, categoryId: string) => {
    const isTwoGroup = isTwoGroupCategory(categoryId);
    const eliminatedPositions =
      group.standings.length > 2
        ? Array.from({ length: group.standings.length - 2 }, (_, i) => i + 3).join(", ")
        : "3+";
    return (
      <div
        key={group.groupId}
        className="bg-white rounded-3xl border border-slate-200/90 shadow-sm overflow-hidden flex flex-col justify-between"
      >
        {/* Table Header Banner */}
        <div className="p-3.5 sm:p-4 bg-slate-50 text-slate-900 flex items-center justify-between border-b border-slate-200">
          <div>
            <span className="text-[9px] sm:text-[10px] font-black uppercase tracking-wider text-red-700 bg-red-100/80 px-2 py-0.5 rounded-full border border-red-200">
              Babak Penyisihan
            </span>
            <h3 className="text-sm sm:text-base font-black mt-1 text-slate-900 tracking-tight">
              {group.groupName}
            </h3>
          </div>
          <span className="text-[11px] sm:text-xs font-bold text-slate-600 bg-white px-2.5 sm:px-3 py-1 rounded-xl border border-slate-200 shadow-2xs">
            {group.standings.length} Tim
          </span>
        </div>

        {/* Standings Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse min-w-[340px]">
            <thead>
              <tr className="bg-slate-100/70 text-slate-600 text-[10px] font-black uppercase tracking-wider border-b border-slate-200">
                <th className="py-2.5 sm:py-3 px-2 sm:px-4 w-7 sm:w-10 text-center">#</th>
                <th className="py-2.5 sm:py-3 px-2 sm:px-4 min-w-[140px]">Bidang / Tim</th>
                <th className="py-2.5 sm:py-3 px-1.5 sm:px-3 text-center whitespace-nowrap">
                  Menang - Kalah
                </th>
                <th className="py-2.5 sm:py-3 px-1.5 sm:px-3 text-center whitespace-nowrap">
                  Game
                </th>
                <th
                  className="py-2.5 sm:py-3 px-1.5 sm:px-3 text-center whitespace-nowrap cursor-help"
                  title="Selisih Sisa Bola (jumlah bola lawan yang masih tersisa di meja)"
                >
                  Selisih Bola
                </th>
                <th className="py-2.5 sm:py-3 px-2 sm:px-4 text-center font-black text-slate-900">Poin</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 font-semibold text-slate-800 text-[11px] sm:text-xs">
              {group.standings.map((st) => {
                const isPlayed = st.matchesPlayed > 0;
                const isQualified = isPlayed && (st.pos === 1 || st.pos === 2);
                const isEliminated = isPlayed && st.pos > 2;
                const isTBD = st.teamName === "TBD";

                const rowBgClass = isQualified
                  ? "bg-emerald-50/80 hover:bg-emerald-100/70"
                  : isEliminated
                  ? "bg-rose-50/70 hover:bg-rose-100/60"
                  : "bg-white hover:bg-slate-50/90";

                return (
                  <tr key={st.teamId} className={`${rowBgClass} transition-colors`}>
                    <td className="py-2.5 sm:py-3.5 px-2 sm:px-4 text-center">
                      <span
                        className={`inline-flex items-center justify-center w-5 h-5 rounded-md text-[10px] sm:text-[11px] font-black ${
                          isQualified
                            ? "bg-emerald-600 text-white shadow-2xs"
                            : isEliminated
                            ? "bg-rose-500 text-white shadow-2xs"
                            : "bg-slate-100 text-slate-500 border border-slate-200"
                        }`}
                      >
                        {st.pos}
                      </span>
                    </td>
                    <td className="py-2.5 sm:py-3.5 px-2 sm:px-4">
                      {isTBD ? (
                        <span className="text-xs text-slate-400 font-mono font-bold block">
                          TBD (Menunggu Hasil Undian)
                        </span>
                      ) : (
                        <div className="min-w-0 pr-1">
                          <p className="text-xs sm:text-sm font-bold text-slate-900 line-clamp-2 break-words leading-tight">
                            {st.teamName}
                          </p>
                          {st.playerName && (() => {
                            const badge = getDefendingChampionBadge(st.playerName, st.championTitle, categoryId);
                            return (
                              <div className="flex items-center gap-1.5 flex-wrap mt-0.5">
                                <p className="text-[10px] text-red-700 font-semibold line-clamp-1 break-words">
                                  {st.playerName}
                                </p>
                                {badge && (
                                  <span
                                    title={badge.full}
                                    className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full border text-[9px] font-black uppercase tracking-wider shrink-0 shadow-2xs ${badge.pillClass}`}
                                  >
                                    <Trophy className={`w-2.5 h-2.5 shrink-0 ${badge.trophyClass}`} />
                                    <span>{badge.full}</span>
                                  </span>
                                )}
                              </div>
                            );
                          })()}
                        </div>
                      )}
                    </td>
                    <td className="py-2.5 sm:py-3.5 px-1.5 sm:px-3 text-center whitespace-nowrap font-mono text-slate-700 text-[11px] sm:text-xs">
                      {st.seriesWon} - {st.seriesLost}
                    </td>
                    <td className="py-2.5 sm:py-3.5 px-1.5 sm:px-3 text-center whitespace-nowrap font-mono text-slate-600 text-[11px] sm:text-xs">
                      {st.racksWon} - {st.racksLost}
                    </td>
                    <td className="py-2.5 sm:py-3.5 px-1.5 sm:px-3 text-center whitespace-nowrap font-mono text-[11px] sm:text-xs">
                      <span
                        className={
                          st.rackDiff > 0
                            ? "text-emerald-600 font-black"
                            : st.rackDiff < 0
                            ? "text-red-600 font-bold"
                            : "text-slate-400"
                        }
                      >
                        {st.rackDiff > 0 ? `+${st.rackDiff}` : st.rackDiff}
                      </span>
                    </td>
                    <td className="py-2.5 sm:py-3.5 px-2 sm:px-4 text-center whitespace-nowrap font-black text-slate-900 text-xs sm:text-sm">
                      {st.points}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Legend */}
        <div className="p-3.5 bg-slate-50/90 border-t border-slate-200/90 flex flex-wrap items-center justify-between gap-3 text-[11px] text-slate-600 font-medium">
          <div className="flex items-center gap-4 flex-wrap">
            <span className="flex items-center gap-1.5">
              <span className="w-3.5 h-3.5 rounded bg-emerald-100 border border-emerald-300 inline-block shrink-0" />
              <span>
                Hijau muda:{" "}
                <strong>
                  {isTwoGroup
                    ? "Lolos ke Semifinal 4 Besar (Peringkat 1 & 2)"
                    : "Lolos ke Playoffs 8 Besar (Peringkat 1 & 2)"}
                </strong>
              </span>
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-3.5 h-3.5 rounded bg-rose-100 border border-rose-300 inline-block shrink-0" />
              <span>
                Merah muda: <strong>Gugur di Fase Grup (Peringkat {eliminatedPositions})</strong>
              </span>
            </span>
          </div>
        </div>

        {/* Head-to-Head Matches List */}
        <div className="p-4 border-t border-slate-200 bg-white space-y-2.5">
          <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 block">
            Jadwal Pertandingan Head-to-Head ({group.matches.length} Match):
          </span>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {(() => {
              const playerMap: Record<string, string> = {};
              group.standings.forEach((st) => {
                if (st.teamName && st.playerName) {
                  playerMap[st.teamName.trim().toLowerCase()] = st.playerName.trim();
                  playerMap[st.teamName.trim()] = st.playerName.trim();
                }
              });

              return group.matches.map((m) => {
                const p1 = playerMap[m.team1.trim().toLowerCase()] || playerMap[m.team1.trim()];
                const p2 = playerMap[m.team2.trim().toLowerCase()] || playerMap[m.team2.trim()];

                const isPlayed = m.status === "completed" || Boolean(m.winner) || (m.score1 > 0 || m.score2 > 0);
                const isTeam1Winner = isPlayed && ((m.winner && (m.winner.trim().toLowerCase() === m.team1.trim().toLowerCase())) || (m.score1 > m.score2));
                const isTeam2Winner = isPlayed && ((m.winner && (m.winner.trim().toLowerCase() === m.team2.trim().toLowerCase())) || (m.score2 > m.score1));

                return (
                  <div
                    key={m.id}
                    className="p-2.5 rounded-2xl bg-white border border-slate-200 shadow-2xs flex flex-col justify-between text-xs hover:border-slate-300 transition-colors"
                  >
                    {/* Predicted Schedule & Table Strip */}
                    {(m.time || m.table) && (
                      <div className="flex items-center justify-between gap-1.5 pb-1.5 mb-1.5 border-b border-slate-100 text-[10px]">
                        <span className="flex items-center gap-1 text-slate-500 font-semibold truncate">
                          <Clock className="w-3 h-3 text-red-500 shrink-0" />
                          <span className="truncate">{m.time || m.predictedTime}</span>
                        </span>
                        {m.table && (
                          <span className="px-1.5 py-0.2 rounded-md bg-slate-900 text-white font-mono text-[9px] font-black shrink-0">
                            Meja {m.table}
                          </span>
                        )}
                      </div>
                    )}

                    {/* Team 1 */}
                    <div
                      className={`flex items-center justify-between p-2 rounded-xl transition-colors ${
                        isTeam1Winner
                          ? "bg-emerald-50 text-emerald-950 border border-emerald-200/80"
                          : isTeam2Winner
                          ? "bg-rose-50/70 text-slate-500 border border-rose-100"
                          : "text-slate-800 bg-slate-50 border border-slate-100"
                      }`}
                    >
                      <div className="min-w-0 pr-2 flex-1">
                        <span
                          className={`truncate text-xs block ${
                            isTeam1Winner
                              ? "font-bold text-emerald-950"
                              : isTeam2Winner
                              ? "text-slate-500 font-medium"
                              : "font-bold text-slate-800"
                          }`}
                          title={m.team1}
                        >
                          {m.team1}
                        </span>
                        {p1 && (() => {
                          const b1 = getDefendingChampionBadge(p1, undefined, categoryId);
                          return (
                            <div className="flex items-center gap-1 mt-0.5 min-w-0">
                              <span
                                className={`truncate text-[10px] leading-tight ${
                                  isTeam1Winner
                                    ? "text-emerald-700 font-bold"
                                    : isTeam2Winner
                                    ? "text-slate-400 font-normal"
                                    : "text-red-700 font-semibold"
                                }`}
                                title={p1}
                              >
                                {p1}
                              </span>
                              {b1 && (
                                <span
                                  title={b1.full}
                                  className={`inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded-full border text-[8px] font-black uppercase shrink-0 ${b1.pillClass}`}
                                >
                                  <span>{b1.medal}</span>
                                  <span>{b1.short}</span>
                                </span>
                              )}
                            </div>
                          );
                        })()}
                      </div>
                      <span
                        className={`font-mono text-xs px-2.5 py-1 rounded-lg shrink-0 ${
                          isTeam1Winner
                            ? "bg-emerald-600 text-white font-black shadow-xs"
                            : isTeam2Winner
                            ? "bg-rose-100 text-rose-700 font-bold"
                            : "text-slate-600 bg-white border border-slate-200 font-bold"
                        }`}
                      >
                        {m.score1}
                      </span>
                    </div>

                    {/* Team 2 */}
                    <div
                      className={`flex items-center justify-between p-2 rounded-xl mt-1.5 transition-colors ${
                        isTeam2Winner
                          ? "bg-emerald-50 text-emerald-950 border border-emerald-200/80"
                          : isTeam1Winner
                          ? "bg-rose-50/70 text-slate-500 border border-rose-100"
                          : "text-slate-800 bg-slate-50 border border-slate-100"
                      }`}
                    >
                      <div className="min-w-0 pr-2 flex-1">
                        <span
                          className={`truncate text-xs block ${
                            isTeam2Winner
                              ? "font-bold text-emerald-950"
                              : isTeam1Winner
                              ? "text-slate-500 font-medium"
                              : "font-bold text-slate-800"
                          }`}
                          title={m.team2}
                        >
                          {m.team2}
                        </span>
                        {p2 && (() => {
                          const b2 = getDefendingChampionBadge(p2, undefined, categoryId);
                          return (
                            <div className="flex items-center gap-1 mt-0.5 min-w-0">
                              <span
                                className={`truncate text-[10px] leading-tight ${
                                  isTeam2Winner
                                    ? "text-emerald-700 font-bold"
                                    : isTeam1Winner
                                    ? "text-slate-400 font-normal"
                                    : "text-red-700 font-semibold"
                                }`}
                                title={p2}
                              >
                                {p2}
                              </span>
                              {b2 && (
                                <span
                                  title={b2.full}
                                  className={`inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded-full border text-[8px] font-black uppercase shrink-0 ${b2.pillClass}`}
                                >
                                  <span>{b2.medal}</span>
                                  <span>{b2.short}</span>
                                </span>
                              )}
                            </div>
                          );
                        })()}
                      </div>
                      <span
                        className={`font-mono text-xs px-2.5 py-1 rounded-lg shrink-0 ${
                          isTeam2Winner
                            ? "bg-emerald-600 text-white font-black shadow-xs"
                            : isTeam1Winner
                            ? "bg-rose-100 text-rose-700 font-bold"
                            : "text-slate-600 bg-white border border-slate-200 font-bold"
                        }`}
                      >
                        {m.score2}
                      </span>
                    </div>
                  </div>
                );
              });
            })()}
          </div>
        </div>
      </div>
    );
  };

  const totalDrawn = Object.keys(drawnGroupsMap).length;

  // Flatten all scheduled matches across all 3 categories for the 5-Table Schedule Matrix view
  const allScheduledMatches = useMemo(() => {
    const list: {
      id: string;
      categoryId: string;
      categoryLabel: string;
      groupShort: string;
      team1: string;
      p1: string;
      team2: string;
      p2: string;
      score1: number;
      score2: number;
      status: string;
      table: number; // column on the printed schedule
      playedTable?: number; // table it was actually played on (may differ)
      predictedDay: string;
      predictedDate: string;
      predictedTime: string;
      predictedPlayAt: string;
      sessionNumber: number;
      timeLabel: string;
    }[] = [];

    const catLabels: Record<string, string> = {
      "ganda-putra": "Ganda",
      "single-putra": "Single Putra",
      "single-putri": "Single Putri",
    };

    // `m.table` is overwritten with the table a match is actually played on; the printed
    // (paper) table is recomputed so a moved match stays in its own cell instead of colliding
    const printedTables = getPrintedScheduleTables(drawnGroupsMap);

    (["ganda-putra", "single-putra", "single-putri"] as const).forEach((catId) => {
      const groups = drawnGroupsMap[catId] || [];
      groups.forEach((grp) => {
        const pMap: Record<string, string> = {};
        (grp.standings || []).forEach((st) => {
          if (st.teamName && st.playerName) {
            pMap[st.teamName.trim().toLowerCase()] = st.playerName.trim();
          }
        });
        const grpShort = grp.groupName.split("—")[0].trim();

        (grp.matches || []).forEach((m) => {
          if (!m.team1 || !m.team2 || m.team1.includes("TBD") || m.team2.includes("TBD")) return;
          if (!m.predictedDay && !m.time) return;
          list.push({
            id: m.id,
            categoryId: catId,
            categoryLabel: catLabels[catId],
            groupShort: grpShort,
            team1: m.team1,
            p1: pMap[m.team1.trim().toLowerCase()] || "",
            team2: m.team2,
            p2: pMap[m.team2.trim().toLowerCase()] || "",
            score1: m.score1 || 0,
            score2: m.score2 || 0,
            status: m.status || "upcoming",
            table: printedTables.get(`${catId}:${m.id}`) ?? (m.table || 1),
            playedTable: m.status !== "upcoming" ? m.table : undefined,
            predictedDay: m.predictedDay || "Jadwal Turnamen",
            predictedDate: m.predictedDate || "",
            predictedTime: m.predictedTime || m.time || "",
            predictedPlayAt: m.predictedPlayAt || "",
            sessionNumber: m.sessionNumber || 1,
            timeLabel: m.time || m.predictedTime || "",
          });
        });
      });
    });

    list.sort((a, b) => {
      const tCmp = (a.predictedPlayAt || "").localeCompare(b.predictedPlayAt || "");
      if (tCmp !== 0) return tCmp;
      return a.table - b.table;
    });

    return list;
  }, [drawnGroupsMap]);

  const uniqueDays = useMemo(() => {
    const map = new Map<string, { label: string; count: number }>();
    allScheduledMatches.forEach((m) => {
      const prev = map.get(m.predictedDay);
      if (prev) prev.count += 1;
      else map.set(m.predictedDay, { label: m.predictedDay, count: 1 });
    });
    return Array.from(map.values());
  }, [allScheduledMatches]);

  const filteredSchedule = useMemo(() => {
    const q = scheduleSearch.trim().toLowerCase();
    return allScheduledMatches.filter((m) => {
      if (selectedDay !== "all" && m.predictedDay !== selectedDay) return false;
      if (selectedTableFilter !== "all" && m.table !== selectedTableFilter) return false;
      if (selectedCatFilter !== "all" && m.categoryId !== selectedCatFilter) return false;
      if (q) {
        const hay = `${m.team1} ${m.p1} ${m.team2} ${m.p2} ${m.groupShort} ${m.categoryLabel}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [allScheduledMatches, selectedDay, selectedTableFilter, selectedCatFilter, scheduleSearch]);

  const groupedByDayAndSession = useMemo(() => {
    const dayMap = new Map<
      string,
      Map<string, typeof filteredSchedule>
    >();
    filteredSchedule.forEach((m) => {
      if (!dayMap.has(m.predictedDay)) dayMap.set(m.predictedDay, new Map());
      const sessMap = dayMap.get(m.predictedDay)!;
      const sessKey = `Sesi ${m.sessionNumber} • ${m.predictedTime}`;
      if (!sessMap.has(sessKey)) sessMap.set(sessKey, []);
      sessMap.get(sessKey)!.push(m);
    });
    return Array.from(dayMap.entries()).map(([dayLabel, sessMap]) => ({
      dayLabel,
      sessions: Array.from(sessMap.entries()).map(([sessionLabel, matches]) => ({
        sessionLabel,
        matches,
      })),
    }));
  }, [filteredSchedule]);

  return (
    <div className="space-y-8 w-full min-w-0 max-w-full">
      {/* Top Header Banner */}
      <div className="p-5 sm:p-7 rounded-3xl bg-white border border-slate-200 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-5">
        <div className="space-y-1.5 max-w-2xl">
          <div className="flex items-center gap-2 flex-wrap">
            <h2 className="text-2xl sm:text-3xl font-black text-slate-900 uppercase tracking-tight">
              Babak Grup (Penyisihan)
            </h2>
            {totalDrawn > 0 ? (
              <span className="text-xs font-bold text-emerald-800 bg-emerald-50 px-3 py-1 rounded-full border border-emerald-200 flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                <span>{totalDrawn} dari 3 Kategori Terundi</span>
              </span>
            ) : (
              <span className="text-xs font-bold text-amber-800 bg-amber-50 px-3 py-1 rounded-full border border-amber-200 flex items-center gap-1.5">
                <AlertCircle className="w-3.5 h-3.5 text-amber-600" />
                <span>Menunggu Hasil Undian Roda</span>
              </span>
            )}
          </div>
          <p className="text-xs sm:text-sm text-slate-500 leading-relaxed font-medium">
            Klasemen babak penyisihan <strong>4 grup (A, B, C, D)</strong> untuk Ganda &amp; Single Putra (lolos ke 8 Besar), serta <strong>2 grup (A &amp; B)</strong> khusus Single Putri (top 2 langsung lolos ke Semifinal 4 Besar). Seluruh pertandingan berjalan paralel di <strong>Meja 1 – 5</strong>, sedangkan <strong>Meja 6</strong> khusus Mini Games &amp; Doorprize.
          </p>
        </div>

        {/* View Mode Switcher: Klasemen vs Prediksi Jadwal 5 Meja */}
        <div className="flex items-center p-1 rounded-2xl bg-slate-100 border border-slate-200 self-start lg:self-center shrink-0">
          <button
            type="button"
            onClick={() => setActiveView("standings")}
            className={`px-3.5 py-2 rounded-xl text-xs font-black flex items-center gap-1.5 transition-all ${
              activeView === "standings"
                ? "bg-white text-slate-900 shadow-xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <TableProperties className="w-3.5 h-3.5 text-red-600" />
            <span>Klasemen &amp; Grup</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveView("schedule")}
            className={`px-3.5 py-2 rounded-xl text-xs font-black flex items-center gap-1.5 transition-all ${
              activeView === "schedule"
                ? "bg-red-600 text-white shadow-xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <Calendar className="w-3.5 h-3.5" />
            <span>Tabel Jadwal 5 Meja ({allScheduledMatches.length})</span>
          </button>
        </div>
      </div>

      {/* Shimmer Skeleton if loading */}
      {isLoading ? (
        <div className="space-y-10">
          {Array.from({ length: 3 }).map((_, cIdx) => (
            <div key={cIdx} className="space-y-4">
              <div className="h-8 w-64 bg-slate-200 rounded-xl animate-pulse" />
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                {Array.from({ length: 4 }).map((_, gIdx) => (
                  <div
                    key={gIdx}
                    className="h-80 bg-slate-100 rounded-3xl border border-slate-200 animate-pulse p-6"
                  />
                ))}
              </div>
            </div>
          ))}
        </div>
      ) : activeView === "schedule" ? (
        /* ============================================================== */
        /* VIEW 2: TABEL PREDIKSI JADWAL MAIN 5 MEJA + MEJA 6 MINIGAME    */
        /* ============================================================== */
        <div className="space-y-6">
          {/* Technical Allocation Banner: 3 Ganda + 1 Single Putra + 1 Single Putri (-> Ganda) + Table 6 Mini Games */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-3.5">
            <div className="lg:col-span-2 p-4 sm:p-5 rounded-3xl bg-white border border-slate-200 shadow-2xs flex flex-col justify-between gap-2.5">
              <div className="space-y-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-[10px] font-black uppercase tracking-wider text-red-700 bg-red-50 px-2.5 py-0.5 rounded-full border border-red-200">
                    5 Meja Paralel • 0 Bentrok Pemain
                  </span>
                  <span className="text-[10px] font-bold text-slate-600 bg-slate-100 px-2.5 py-0.5 rounded-full">
                    Max 15 Menit / Match • 8 Sesi / Hari (Sen–Jum 18.00–20.00 • Sabtu 17.00–19.00 WIB)
                  </span>
                </div>
                <h3 className="text-base sm:text-lg font-black text-slate-900">
                  Tabel Prediksi Jadwal Pertandingan (Meja 1 – 5)
                </h3>
                <p className="text-xs text-slate-500 leading-relaxed">
                  <strong>Meja 1, 2, 3</strong> untuk <strong>Ganda (3 Meja)</strong>,{" "}
                  <strong>Meja 4</strong> untuk <strong>Single Putra (1 Meja)</strong>, dan{" "}
                  <strong>Meja 5</strong> untuk <strong>Single Putri (1 Meja)</strong> — jika Single Putri selesai, Meja 5 langsung dialihkan ke <strong>Ganda</strong> (dan meja kosong otomatis bantu menuntaskan sisa Single Putra).
                </p>
              </div>
            </div>

            <div className="p-4 sm:p-5 rounded-3xl bg-gradient-to-br from-amber-50 to-orange-50/70 border border-amber-300/90 shadow-2xs flex items-start gap-3">
              <div className="w-10 h-10 rounded-2xl bg-amber-500 text-white flex items-center justify-center shrink-0 shadow-xs">
                <Gamepad2 className="w-5 h-5" />
              </div>
              <div className="space-y-0.5">
                <span className="text-[10px] font-black uppercase tracking-wider text-amber-800">
                  Meja 6 — Non-Turnamen
                </span>
                <p className="text-sm font-black text-amber-950">
                  Arena Mini Games &amp; Doorprize
                </p>
                <p className="text-[11px] text-amber-900/80 font-medium leading-snug">
                  Berjalan terus selama turnamen (Sen–Jum 17.30–20.00 • Sabtu 17.00–19.00 WIB). PIC: <strong>Witno &amp; Karima</strong>. Ambil nomor antrian di meja panitia!
                </p>
              </div>
            </div>
          </div>

          {/* Filters Bar */}
          <div className="p-4 sm:p-5 rounded-3xl bg-white border border-slate-200 shadow-2xs space-y-4">
            <div className="flex flex-col md:flex-row gap-3">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={scheduleSearch}
                  onChange={(e) => setScheduleSearch(e.target.value)}
                  placeholder="Cari nama atlet atau nama bidang (misal: Rangga, Alwin, Putri, Akuntansi)..."
                  className="w-full pl-10 pr-4 py-2.5 text-xs font-medium rounded-xl bg-slate-50 border border-slate-200 focus:outline-none focus:bg-white focus:border-red-500"
                />
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                <select
                  value={selectedCatFilter}
                  onChange={(e) => setSelectedCatFilter(e.target.value)}
                  className="px-3 py-2.5 text-xs font-bold rounded-xl bg-slate-50 border border-slate-200 text-slate-700 focus:outline-none focus:border-red-500"
                >
                  <option value="all">Semua Kategori</option>
                  <option value="ganda-putra">Ganda (Campuran)</option>
                  <option value="single-putra">Single Putra</option>
                  <option value="single-putri">Single Putri</option>
                </select>

                <select
                  value={selectedTableFilter === "all" ? "all" : String(selectedTableFilter)}
                  onChange={(e) =>
                    setSelectedTableFilter(e.target.value === "all" ? "all" : parseInt(e.target.value, 10))
                  }
                  className="px-3 py-2.5 text-xs font-bold rounded-xl bg-slate-50 border border-slate-200 text-slate-700 focus:outline-none focus:border-red-500"
                >
                  <option value="all">Semua Meja (1–5)</option>
                  <option value="1">Meja 1 — Ganda (Fajar &amp; Syaifal)</option>
                  <option value="2">Meja 2 — Ganda (Roy &amp; Eko)</option>
                  <option value="3">Meja 3 — Ganda (Rifki &amp; Ariq)</option>
                  <option value="4">Meja 4 — Single Putra (Alif &amp; Dwiky)</option>
                  <option value="5">Meja 5 — Single Putri (Dzakiy &amp; Raihan)</option>
                </select>

                {/* Table Display Toggle */}
                <div className="flex items-center p-0.5 rounded-xl bg-slate-100 border border-slate-200">
                  <button
                    type="button"
                    onClick={() => setScheduleTableMode("matrix")}
                    className={`px-2.5 py-2 rounded-lg text-[11px] font-black transition-all ${
                      scheduleTableMode === "matrix"
                        ? "bg-white text-slate-900 shadow-2xs"
                        : "text-slate-500 hover:text-slate-900"
                    }`}
                  >
                    Tabel 5 Meja
                  </button>
                  <button
                    type="button"
                    onClick={() => setScheduleTableMode("list")}
                    className={`px-2.5 py-2 rounded-lg text-[11px] font-black transition-all ${
                      scheduleTableMode === "list"
                        ? "bg-white text-slate-900 shadow-2xs"
                        : "text-slate-500 hover:text-slate-900"
                    }`}
                  >
                    Tabel Daftar
                  </button>
                </div>
              </div>
            </div>

            {/* Day Filter Pills */}
            <div className="flex items-center gap-1.5 flex-wrap pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setSelectedDay("all")}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
                  selectedDay === "all"
                    ? "bg-slate-900 text-white shadow-xs"
                    : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                }`}
              >
                Semua Hari ({allScheduledMatches.length})
              </button>
              {uniqueDays.map((d) => (
                <button
                  key={d.label}
                  type="button"
                  onClick={() => setSelectedDay(d.label)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
                    selectedDay === d.label
                      ? "bg-red-600 text-white shadow-xs"
                      : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                  }`}
                >
                  {d.label.replace(" 2026", "")} ({d.count})
                </button>
              ))}
            </div>
          </div>

          {/* Schedule Tables */}
          {filteredSchedule.length === 0 ? (
            <div className="p-10 text-center bg-white rounded-3xl border border-slate-200 text-slate-500 text-xs font-semibold">
              Tidak ada pertandingan yang cocok dengan filter pencarian.
            </div>
          ) : scheduleTableMode === "list" ? (
            /* MODE B: TABEL DAFTAR LENGKAP (CHRONOLOGICAL FLAT TABLE) */
            <div className="bg-white rounded-3xl border border-slate-200 shadow-xs overflow-hidden">
              <div className="p-4 sm:p-5 bg-slate-900 text-white flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <TableProperties className="w-4 h-4 text-red-400" />
                  <h4 className="font-black text-sm sm:text-base tracking-tight">
                    Tabel Jadwal Lengkap Babak Penyisihan ({filteredSchedule.length} Pertandingan)
                  </h4>
                </div>
                <span className="text-[11px] font-bold text-slate-300 bg-white/10 px-3 py-1 rounded-full">
                  Urutan Kronologis • Meja 1 – 5
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse min-w-[780px]">
                  <thead>
                    <tr className="bg-slate-100 text-slate-600 text-[10px] font-black uppercase tracking-wider border-b border-slate-200">
                      <th className="py-3 px-3 text-center w-10">No</th>
                      <th className="py-3 px-3">Hari &amp; Tanggal</th>
                      <th className="py-3 px-3 whitespace-nowrap">Jam (WIB)</th>
                      <th className="py-3 px-3 text-center whitespace-nowrap">Meja</th>
                      <th className="py-3 px-3 whitespace-nowrap">Kategori &amp; Grup</th>
                      <th className="py-3 px-3">Tim / Atlet 1</th>
                      <th className="py-3 px-2 text-center">Skor</th>
                      <th className="py-3 px-3">Tim / Atlet 2</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredSchedule.map((m, idx) => (
                      <tr key={m.id} className="hover:bg-slate-50/90 transition-colors">
                        <td className="py-2.5 px-3 text-center font-mono font-bold text-slate-400">
                          {idx + 1}
                        </td>
                        <td className="py-2.5 px-3 font-bold text-slate-800 whitespace-nowrap">
                          {m.predictedDay.replace(" 2026", "")}
                        </td>
                        <td className="py-2.5 px-3 font-mono font-bold text-red-700 whitespace-nowrap">
                          {m.predictedTime}
                        </td>
                        <td className="py-2.5 px-3 text-center whitespace-nowrap">
                          <span className="px-2 py-0.5 rounded-lg bg-slate-900 text-white font-mono text-[10px] font-black">
                            Meja {m.table}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <span
                            className={`px-2 py-0.5 rounded-lg text-[10px] font-black border ${
                              m.categoryId === "ganda-putra"
                                ? "bg-red-50 text-red-700 border-red-200"
                                : m.categoryId === "single-putra"
                                ? "bg-amber-50 text-amber-800 border-amber-200"
                                : "bg-rose-50 text-rose-700 border-rose-200"
                            }`}
                          >
                            {m.categoryLabel} • {m.groupShort}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 max-w-[210px]">
                          <p className="font-bold text-slate-900 truncate" title={m.team1}>
                            {m.team1}
                          </p>
                          {m.p1 && (
                            <p className="text-[10px] font-semibold text-red-700 truncate" title={m.p1}>
                              {m.p1}
                            </p>
                          )}
                        </td>
                        <td className="py-2.5 px-2 text-center font-mono font-black text-slate-700 whitespace-nowrap">
                          <span className="px-2 py-0.5 rounded-md bg-slate-100 border border-slate-200">
                            {m.score1} - {m.score2}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 max-w-[210px]">
                          <p className="font-bold text-slate-900 truncate" title={m.team2}>
                            {m.team2}
                          </p>
                          {m.p2 && (
                            <p className="text-[10px] font-semibold text-red-700 truncate" title={m.p2}>
                              {m.p2}
                            </p>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : (
            /* MODE A: TABEL MATRIX 5 MEJA PER HARI (SESI x MEJA 1..5) */
            <div className="space-y-8">
              {groupedByDayAndSession.map((dayBlock) => {
                const tableHeaders = [
                  { num: 1, label: "Meja 1", role: "Ganda", pj: "Fajar & Syaifal" },
                  { num: 2, label: "Meja 2", role: "Ganda", pj: "Roy & Eko" },
                  { num: 3, label: "Meja 3", role: "Ganda", pj: "Rifki & Ariq" },
                  { num: 4, label: "Meja 4", role: "Single Putra", pj: "Alif & Dwiky" },
                  { num: 5, label: "Meja 5", role: "Single Putri", pj: "Dzakiy & Raihan" },
                ];
                // matches moved to a table outside 1–5 (e.g. Meja 6) get their own column instead of vanishing
                const extraTables = [
                  ...new Set(dayBlock.sessions.flatMap((s) => s.matches.map((m) => m.table)).filter((t) => t > 5)),
                ].sort((a, b) => a - b);
                extraTables.forEach((n) => tableHeaders.push({ num: n, label: `Meja ${n}`, role: "Tambahan", pj: "-" }));

                return (
                  <div
                    key={dayBlock.dayLabel}
                    className="bg-white rounded-3xl border border-slate-200 shadow-xs overflow-hidden"
                  >
                    <div className="p-4 sm:p-5 bg-slate-900 text-white flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <Calendar className="w-4 h-4 text-red-400" />
                        <h4 className="font-black text-sm sm:text-base tracking-tight">
                          {dayBlock.dayLabel}
                        </h4>
                      </div>
                      <span className="text-[11px] font-bold text-slate-300 bg-white/10 px-3 py-1 rounded-full">
                        {dayBlock.dayLabel.includes("Sabtu")
                          ? "Khusus Sabtu: 17.00 – 19.00 WIB Pertandingan • Meja 6 Mini Games"
                          : "17.30 Ramah Tamah • 18.00 – 20.00 WIB Pertandingan • Meja 6 Mini Games"}
                      </span>
                    </div>

                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs border-collapse min-w-[1060px]">
                        <thead>
                          <tr className="bg-slate-100/90 text-slate-700 border-b border-slate-200">
                            <th className="py-3 px-3 text-[10px] font-black uppercase tracking-wider w-[135px] border-r border-slate-200">
                              Sesi &amp; Jam
                            </th>
                            {tableHeaders.map((th) => (
                              <th
                                key={th.num}
                                className="py-3 px-3 border-r last:border-r-0 border-slate-200 align-top"
                              >
                                <div className="flex items-center justify-between gap-1">
                                  <span className="font-black text-xs text-slate-900">
                                    {th.label}
                                  </span>
                                  <span
                                    className={`text-[9px] font-black uppercase px-1.5 py-0.5 rounded border ${
                                      th.num <= 3
                                        ? "bg-red-50 text-red-700 border-red-200"
                                        : th.num === 4
                                        ? "bg-amber-50 text-amber-800 border-amber-200"
                                        : "bg-rose-50 text-rose-700 border-rose-200"
                                    }`}
                                  >
                                    {th.role}
                                  </span>
                                </div>
                                <span className="text-[10px] font-semibold text-slate-500 block mt-0.5">
                                  PJ: {th.pj}
                                </span>
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200">
                          {dayBlock.sessions.map((sess) => {
                            // a cell can hold >1 match (rescheduled/moved matches share a table) — stack, never overwrite
                            const matchesByTable: Record<number, (typeof sess.matches)[number][]> = {};
                            sess.matches.forEach((m) => {
                              (matchesByTable[m.table] ??= []).push(m);
                            });
                            const [sessTitle, sessTime] = sess.sessionLabel.split(" • ");

                            return (
                              <tr key={sess.sessionLabel} className="hover:bg-slate-50/50">
                                <td className="py-3 px-3 border-r border-slate-200 bg-slate-50/70 align-top">
                                  <span className="text-[10px] font-black uppercase tracking-wider text-red-700 bg-red-50 px-2 py-0.5 rounded-md border border-red-200 inline-block">
                                    {sessTitle}
                                  </span>
                                  <p className="font-mono font-bold text-[11px] text-slate-800 mt-1.5 whitespace-nowrap">
                                    {sessTime}
                                  </p>
                                </td>

                                {tableHeaders.map(({ num: tNum }) => {
                                  const cellMatches = matchesByTable[tNum] ?? [];
                                  if (cellMatches.length === 0) {
                                    return (
                                      <td
                                        key={tNum}
                                        className="py-3 px-3 border-r last:border-r-0 border-slate-200 text-center align-middle text-[11px] text-slate-300 italic"
                                      >
                                        —
                                      </td>
                                    );
                                  }

                                  return (
                                    <td
                                      key={tNum}
                                      className="py-2.5 px-2.5 border-r last:border-r-0 border-slate-200 align-top max-w-[205px] space-y-3"
                                    >
                                      {cellMatches.map((m) => {
                                  const isPlayed = m.status === "completed" || m.score1 > 0 || m.score2 > 0;
                                  const t1Win = isPlayed && m.score1 > m.score2;
                                  const t2Win = isPlayed && m.score2 > m.score1;
                                  return (
                                      <div key={`${m.categoryId}:${m.id}`} className="space-y-1.5">
                                        <span
                                          className={`inline-block px-1.5 py-0.5 rounded text-[9px] font-black border ${
                                            m.categoryId === "ganda-putra"
                                              ? "bg-red-50 text-red-700 border-red-200"
                                              : m.categoryId === "single-putra"
                                              ? "bg-amber-50 text-amber-800 border-amber-200"
                                              : "bg-rose-50 text-rose-700 border-rose-200"
                                          }`}
                                        >
                                          {m.categoryLabel} • {m.groupShort}
                                        </span>
                                        {m.playedTable && m.playedTable !== m.table && (
                                          <span className="ml-1 inline-block px-1.5 py-0.5 rounded text-[9px] font-black border bg-sky-50 text-sky-800 border-sky-200">
                                            Main di Meja {m.playedTable}
                                          </span>
                                        )}

                                        <div
                                          className={`p-1.5 rounded-lg border text-[11px] ${
                                            t1Win
                                              ? "bg-emerald-50 border-emerald-200"
                                              : t2Win
                                              ? "bg-rose-50/60 border-rose-100"
                                              : "bg-slate-50 border-slate-200/70"
                                          }`}
                                        >
                                          <div className="flex items-center justify-between gap-1">
                                            <span className="font-bold text-slate-900 truncate" title={m.team1}>
                                              {m.team1}
                                            </span>
                                            {isPlayed && (
                                              <span className="font-mono font-black text-[10px] shrink-0">
                                                {m.score1}
                                              </span>
                                            )}
                                          </div>
                                          {m.p1 && (() => {
                                            const b1 = getDefendingChampionBadge(m.p1, undefined, m.categoryId);
                                            return (
                                              <div className="flex items-center gap-1 mt-0.5 min-w-0">
                                                <span
                                                  className="text-[10px] font-semibold text-red-700 truncate leading-tight"
                                                  title={m.p1}
                                                >
                                                  {m.p1}
                                                </span>
                                                {b1 && (
                                                  <span
                                                    title={b1.full}
                                                    className={`inline-flex items-center gap-0.5 px-1 py-0.2 rounded border text-[8px] font-black uppercase shrink-0 ${b1.pillClass}`}
                                                  >
                                                    {b1.medal} #{b1.rank}
                                                  </span>
                                                )}
                                              </div>
                                            );
                                          })()}
                                        </div>

                                        <div
                                          className={`p-1.5 rounded-lg border text-[11px] ${
                                            t2Win
                                              ? "bg-emerald-50 border-emerald-200"
                                              : t1Win
                                              ? "bg-rose-50/60 border-rose-100"
                                              : "bg-slate-50 border-slate-200/70"
                                          }`}
                                        >
                                          <div className="flex items-center justify-between gap-1">
                                            <span className="font-bold text-slate-900 truncate" title={m.team2}>
                                              {m.team2}
                                            </span>
                                            {isPlayed && (
                                              <span className="font-mono font-black text-[10px] shrink-0">
                                                {m.score2}
                                              </span>
                                            )}
                                          </div>
                                          {m.p2 && (() => {
                                            const b2 = getDefendingChampionBadge(m.p2, undefined, m.categoryId);
                                            return (
                                              <div className="flex items-center gap-1 mt-0.5 min-w-0">
                                                <span
                                                  className="text-[10px] font-semibold text-red-700 truncate leading-tight"
                                                  title={m.p2}
                                                >
                                                  {m.p2}
                                                </span>
                                                {b2 && (
                                                  <span
                                                    title={b2.full}
                                                    className={`inline-flex items-center gap-0.5 px-1 py-0.2 rounded border text-[8px] font-black uppercase shrink-0 ${b2.pillClass}`}
                                                  >
                                                    {b2.medal} #{b2.rank}
                                                  </span>
                                                )}
                                              </div>
                                            );
                                          })()}
                                        </div>
                                      </div>
                                  );
                                      })}
                                    </td>
                                  );
                                })}
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        /* Sequential Continuous Display for all 3 Categories */
        <div className="space-y-14">
          {categories.map((cat) => {
            const Icon = cat.icon;
            const hasDrawn = !!drawnGroupsMap[cat.id];
            const groups = drawnGroupsMap[cat.id] || generateDefaultGroups(cat.id);

            return (
              <section key={cat.id} className="space-y-5">
                {/* Prominent Category Section Title Banner */}
                <div className="p-5 sm:p-6 rounded-3xl bg-gradient-to-r from-red-50/90 via-white to-amber-50/70 text-slate-900 border border-red-200/90 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div className="flex items-center gap-3.5">
                    <div className="w-12 h-12 rounded-2xl bg-red-600 text-white flex items-center justify-center font-black shadow-sm shrink-0">
                      <Icon className="w-6 h-6 text-white" />
                    </div>
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight">
                          {cat.title}
                        </h3>
                        {hasDrawn ? (
                          <span className="text-[10px] font-black uppercase text-emerald-700 bg-emerald-100 px-2.5 py-0.5 rounded-full border border-emerald-300">
                            ✓ Hasil Undian Roda Tersimpan
                          </span>
                        ) : (
                          <span className="text-[10px] font-black uppercase text-amber-800 bg-amber-100 px-2.5 py-0.5 rounded-full border border-amber-300">
                            Menunggu Pengundian Resmi
                          </span>
                        )}
                      </div>
                      <p className="text-xs sm:text-sm text-slate-600 mt-0.5">
                        {cat.subtitle}
                      </p>
                    </div>
                  </div>

                  {/* Category Badge */}
                  <div className="flex items-center gap-2 flex-wrap self-start md:self-auto">
                    <span className={`text-xs font-black uppercase px-3 py-1.5 rounded-xl border ${cat.badgeColor} shrink-0 shadow-2xs`}>
                      {cat.badge}
                    </span>
                  </div>
                </div>

                {/* Groups for this Category (2 Groups for Single Putri, 4 Groups for others) */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  {groups.map((group) => renderGroupTable(group, cat.id))}
                </div>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
};
