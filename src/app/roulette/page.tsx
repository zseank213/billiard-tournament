import React from "react";
import Link from "next/link";
import { Metadata } from "next";
import { Lock, Trophy, TableProperties, ArrowRight, CheckCircle2, CalendarClock } from "lucide-react";

export const metadata: Metadata = {
  title: "Pengundian Grup Ditutup — TI BILLIARD CUP 2026",
  description:
    "Pengundian pembagian grup TI BILLIARD CUP 2026 telah ditutup karena seluruh pertandingan resmi sudah dimulai.",
};

export default function RoulettePage() {
  return (
    <div className="max-w-3xl mx-auto w-full min-w-0 px-4 sm:px-6 lg:px-8 py-12 sm:py-20">
      <div className="bg-white rounded-3xl border border-slate-200 shadow-xl overflow-hidden">
        {/* Top Accent Banner */}
        <div className="bg-gradient-to-r from-slate-900 via-slate-800 to-red-900 px-6 sm:px-10 py-10 text-center text-white relative">
          <div className="w-16 h-16 rounded-2xl bg-white/10 backdrop-blur-md border border-white/20 flex items-center justify-center mx-auto mb-4 shadow-inner">
            <Lock className="w-8 h-8 text-amber-300" />
          </div>

          <span className="inline-flex items-center gap-1.5 text-[11px] font-black uppercase tracking-widest bg-red-600/90 text-white px-3.5 py-1 rounded-full border border-red-400/40">
            <CalendarClock className="w-3.5 h-3.5" />
            <span>Akses Undian Ditutup</span>
          </span>

          <h1 className="text-2xl sm:text-3xl font-black uppercase tracking-tight mt-4">
            Pengundian Grup Telah Selesai
          </h1>
          <p className="text-sm text-slate-200/90 mt-2 max-w-xl mx-auto leading-relaxed">
            Pertandingan resmi <strong className="text-white">TI BILLIARD CUP 2026</strong> sudah dimulai.
            Halaman Wheel of Names (<code className="text-amber-200 font-mono text-xs">/roulette</code>) telah
            dinonaktifkan agar hasil pembagian grup dan jadwal pertandingan tetap terkunci dan sah.
          </p>
        </div>

        {/* Body Content */}
        <div className="p-6 sm:p-10 space-y-6">
          <div className="bg-emerald-50/80 border border-emerald-200 rounded-2xl p-4 sm:p-5 flex items-start gap-3">
            <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
            <div className="text-xs sm:text-sm text-emerald-950 space-y-1">
              <p className="font-black">Seluruh Grup &amp; Jadwal 5 Meja Sudah Resmi Ditetapkan</p>
              <p className="text-emerald-800/90 leading-relaxed">
                Anda dapat memantau klasemen sementara, hasil pertandingan terbaru, prediksi jadwal 5 meja, serta
                bagan Playoffs secara langsung melalui menu di bawah ini.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            <Link
              href="/group-stage"
              className="flex items-center justify-between gap-3 px-5 py-4 rounded-2xl bg-red-600 hover:bg-red-700 text-white font-black text-xs sm:text-sm uppercase tracking-wider shadow-md shadow-red-600/20 transition-all"
            >
              <span className="flex items-center gap-2.5">
                <TableProperties className="w-4 h-4 shrink-0" />
                <span>Klasemen &amp; Jadwal Grup</span>
              </span>
              <ArrowRight className="w-4 h-4 shrink-0" />
            </Link>

            <Link
              href="/playoffs"
              className="flex items-center justify-between gap-3 px-5 py-4 rounded-2xl bg-slate-900 hover:bg-slate-800 text-white font-black text-xs sm:text-sm uppercase tracking-wider shadow-md transition-all"
            >
              <span className="flex items-center gap-2.5">
                <Trophy className="w-4 h-4 text-amber-400 shrink-0" />
                <span>Bagan Playoffs</span>
              </span>
              <ArrowRight className="w-4 h-4 shrink-0" />
            </Link>
          </div>

          <div className="text-center pt-2">
            <Link
              href="/"
              className="text-xs font-bold text-slate-500 hover:text-slate-800 underline underline-offset-4 transition-colors"
            >
              Kembali ke Halaman Utama TI Billiard Cup 2026
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
