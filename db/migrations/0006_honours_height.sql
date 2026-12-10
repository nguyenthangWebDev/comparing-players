-- Danh hiệu (đếm từ mục "Honours" của nguồn) và chiều cao.
-- honours null = nguồn không có mục danh hiệu (thiếu ≠ 0).
alter table players add column honours jsonb;
alter table players add column height_cm smallint check (height_cm between 140 and 220);
