-- ============================================================================
-- The AC Lab · Nong Genome Curated Facebook News Feed
-- Run this SQL once in Supabase Dashboard -> SQL Editor -> New Query -> Run
-- ============================================================================

-- 1. Table storing AI-curated Facebook Page news posts
create table if not exists public.aclab_fb_news (
  fb_post_id       text primary key,
  page_id          text not null default '61596337405692',
  permalink_url    text not null,
  posted_at        timestamptz not null,
  raw_message      text,
  title_th         text not null,
  title_en         text not null,
  summary_th       text not null,
  summary_en       text not null,
  ai_highlight_th  text,
  ai_highlight_en  text,
  category_key     text not null default 'lab',
  category_th      text not null default 'ข่าวสารแล็บ',
  category_en      text not null default 'Lab Update',
  image_url        text,
  image_source_url text,
  image_alt        text,
  is_relevant      boolean not null default true,
  is_published     boolean not null default true,
  curated_by       text not null default 'nong-genome',
  synced_at        timestamptz not null default now(),
  created_at       timestamptz not null default now()
);

create index if not exists idx_aclab_fb_news_feed
  on public.aclab_fb_news (posted_at desc)
  where is_relevant = true and is_published = true;

-- 2. Sync state table (prevents redundant Facebook API calls on auto-refresh)
create table if not exists public.aclab_fb_sync_meta (
  id             text primary key default 'default',
  last_synced_at timestamptz,
  last_status    text,
  last_count     integer default 0,
  updated_at     timestamptz not null default now()
);

insert into public.aclab_fb_sync_meta (id, last_status, last_count)
values ('default', 'initialized', 0)
on conflict (id) do nothing;

-- 3. Row Level Security: public website can READ published news only; only Edge Function (service_role) writes
alter table public.aclab_fb_news enable row level security;
alter table public.aclab_fb_sync_meta enable row level security;

drop policy if exists "Public can read published curated FB news" on public.aclab_fb_news;
create policy "Public can read published curated FB news"
  on public.aclab_fb_news
  for select
  to anon, authenticated
  using (is_relevant = true and is_published = true);

drop policy if exists "Public can read sync status" on public.aclab_fb_sync_meta;
create policy "Public can read sync status"
  on public.aclab_fb_sync_meta
  for select
  to anon, authenticated
  using (true);

-- 4. Public Storage Bucket to permanently mirror Facebook post images
--    (Facebook CDN image URLs expire after a few days, so we cache them here!)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'aclab-fb-news',
  'aclab-fb-news',
  true,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp', 'image/gif']
)
on conflict (id) do update
  set public = true,
      file_size_limit = 5242880;

drop policy if exists "Public can view aclab-fb-news images" on storage.objects;
create policy "Public can view aclab-fb-news images"
  on storage.objects
  for select
  to anon, authenticated
  using (bucket_id = 'aclab-fb-news');

-- ============================================================================
-- OPTIONAL: Auto-sync every 10 minutes via pg_cron + pg_net
-- (Even without this, the website auto-triggers a throttled background sync
--  every 5 minutes whenever visitors open the homepage!)
-- Uncomment & run if you enable pg_cron + pg_net in Database -> Extensions:
-- ============================================================================
-- select cron.schedule(
--   'aclab-fb-news-auto-sync',
--   '*/10 * * * *',
--   $$
--   select net.http_post(
--     url := 'https://nmzwvxdegtfartbhoixx.supabase.co/functions/v1/fb-news-sync?auto=1',
--     headers := '{"Content-Type": "text/plain"}'::jsonb,
--     body := '{"action":"sync","auto":true}'
--   );
--   $$
-- );
