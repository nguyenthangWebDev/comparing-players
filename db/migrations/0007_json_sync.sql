-- Nội dung file src/data/players/<slug>.json lần cuối CSDL đồng bộ với nó (lúc seed hoặc export).
-- db:seed dựa vào đây để biết file JSON có đổi từ bên ngoài (git pull) hay không, thay vì so ngày
-- dataSource.updatedAt — ngày đó là ngày của nguồn dữ liệu, không phải ngày sửa.
create table if not exists json_sync (
  slug text primary key,
  sha256 text not null,
  synced_at timestamptz not null default now()
);
