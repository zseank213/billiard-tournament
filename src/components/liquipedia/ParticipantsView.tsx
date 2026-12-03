"use client";

import React, { useState, useEffect, useMemo } from "react";
import { getParticipantsWithRosters } from "@/app/actions/bidang";
import { ParticipantTeam } from "@/types/tournament";
import { LIQUIPEDIA_PARTICIPANTS } from "@/lib/mock-data";
import { getDefendingChampionBadge } from "@/lib/tournament-calc";
import {
  Users,
  Search,
  ChevronDown,
  ChevronUp,
  User,
  Sparkles,
  CheckCircle2,
  FolderOpen,
  FolderClosed,
  Database,
  Building2,
  Users2,
  Trophy,
} from "lucide-react";

export const ParticipantsView: React.FC = () => {
  const [participants, setParticipants] = useState<ParticipantTeam[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isLiveSupabase, setIsLiveSupabase] = useState(false);
  const [search, setSearch] = useState("");
  const [expandedTeams, setExpandedTeams] = useState<Record<string, boolean>>({});

  useEffect(() => {
    let isMounted = true;
    setIsLoading(true);
    getParticipantsWithRosters()
      .then((res) => {
        if (isMounted) {
          if (res.participants && res.participants.length > 0) {
            setParticipants(res.participants);
            setIsLiveSupabase(res.isLiveSupabase);
          }
          setIsLoading(false);
        }
      })
      .catch((err) => {
        console.warn("Using default participants list:", err);
        if (isMounted) {
          setIsLoading(false);
        }
      });
    return () => {
      isMounted = false;
    };
  }, []);

  const toggleTeam = (teamId: string) => {
    setExpandedTeams((prev) => ({
      ...prev,
      [teamId]: !prev[teamId],
    }));
  };

  const expandAll = () => {
    const allExpanded: Record<string, boolean> = {};
    participants.forEach((t) => {
      allExpanded[t.id] = true;
    });
    setExpandedTeams(allExpanded);
  };

  const collapseAll = () => {
    setExpandedTeams({});
  };

  const filteredTeams = participants.filter((team) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return team.name.toLowerCase().includes(q) || team.shortName.toLowerCase().includes(q);
  });

  // Comprehensive registration statistics
  const summaryStats = useMemo(() => {
    let registeredBidangCount = 0;
    let totalAthletes = 0;
    let gandaTeamsCount = 0;
    let gandaAthletesCount = 0;
    let singlePutraCount = 0;
    let singlePutriCount = 0;

    participants.forEach((team) => {
      let teamHasRegistered = false;

      team.slots.forEach((s) => {
        if (!s.playerName || s.playerName.includes("Belum Didaftarkan") || s.playerName.includes("TBD")) {
          return;
        }

        const isGanda = s.category === "Ganda Putra" || s.category.includes("Ganda");
        const isSinglePutra = s.category === "Single Putra";
        const isSinglePutri = s.category === "Single Putri";

        if (isGanda) {
          teamHasRegistered = true;
          gandaTeamsCount++;
          const athletesInPair = s.playerName
            .split("&")
            .map((p) => p.trim())
            .filter((p) => p && !p.includes("TBD") && !p.includes("Belum Didaftarkan"));
          const count = athletesInPair.length > 0 ? athletesInPair.length : 1;
          gandaAthletesCount += count;
          totalAthletes += count;
        } else if (isSinglePutra) {
          teamHasRegistered = true;
          singlePutraCount++;
          totalAthletes++;
        } else if (isSinglePutri) {
          teamHasRegistered = true;
          singlePutriCount++;
          totalAthletes++;
        }
      });

      if (team.status === "host" || teamHasRegistered) {
        registeredBidangCount++;
      }
    });

    return {
      totalBidang: participants.length,
      registeredBidang: registeredBidangCount,
      unregisteredBidang: Math.max(0, participants.length - registeredBidangCount),
      totalAthletes,
      gandaTeams: gandaTeamsCount,
      gandaAthletes: gandaAthletesCount,
      singlePutra: singlePutraCount,
      singlePutri: singlePutriCount,
    };
  }, [participants]);

  return (
    <div className="space-y-6 w-full min-w-0 max-w-full">
      {/* Section Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <h2 className="text-2xl sm:text-3xl font-black text-slate-900 uppercase tracking-tight">
              Daftar Peserta
            </h2>
            {isLoading ? (
              <span className="text-xs font-bold text-slate-500 bg-slate-100 px-3 py-0.5 rounded-full border border-slate-200 animate-pulse flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-slate-400 animate-ping" />
                Memuat data bidang...
              </span>
            ) : (
              <span className="text-xs font-bold text-emerald-700 bg-emerald-50 px-3 py-0.5 rounded-full border border-emerald-200">
                {participants.length} Bidang Terdaftar
              </span>
            )}
          </div>
          <p className="text-xs sm:text-sm text-slate-500 mt-1">
            Daftar tim perwakilan antar bidang di lingkungan kerja Ganesha Operation Pusat
          </p>
        </div>
      </div>

      {/* 5 Rangkuman Statistik Pendaftaran */}
      {isLoading ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 sm:gap-4">
          {Array.from({ length: 5 }).map((_, i) => (
            <div
              key={i}
              className="p-4 sm:p-5 rounded-2xl border border-slate-200/90 bg-white shadow-2xs space-y-3 animate-pulse"
            >
              <div className="flex items-center justify-between">
                <div className="h-3 w-20 bg-slate-200 rounded" />
                <div className="w-8 h-8 rounded-xl bg-slate-100" />
              </div>
              <div className="space-y-1">
                <div className="h-7 w-16 bg-slate-200 rounded" />
                <div className="h-3 w-24 bg-slate-100 rounded" />
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 sm:gap-4">
          {/* Card 1: Bidang Mendaftar */}
          <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200/90 shadow-2xs space-y-2 flex flex-col justify-between hover:border-slate-300 transition-colors">
            <div className="flex items-center justify-between">
              <span className="text-[10px] sm:text-xs font-black uppercase tracking-wider text-slate-500">
                Bidang Mendaftar
              </span>
              <div className="w-8 h-8 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center font-bold">
                <Building2 className="w-4 h-4" />
              </div>
            </div>
            <div>
              <div className="flex items-baseline gap-1.5">
                <span className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight">
                  {summaryStats.registeredBidang}
                </span>
                <span className="text-xs sm:text-sm font-bold text-slate-400">
                  / {summaryStats.totalBidang}
                </span>
              </div>
              <p className="text-[11px] font-semibold text-emerald-600 mt-0.5">
                {summaryStats.unregisteredBidang === 0
                  ? "Semua Bidang Terdaftar"
                  : `${summaryStats.unregisteredBidang} Bidang Belum Daftar`}
              </p>
            </div>
          </div>

          {/* Card 2: Total Jumlah Atlet */}
          <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200/90 shadow-2xs space-y-2 flex flex-col justify-between hover:border-slate-300 transition-colors">
            <div className="flex items-center justify-between">
              <span className="text-[10px] sm:text-xs font-black uppercase tracking-wider text-slate-500">
                Total Atlet
              </span>
              <div className="w-8 h-8 rounded-xl bg-red-50 text-red-600 flex items-center justify-center font-bold">
                <Users className="w-4 h-4" />
              </div>
            </div>
            <div>
              <div className="flex items-baseline gap-1.5">
                <span className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight">
                  {summaryStats.totalAthletes}
                </span>
                <span className="text-xs sm:text-sm font-bold text-slate-500">
                  Atlet
                </span>
              </div>
              <p className="text-[11px] font-medium text-slate-500 mt-0.5">
                Seluruh Kategori Lomba
              </p>
            </div>
          </div>

          {/* Card 3: Ganda (Campuran/Bebas) */}
          <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200/90 shadow-2xs space-y-2 flex flex-col justify-between hover:border-slate-300 transition-colors">
            <div className="flex items-center justify-between">
              <span className="text-[10px] sm:text-xs font-black uppercase tracking-wider text-slate-500">
                Ganda (Campuran)
              </span>
              <div className="w-8 h-8 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center font-bold">
                <Users2 className="w-4 h-4" />
              </div>
            </div>
            <div>
              <div className="flex items-baseline gap-1.5">
                <span className="text-2xl sm:text-3xl font-black text-blue-900 tracking-tight">
                  {summaryStats.gandaTeams}
                </span>
                <span className="text-xs sm:text-sm font-bold text-blue-700">
                  Tim
                </span>
              </div>
              <p className="text-[11px] font-medium text-slate-500 mt-0.5">
                {summaryStats.gandaAthletes} Atlet Ganda
              </p>
            </div>
          </div>

          {/* Card 4: Single Putra */}
          <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200/90 shadow-2xs space-y-2 flex flex-col justify-between hover:border-slate-300 transition-colors">
            <div className="flex items-center justify-between">
              <span className="text-[10px] sm:text-xs font-black uppercase tracking-wider text-slate-500">
                Single Putra
              </span>
              <div className="w-8 h-8 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center font-bold">
                <User className="w-4 h-4" />
              </div>
            </div>
            <div>
              <div className="flex items-baseline gap-1.5">
                <span className="text-2xl sm:text-3xl font-black text-amber-900 tracking-tight">
                  {summaryStats.singlePutra}
                </span>
                <span className="text-xs sm:text-sm font-bold text-amber-700">
                  Atlet
                </span>
              </div>
              <p className="text-[11px] font-medium text-slate-500 mt-0.5">
                Kategori Single Putra
              </p>
            </div>
          </div>

          {/* Card 5: Single Putri */}
          <div className="col-span-2 sm:col-span-1 bg-white p-4 sm:p-5 rounded-2xl border border-slate-200/90 shadow-2xs space-y-2 flex flex-col justify-between hover:border-slate-300 transition-colors">
            <div className="flex items-center justify-between">
              <span className="text-[10px] sm:text-xs font-black uppercase tracking-wider text-slate-500">
                Single Putri
              </span>
              <div className="w-8 h-8 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center font-bold">
                <Sparkles className="w-4 h-4" />
              </div>
            </div>
            <div>
              <div className="flex items-baseline gap-1.5">
                <span className="text-2xl sm:text-3xl font-black text-rose-900 tracking-tight">
                  {summaryStats.singlePutri}
                </span>
                <span className="text-xs sm:text-sm font-bold text-rose-700">
                  Atlet
                </span>
              </div>
              <p className="text-[11px] font-medium text-slate-500 mt-0.5">
                Kategori Single Putri
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Search Input & Action Buttons */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 pt-1">
        <div className="relative w-full sm:w-80">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
          <input
            type="text"
            placeholder="Cari nama bidang..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-10 pr-4 py-2.5 text-xs rounded-xl bg-white border border-slate-200 shadow-2xs focus:outline-none focus:border-red-500 focus:ring-1 focus:ring-red-500 font-medium"
          />
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={expandAll}
            className="flex-1 sm:flex-initial px-3.5 py-2 rounded-xl bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold transition-colors border border-slate-200 shadow-2xs whitespace-nowrap text-center"
          >
            Buka Semua
          </button>
          <button
            onClick={collapseAll}
            className="flex-1 sm:flex-initial px-3.5 py-2 rounded-xl bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold transition-colors border border-slate-200 shadow-2xs whitespace-nowrap text-center"
          >
            Tutup Semua
          </button>
        </div>
      </div>

      {/* Shimmer Skeleton Loading State / Liquipedia Grid */}
      {isLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3.5">
          {Array.from({ length: 20 }).map((_, idx) => (
            <div
              key={idx}
              className="p-4 rounded-2xl border border-slate-200/90 bg-white shadow-2xs space-y-3 animate-pulse"
            >
              <div className="flex items-center justify-between gap-3">
                <div className="h-4 bg-slate-200 rounded-md w-3/5" />
                <div className="h-5 bg-slate-200 rounded-full w-14 shrink-0" />
              </div>
              <div className="space-y-2 pt-2 border-t border-slate-100">
                <div className="h-3 bg-slate-100 rounded w-4/5" />
                <div className="h-3 bg-slate-100 rounded w-2/3" />
                <div className="h-3 bg-slate-100 rounded w-3/4" />
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3.5">
          {filteredTeams.map((team) => {
          const isExpanded = !!expandedTeams[team.id];
          const isHost = team.status === "host";

          // Calculate exact number of registered athletes (Ganda counts as 2 if both present, 1 if single present)
          let filledAthletesCount = 0;
          team.slots.forEach((s) => {
            if (!s.playerName || s.playerName.includes("Belum Didaftarkan")) return;
            if (s.category === "Ganda Putra" || s.category.includes("Ganda")) {
              const parts = s.playerName.split("&").map((p) => p.trim());
              parts.forEach((p) => {
                if (p && !p.includes("TBD") && !p.includes("Belum Didaftarkan")) {
                  filledAthletesCount++;
                }
              });
            } else {
              if (!s.playerName.includes("TBD")) {
                filledAthletesCount++;
              }
            }
          });

          return (
            <div
              key={team.id}
              className={`rounded-2xl border transition-all duration-200 overflow-hidden bg-white shadow-2xs ${
                isExpanded
                  ? "border-red-400 ring-1 ring-red-400/20 shadow-xs"
                  : "border-slate-200/90 hover:border-slate-300"
              }`}
            >
              {/* Card Header */}
              <div
                onClick={() => toggleTeam(team.id)}
                className="p-3.5 flex items-center justify-between cursor-pointer select-none hover:bg-slate-50/80 transition-colors"
              >
                <div className="min-w-0 pr-2 flex-1">
                  <span className="font-bold text-slate-900 text-xs sm:text-sm leading-snug block">
                    {team.name}
                  </span>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <span
                    className={`text-[10px] font-black uppercase px-2 py-0.5 rounded-md border ${
                      isHost
                        ? "bg-red-50 text-red-700 border-red-200"
                        : team.status === "registered"
                        ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                        : "bg-slate-100 text-slate-600 border-slate-200"
                    }`}
                  >
                    {isHost
                      ? (filledAthletesCount > 0 ? `Tuan Rumah • ${filledAthletesCount} Atlet` : "Tuan Rumah")
                      : team.status === "registered"
                      ? (filledAthletesCount > 0 ? `Terdaftar • ${filledAthletesCount} Atlet` : "Terdaftar")
                      : "Belum Daftar"}
                  </span>
                  <div className="text-slate-400 hover:text-slate-700 transition-colors">
                    {isExpanded ? (
                      <ChevronUp className="w-4 h-4" />
                    ) : (
                      <ChevronDown className="w-4 h-4" />
                    )}
                  </div>
                </div>
              </div>

              {/* Expanded Player Slots (Bersih, Rapi & Scrollable jika banyak) */}
              {isExpanded && (
                <div className="border-t border-slate-100 bg-slate-50/80 p-3 space-y-2 text-xs">
                  <div className="flex items-center justify-between text-[10px] font-black uppercase tracking-wider text-slate-400 pb-1 border-b border-slate-200/60">
                    <span>Daftar Pemain:</span>
                    <span className="font-mono text-slate-500 font-bold">
                      {filledAthletesCount} Atlet Terdaftar
                    </span>
                  </div>

                  <div className={team.slots.length > 6 ? "max-h-[360px] sm:max-h-[400px] overflow-y-auto pr-1 space-y-2" : "space-y-2"}>
                    {team.slots.map((slot) => {
                      const isFilled =
                        slot.playerName &&
                        !slot.playerName.includes("TBD") &&
                        !slot.playerName.includes("Belum Didaftarkan");
                      const champBadge = getDefendingChampionBadge(slot.playerName);

                      // Clean formatted role label
                      const formatRole = () => {
                        if (slot.role) {
                          return slot.role;
                        }
                        return slot.category;
                      };

                      return (
                        <div
                          key={slot.slotNumber}
                          className={`flex items-center justify-between p-2.5 rounded-xl border transition-all ${
                            champBadge
                              ? "bg-gradient-to-r from-amber-50/90 to-yellow-50/70 border-amber-300 shadow-xs"
                              : isFilled
                              ? "bg-white border-slate-200 shadow-2xs"
                              : "bg-slate-50/50 border-dashed border-slate-200"
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0 pr-2 flex-1">
                            <span
                              className={`w-6 h-6 rounded-lg text-[10px] font-mono font-bold flex items-center justify-center shrink-0 border ${
                                champBadge
                                  ? "bg-amber-500 text-white border-amber-600 shadow-2xs"
                                  : isFilled
                                  ? "bg-red-50 text-red-700 border-red-200"
                                  : "bg-slate-100 text-slate-400 border-slate-200"
                              }`}
                            >
                              {champBadge ? <Trophy className="w-3.5 h-3.5" /> : slot.slotNumber}
                            </span>
                            <div className="min-w-0 flex-1">
                              <span className="text-[10px] font-bold text-slate-400 block uppercase tracking-wide leading-none mb-1">
                                {formatRole()}
                              </span>
                              <span
                                title={slot.playerName}
                                className={`text-xs sm:text-sm line-clamp-2 break-words block leading-snug ${
                                  isFilled
                                    ? "font-bold text-slate-900"
                                    : "text-slate-400 italic font-medium"
                                }`}
                              >
                                {slot.playerName}
                              </span>
                              {champBadge && (
                                <span className="inline-flex items-center gap-1 mt-1 px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-300 text-[9px] font-black uppercase tracking-wider shadow-2xs">
                                  <Trophy className="w-2.5 h-2.5 text-amber-600 fill-amber-500 shrink-0" />
                                  <span>{champBadge.full}</span>
                                </span>
                              )}
                            </div>
                          </div>

                          {/* Status Icon Saja (Tanpa Tulisan 'Siap Tanding') */}
                          {isFilled ? (
                            <div className="w-6 h-6 rounded-lg bg-emerald-50 border border-emerald-200 flex items-center justify-center shrink-0 shadow-2xs">
                              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                            </div>
                          ) : (
                            <span className="text-[10px] text-slate-400 bg-slate-100 px-2 py-0.5 rounded font-mono font-bold shrink-0 border border-slate-200">
                              TBD
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
      )}
    </div>
  );
};
