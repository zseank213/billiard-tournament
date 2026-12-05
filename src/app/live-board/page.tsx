import { LiveBoardView } from "@/components/live-board/LiveBoardView";
import { Metadata } from "next";

export const metadata: Metadata = {
  title: "Arena Live Board (Proyektor) — TI BILLIARD CUP 2026",
  description:
    "Tampilan layar proyektor arena: status meja sedang bermain, antrian partai siap main berikutnya, dan klasemen grup resmi.",
};

export default function LiveBoardPage() {
  return <LiveBoardView />;
}
