import { MobilePresensiView } from "@/components/presensi/MobilePresensiView";
import { Metadata } from "next";

export const metadata: Metadata = {
  title: "Presensi Cepat (Mobile) — TI BILLIARD CUP 2026",
  description:
    "Halaman mobile-first khusus panitia untuk input presensi kehadiran peserta secara cepat dan sinkron live.",
};

export default function PresensiPage() {
  return <MobilePresensiView />;
}
