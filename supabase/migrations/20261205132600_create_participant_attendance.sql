-- =============================================================================
-- TI BILLIARD CUP 2026 - TABEL PRESENSI KEHADIRAN PESERTA HARIAN
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.participant_attendance (
    attendance_date DATE NOT NULL,
    athlete_key TEXT NOT NULL,
    athlete_name TEXT NOT NULL,
    bidang_name TEXT NOT NULL DEFAULT '',
    checked_in BOOLEAN NOT NULL DEFAULT true,
    checked_in_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    PRIMARY KEY (attendance_date, athlete_key)
);

CREATE INDEX IF NOT EXISTS idx_attendance_date
    ON public.participant_attendance (attendance_date);

CREATE INDEX IF NOT EXISTS idx_attendance_date_checked
    ON public.participant_attendance (attendance_date, checked_in);

ALTER TABLE public.participant_attendance ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public can view participant_attendance" ON public.participant_attendance;
CREATE POLICY "Public can view participant_attendance"
    ON public.participant_attendance
    FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "Public can manage participant_attendance" ON public.participant_attendance;
CREATE POLICY "Public can manage participant_attendance"
    ON public.participant_attendance
    FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);
