import { LiveBoardView } from "@/components/live-board/LiveBoardView";
import { Metadata } from "next";

export const metadata: Metadata = {
  title: "Arena Live Board Playoff (Proyektor) — TI BILLIARD CUP 2026",
  description:
    "Tampilan layar proyektor sesi playoff: status meja, antrian panggil, dan bagan gugur Perempat Final hingga Grand Final secara live.",
};

export default function LiveBoardPlayoffsPage() {
  return <LiveBoardView mode="playoff" />;
}
