-- Friends Memory Wall - Supabase setup script
-- Run this once in your Supabase project's SQL Editor.

-- 1. Create the memories table
create table if not exists public.memories (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) between 1 and 40),
  message text check (message is null or char_length(message) <= 400),
  photo_url text,
  audio_url text,
  audio_duration integer check (audio_duration is null or audio_duration >= 0),
  card_tint text default 'peach',
  created_at timestamptz not null default now(),
  constraint at_least_one_content check (
    coalesce(nullif(trim(message), ''), photo_url, audio_url) is not null
  )
);

-- Index for fast newest-first loading
create index if not exists memories_created_at_idx
  on public.memories (created_at desc);

-- 2. Enable Row Level Security and allow anyone with the link to read & post
alter table public.memories enable row level security;

drop policy if exists "Public read memories" on public.memories;
create policy "Public read memories"
  on public.memories
  for select
  to anon, authenticated
  using (true);

drop policy if exists "Public insert memories" on public.memories;
create policy "Public insert memories"
  on public.memories
  for insert
  to anon, authenticated
  with check (true);

-- 3. Create public storage bucket for photos & voice messages
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'memories',
  'memories',
  true,
  10485760, -- 10 MB max per file
  array[
    'image/jpeg',
    'image/png',
    'image/webp',
    'image/gif',
    'audio/webm',
    'audio/mp4',
    'audio/mpeg',
    'audio/ogg',
    'audio/wav',
    'audio/x-wav',
    'audio/x-m4a',
    'audio/aac'
  ]
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- Allow anyone with the link to view and upload files inside the "memories" bucket
drop policy if exists "Public read memory media" on storage.objects;
create policy "Public read memory media"
  on storage.objects
  for select
  to anon, authenticated
  using (bucket_id = 'memories');

drop policy if exists "Public upload memory media" on storage.objects;
create policy "Public upload memory media"
  on storage.objects
  for insert
  to anon, authenticated
  with check (bucket_id = 'memories');
