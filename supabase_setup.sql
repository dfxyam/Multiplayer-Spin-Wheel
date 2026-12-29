-- =============================================================================
-- MULTIPLAYER SPIN WHEEL (3-Role Real-Time Random Picker)
-- Skrip Setup Database Supabase (PostgreSQL + Realtime + RLS)
-- =============================================================================
-- Cara pakai:
-- 1. Buka dashboard proyek Supabase Anda -> menu "SQL Editor".
-- 2. Klik "New query", salin & tempel seluruh isi file ini.
-- 3. Klik tombol "Run" (Ctrl/Cmd + Enter).
-- Skrip ini aman dijalankan berulang kali (idempotent) dan juga memperbarui
-- tabel versi lama jika sudah pernah dibuat sebelumnya.
-- =============================================================================

-- 1. Buat tabel utama `rooms`
create table if not exists public.rooms (
  id text primary key,
  host_token text not null,
  spinner_token text default null,
  title text not null default 'UNDIAN BERHADIAH',
  entries jsonb not null default '[]'::jsonb,
  active_spinner_id text default null,
  active_spinner_name text default null,
  target_angle float8 not null default 0,
  spin_id int4 not null default 0,
  winner text default null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  -- Validasi dasar agar data tetap rapi
  constraint rooms_id_length check (char_length(id) >= 4 and char_length(id) <= 16),
  constraint rooms_entries_is_array check (jsonb_typeof(entries) = 'array')
);

-- Upgrade otomatis jika tabel `rooms` sudah dibuat dengan skema lama
alter table public.rooms add column if not exists title text not null default 'UNDIAN BERHADIAH';
alter table public.rooms add column if not exists active_spinner_id text default null;
alter table public.rooms add column if not exists active_spinner_name text default null;
alter table public.rooms add column if not exists updated_at timestamptz not null default now();
alter table public.rooms alter column spinner_token drop not null;

-- Indeks kecil untuk mempermudah pembersihan room lama jika diperlukan
create index if not exists idx_rooms_created_at on public.rooms (created_at desc);

-- 2. Fungsi & trigger otomatis untuk memperbarui kolom `updated_at`
create or replace function public.handle_rooms_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_rooms_updated_at on public.rooms;
create trigger trg_rooms_updated_at
  before update on public.rooms
  for each row
  execute function public.handle_rooms_updated_at();

-- 3. Aktifkan Supabase Realtime untuk tabel `rooms`
alter table public.rooms replica identity full;

do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'rooms'
  ) then
    alter publication supabase_realtime add table public.rooms;
  end if;
end;
$$;

-- 4. Aktifkan Row Level Security (RLS)
alter table public.rooms enable row level security;

-- Hapus policy lama jika ada agar skrip bisa dijalankan ulang tanpa error
drop policy if exists "Allow public read rooms" on public.rooms;
drop policy if exists "Allow public create rooms" on public.rooms;
drop policy if exists "Allow public update rooms" on public.rooms;

-- Policy SELECT: siapa pun yang mengetahui kode room dapat bergabung & menonton
create policy "Allow public read rooms"
  on public.rooms
  for select
  to anon, authenticated
  using (true);

-- Policy INSERT: siapa pun dapat membuat room baru tanpa login
create policy "Allow public create rooms"
  on public.rooms
  for insert
  to anon, authenticated
  with check (
    char_length(id) >= 4
    and char_length(host_token) >= 8
    and jsonb_typeof(entries) = 'array'
  );

-- Policy UPDATE: sinkronisasi daftar & pemutar (Host) serta hasil putaran (Pemutar)
-- Catatan Keamanan:
-- Pada arsitektur static-hosting tanpa backend ini, validasi Host dilakukan di klien
-- menggunakan `host_token` pada URL, dan validasi Pemutar menggunakan `active_spinner_id`.
-- Untuk acara publik skala besar yang membutuhkan proteksi ekstra di sisi database,
-- Anda dapat memindahkan aksi update ke Supabase RPC Function (SECURITY DEFINER).
create policy "Allow public update rooms"
  on public.rooms
  for update
  to anon, authenticated
  using (true)
  with check (
    jsonb_typeof(entries) = 'array'
  );

-- Selesai! Tabel `public.rooms` siap digunakan oleh aplikasi web.
