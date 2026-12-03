-- Update PJ Meja (table_officials) TI BILLIARD CUP 2026
DELETE FROM table_officials;

INSERT INTO table_officials (id, table_number, table_name, table_type, category_label, pj_name, role, order_no) VALUES
  (1, 1, 'Meja 1', 'match', 'Pertandingan Bola 8', 'Fajar', 'Wasit Utama Meja 1', 1),
  (2, 1, 'Meja 1', 'match', 'Pertandingan Bola 8', 'Syaifal Illahi', 'Pengawas & Pencatat Skor Meja 1', 2),
  (3, 2, 'Meja 2', 'match', 'Pertandingan Bola 8', 'Roy Aziz Barera', 'Wasit Utama Meja 2', 1),
  (4, 2, 'Meja 2', 'match', 'Pertandingan Bola 8', 'Eko', 'Pengawas & Pencatat Skor Meja 2', 2),
  (5, 3, 'Meja 3', 'match', 'Pertandingan Bola 8', 'Rifki', 'Wasit Utama Meja 3', 1),
  (6, 3, 'Meja 3', 'match', 'Pertandingan Bola 8', 'Ariq', 'Pengawas & Pencatat Skor Meja 3', 2),
  (7, 4, 'Meja 4', 'match', 'Pertandingan Bola 8', 'Alif', 'Wasit Utama Meja 4', 1),
  (8, 4, 'Meja 4', 'match', 'Pertandingan Bola 8', 'Dwiky', 'Pengawas & Pencatat Skor Meja 4', 2),
  (9, 5, 'Meja 5', 'match', 'Pertandingan Bola 8', 'Dzakiy Harissalam', 'Wasit Utama Meja 5', 1),
  (10, 5, 'Meja 5', 'match', 'Pertandingan Bola 8', 'Raihan Fuad Syakir', 'Pengawas & Pencatat Skor Meja 5', 2),
  (11, 6, 'Meja 6', 'mini_game', 'Mini Games & Doorprize', 'Witno', 'Koordinator Mini Game Meja 6', 1),
  (12, 6, 'Meja 6', 'mini_game', 'Mini Games & Doorprize', 'Karima', 'PJ Validasi & Doorprize Meja 6', 2)
ON CONFLICT (id) DO UPDATE SET
  table_number = EXCLUDED.table_number,
  table_name = EXCLUDED.table_name,
  table_type = EXCLUDED.table_type,
  category_label = EXCLUDED.category_label,
  pj_name = EXCLUDED.pj_name,
  role = EXCLUDED.role,
  order_no = EXCLUDED.order_no;
