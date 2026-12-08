"use client";

import React, { useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Pause, Play, Trophy, Award } from "lucide-react";
import { BracketMatchNode, BracketTeamSlot, SingleEliminationBracket } from "@/types/tournament";
import { CATEGORY_META, CategoryKey } from "@/lib/attendance-engine";

const ROTATE_INTERVAL_MS = 25_000;
const CATEGORIES: CategoryKey[] = ["ganda-putra", "single-putra", "single-putri"];

const PLACEHOLDER_RE = /^(juara grup|runner-up grup|pemenang|kalah|tbd)/i;

function isPlaceholder(team: BracketTeamSlot): boolean {
  return !team.playerName && PLACEHOLDER_RE.test((team.name || "").trim());
}

/** "Selasa, 8 Des • 19.15 – 19.30 WIB" → "8 Des · 19.15" (projector-friendly). */
function shortTime(raw?: string): string | null {
  if (!raw) return null;
  const date = raw.match(/(\d{1,2}\s+[A-Za-z]{3})/)?.[1];
  const clock = raw.match(/(\d{1,2}[.:]\d{2})/)?.[1];
  if (!clock) return raw;
  return date ? `${date} · ${clock}` : clock;
}

function allNodes(b: SingleEliminationBracket): BracketMatchNode[] {
  return [...(b.quarterfinals || []), ...(b.semifinals || []), b.grandFinal, b.bronzeMatch].filter(
    (n): n is BracketMatchNode => Boolean(n)
  );
}

interface Props {
  playoffs: Record<string, SingleEliminationBracket>;
  lastUpdatedLabel: string;
}

export const PlayoffBracketPanel: React.FC<Props> = ({ playoffs, lastUpdatedLabel }) => {
  const categories = useMemo(() => CATEGORIES.filter((c) => playoffs[c]), [playoffs]);
  const [index, setIndex] = useState(0);
  const [isPaused, setIsPaused] = useState(false);

  useEffect(() => {
    if (isPaused || categories.length <= 1) return;
    const timer = setInterval(() => setIndex((p) => (p + 1) % categories.length), ROTATE_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [isPaused, categories.length]);

  const safeIndex = categories.length > 0 ? index % categories.length : 0;
  const category = categories[safeIndex];
  const bracket = category ? playoffs[category] : undefined;
  const hasQuarterfinals = Boolean(bracket?.quarterfinals && bracket.quarterfinals.length > 0);

  const liveByCategory = useMemo(() => {
    const out: Partial<Record<CategoryKey, number>> = {};
    for (const c of categories) {
      out[c] = allNodes(playoffs[c]).filter((n) => n.status === "live").length;
    }
    return out;
  }, [categories, playoffs]);

  const roundCount = hasQuarterfinals ? 3 : 2;

  return (
    <div className="bg-white rounded-2xl border border-stone-200/90 shadow-[0_4px_20px_rgba(15,23,42,0.04)] overflow-hidden flex flex-col min-h-0 h-full">
      {/* Header: category tabs + rotation controls */}
      <div className="px-5 sm:px-6 py-3 bg-[#141414] text-white border-b-2 border-[#facc15] flex items-center justify-between gap-3 shrink-0">
        <div className="min-w-0 flex items-center gap-3">
          <h2 className="text-sm font-bold tracking-tight flex items-center gap-2 shrink-0">
            <span className="text-[#facc15] font-black tracking-tighter">{"//"}</span>
            <span>Bagan Gugur</span>
          </h2>
          <div className="flex items-center gap-1 min-w-0 overflow-x-auto">
            {categories.map((c, i) => {
              const active = i === safeIndex;
              const live = liveByCategory[c] || 0;
              return (
                <button
                  key={c}
                  type="button"
                  onClick={() => setIndex(i)}
                  className={`h-7 px-3 rounded-full text-xs font-bold whitespace-nowrap inline-flex items-center gap-1.5 transition-colors ${
                    active ? "bg-[#facc15] text-[#141414]" : "text-stone-300 hover:text-white hover:bg-white/10"
                  }`}
                >
                  {CATEGORY_META[c].label}
                  {live > 0 && (
                    <span
                      className={`inline-flex items-center gap-1 px-1.5 rounded-full text-[10px] font-black ${
                        active ? "bg-[#d91b24] text-white" : "bg-[#d91b24]/90 text-white"
                      }`}
                    >
                      <span className="w-1.5 h-1.5 rounded-full bg-[#fef08a] animate-pulse" />
                      {live}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {categories.length > 1 && (
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => setIndex((p) => (p - 1 + categories.length) % categories.length)}
              className="w-7 h-7 rounded-full hover:bg-white/15 flex items-center justify-center text-stone-200 hover:text-white transition-colors"
              title="Kategori Sebelumnya"
              aria-label="Kategori Sebelumnya"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setIsPaused((p) => !p)}
              className={`w-7 h-7 rounded-full flex items-center justify-center transition-colors ${
                isPaused ? "bg-[#facc15] text-[#141414]" : "hover:bg-white/15 text-stone-200 hover:text-white"
              }`}
              title={isPaused ? "Lanjutkan Auto-Slide" : "Jeda Auto-Slide"}
              aria-label={isPaused ? "Lanjutkan Auto-Slide" : "Jeda Auto-Slide"}
            >
              {isPaused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
            </button>
            <button
              type="button"
              onClick={() => setIndex((p) => (p + 1) % categories.length)}
              className="w-7 h-7 rounded-full hover:bg-white/15 flex items-center justify-center text-stone-200 hover:text-white transition-colors"
              title="Kategori Berikutnya"
              aria-label="Kategori Berikutnya"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>

      {!bracket ? (
        <div className="flex-1 flex items-center justify-center text-center p-8 text-sm text-stone-400">
          Data bagan playoff belum tersedia.
        </div>
      ) : (
        <div className="flex-1 min-h-0 overflow-auto px-4 sm:px-6 pt-3 pb-3 flex flex-col">
          {/* Round headers */}
          <div
            className="grid gap-0 shrink-0 mb-1 text-base font-black uppercase tracking-[0.08em] text-stone-800"
            style={{ gridTemplateColumns: bracketColumns(roundCount) }}
          >
            {hasQuarterfinals && (
              <>
                <RoundLabel label="Perempat Final" sub="8 Besar" dot="bg-stone-400" />
                <span />
              </>
            )}
            <RoundLabel label="Semifinal" sub="4 Besar" dot="bg-[#d91b24]" />
            <span />
            <RoundLabel label="Final" sub="Juara 1 · 2 · 3" dot="bg-[#eab308]" />
          </div>

          {/* Bracket body */}
          <div
            className="flex-1 grid gap-0 min-h-[440px] min-w-[1000px]"
            style={{ gridTemplateColumns: bracketColumns(roundCount) }}
          >
            {hasQuarterfinals && (
              <>
                <RoundColumn matches={bracket.quarterfinals} />
                <ConnectorColumn pairs={bracket.quarterfinals.length / 2} />
              </>
            )}
            <RoundColumn matches={bracket.semifinals} />
            <ConnectorColumn pairs={1} />

            {/* Final column: Grand Final centered, Bronze anchored at the bottom */}
            <div className="flex flex-col min-h-0">
              <div className="flex-1" />
              <div className="space-y-2">
                <div className="flex items-center gap-2 text-base font-black text-amber-900 uppercase tracking-wide">
                  <Trophy className="w-5 h-5 text-[#eab308] fill-[#facc15]" />
                  <span>Grand Final</span>
                </div>
                <MatchCard match={bracket.grandFinal} isGrandFinal />
              </div>
              <div className="flex-1 flex flex-col justify-end pt-3">
                {bracket.bronzeMatch && (
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-2 text-sm font-black text-stone-700 uppercase tracking-wide">
                      <Award className="w-4 h-4 text-amber-700" />
                      <span>Perebutan Juara 3</span>
                    </div>
                    <MatchCard match={bracket.bronzeMatch} compact />
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Footer legend */}
      <div className="px-5 sm:px-6 py-3 bg-stone-50/80 border-t border-stone-200/80 flex items-center justify-between gap-3 text-sm text-stone-700 shrink-0">
        <div className="flex items-center gap-5 font-semibold">
          <span className="flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-full bg-[#d91b24]" />
            Sedang main
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-full bg-emerald-600" />
            Lolos ke babak berikutnya
          </span>
          <span className="hidden md:inline">Single Elimination · kalah langsung gugur</span>
        </div>
        {lastUpdatedLabel && <span className="font-mono tabular-nums text-xs">Sinkron {lastUpdatedLabel}</span>}
      </div>
    </div>
  );
};

/** Cards columns are flexible; connector columns are a fixed 44px. */
function bracketColumns(roundCount: number): string {
  return Array.from({ length: roundCount }, () => "minmax(0,1fr)").join(" 44px ");
}

const RoundLabel: React.FC<{ label: string; sub: string; dot: string }> = ({ label, sub, dot }) => (
  <div className="flex items-center gap-2 min-w-0">
    <span className={`w-3 h-3 rounded-full shrink-0 ${dot}`} />
    <span className="truncate">
      {label} <span className="text-stone-500 font-bold normal-case tracking-normal text-sm">· {sub}</span>
    </span>
  </div>
);

/** Each match gets an equal-height slot so its centre lines up with the connectors. */
const RoundColumn: React.FC<{ matches: BracketMatchNode[] }> = ({ matches }) => (
  <div className="flex flex-col min-h-0">
    {matches.map((m) => (
      <div key={m.id} className="flex-1 flex items-center py-1">
        <div className="w-full">
          <MatchCard match={m} />
        </div>
      </div>
    ))}
  </div>
);

/** Joins every pair of matches on the left into one line feeding the next round. */
const ConnectorColumn: React.FC<{ pairs: number }> = ({ pairs }) => (
  <div className="flex flex-col" aria-hidden="true">
    {Array.from({ length: Math.max(1, pairs) }).map((_, i) => (
      <div key={i} className="flex-1 relative">
        <div className="absolute left-0 right-1/2 top-1/4 bottom-1/4 border-y-[3px] border-r-[3px] border-stone-500 rounded-r-lg" />
        <div className="absolute left-1/2 right-0 top-1/2 -translate-y-px border-t-[3px] border-stone-500" />
      </div>
    ))}
  </div>
);

const MatchCard: React.FC<{ match: BracketMatchNode; isGrandFinal?: boolean; compact?: boolean }> = ({
  match,
  isGrandFinal = false,
  compact = false,
}) => {
  const isLive = match.status === "live";
  const isDone = match.status === "completed" || Boolean(match.team1.isWinner || match.team2.isWinner);
  const time = shortTime(match.time || match.predictedTime);

  return (
    <div
      className={`w-full rounded-xl overflow-hidden bg-white shadow-[0_2px_10px_rgba(15,23,42,0.06)] ${
        isLive
          ? "border-2 border-[#d91b24] shadow-[0_4px_16px_rgba(217,27,36,0.18)]"
          : isGrandFinal
            ? "border-2 border-[#eab308]"
            : isDone
              ? "border-2 border-stone-700"
              : "border-2 border-stone-300"
      }`}
    >
      <div
        className={`px-3 py-1.5 flex items-center justify-between gap-2 text-[13px] font-bold ${
          isLive
            ? "bg-[#d91b24] text-white"
            : isDone
              ? "bg-stone-800 text-white"
              : isGrandFinal
                ? "bg-[#fef9c3] text-amber-900"
                : "bg-stone-100 text-stone-700"
        }`}
      >
        <span className="truncate uppercase tracking-wide">{match.matchTitle}</span>
        <span className="shrink-0 inline-flex items-center gap-1.5 font-mono tabular-nums">
          {isLive ? (
            <>
              <span className="w-2 h-2 rounded-full bg-[#fef08a] animate-pulse" />
              {match.tableNumber ? `LIVE · M${match.tableNumber}` : "LIVE"}
            </>
          ) : isDone ? (
            <span className="text-[#facc15]">SELESAI</span>
          ) : (
            <span>{time ? `${time} · ` : ""}RT{match.raceTo || (isGrandFinal ? 3 : 2)}</span>
          )}
        </span>
      </div>
      <TeamRow team={match.team1} opponent={match.team2} compact={compact} />
      <div className="h-px bg-stone-200" />
      <TeamRow team={match.team2} opponent={match.team1} compact={compact} />
    </div>
  );
};

/**
 * Projector-first: no faded greys or strike-through. Losers stay dark and fully readable;
 * the winner is marked by a thick green bar, solid green score and a check mark.
 */
const TeamRow: React.FC<{ team: BracketTeamSlot; opponent: BracketTeamSlot; compact: boolean }> = ({
  team,
  opponent,
  compact,
}) => {
  const placeholder = isPlaceholder(team);
  const won = Boolean(team.isWinner);
  const lost = Boolean(opponent.isWinner);
  const primary = team.playerName || team.name;
  const secondary = team.playerName ? team.name : null;

  return (
    <div
      className={`flex items-center justify-between gap-2 pl-2.5 pr-3 border-l-[6px] py-1.5 ${
        won ? "border-l-emerald-600 bg-emerald-50" : "border-l-transparent"
      }`}
    >
      <div className="min-w-0 flex-1">
        <p
          className={`truncate leading-tight ${compact ? "text-base" : "text-lg"} ${
            placeholder
              ? "italic font-semibold text-stone-600"
              : won
                ? "font-black text-[#141414]"
                : lost
                  ? "font-bold text-stone-700"
                  : "font-bold text-[#141414]"
          }`}
        >
          {won && <span className="text-emerald-600 mr-1.5">✓</span>}
          {primary}
        </p>
        {secondary && !compact && (
          <p className="truncate text-[13px] leading-tight mt-0.5 font-semibold text-stone-600">{secondary}</p>
        )}
      </div>
      <span
        className={`min-w-10 h-9 px-2 rounded-lg flex items-center justify-center font-mono tabular-nums text-xl font-black shrink-0 ${
          won
            ? "bg-emerald-600 text-white"
            : lost
              ? "bg-stone-200 text-stone-800"
              : "bg-stone-100 text-stone-800"
        }`}
      >
        {placeholder ? "-" : team.score ?? 0}
      </span>
    </div>
  );
};
