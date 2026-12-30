-- ============================================================
-- Skema Pangkalan Data Supabase untuk Dashboard PPD Tuaran
-- Tampal & jalankan di: Supabase -> SQL Editor -> New query
-- ============================================================

-- 1. Jadual senarai sekolah
create table if not exists public.schools (
  kod text primary key,
  nama text not null,
  peringkat text,
  jenis text,
  prasekolah text check (prasekolah in ('ADA', 'TIADA') or prasekolah is null),
  updated_at timestamptz not null default now()
);

-- 2. Jadual skor tahunan setiap sekolah (JSONB supaya mudah sokong tahun baharu)
create table if not exists public.school_years (
  school_kod text not null references public.schools(kod) on delete cascade,
  year integer not null check (year between 2000 and 2100),
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (school_kod, year)
);

-- 3. Indeks untuk carian pantas
create index if not exists idx_school_years_year on public.school_years(year);
create index if not exists idx_schools_jenis on public.schools(jenis);

-- 4. Fungsi automatik kemas kini updated_at
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_schools_updated_at on public.schools;
create trigger trg_schools_updated_at
  before update on public.schools
  for each row execute function public.set_updated_at();

drop trigger if exists trg_school_years_updated_at on public.school_years;
create trigger trg_school_years_updated_at
  before update on public.school_years
  for each row execute function public.set_updated_at();

-- 5. KESELAMATAN: Aktifkan Row Level Security (RLS)
-- Tiada akses awam (anon) terus daripada pelayar.
-- Hanya fungsi pelayan Vercel (menggunakan SUPABASE_SERVICE_ROLE_KEY) boleh baca & tulis.
alter table public.schools enable row level security;
alter table public.school_years enable row level security;
