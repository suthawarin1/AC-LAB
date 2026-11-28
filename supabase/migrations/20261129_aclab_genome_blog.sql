-- ============================================================================
-- The AC Lab · Nong Genome Autonomous Daily Lab Blog
-- Run once in Supabase Dashboard -> SQL Editor -> New Query -> Run
-- ============================================================================

create table if not exists public.aclab_genome_blog (
  id                text primary key,
  publish_date      date not null unique,
  theme_key         text not null default 'knowledge-deep-dive',
  category_th       text not null default 'ความรู้จากน้อง Genome',
  category_en       text not null default 'Nong Genome Insights',
  tags              text[] not null default '{}',
  title_th          text not null,
  title_en          text not null,
  summary_th        text not null,
  summary_en        text not null,
  sections          jsonb not null default '[]'::jsonb,
  key_takeaways_th  text[] not null default '{}',
  key_takeaways_en  text[] not null default '{}',
  genome_note_th    text,
  genome_note_en    text,
  cover_image_url   text,
  cover_caption     text,
  sources           jsonb not null default '[]'::jsonb,
  reading_minutes   integer not null default 3,
  is_published      boolean not null default true,
  authored_by       text not null default 'nong-genome',
  created_at        timestamptz not null default now()
);

create index if not exists idx_aclab_genome_blog_date
  on public.aclab_genome_blog (publish_date desc)
  where is_published = true;

-- Row Level Security: public website reads published daily posts; only Edge Function writes
alter table public.aclab_genome_blog enable row level security;

drop policy if exists "Public can read published Nong Genome daily blog" on public.aclab_genome_blog;
create policy "Public can read published Nong Genome daily blog"
  on public.aclab_genome_blog
  for select
  to anon, authenticated
  using (is_published = true);

-- ============================================================================
-- OPTIONAL: Auto-publish every morning at 08:00 Thailand time (01:00 UTC)
-- (Even without pg_cron, the Lab Blog page automatically triggers generation
--  on the first visit of each day!)
-- ============================================================================
-- select cron.schedule(
--   'aclab-genome-daily-blog',
--   '0 1 * * *',
--   $$
--   select net.http_post(
--     url := 'https://nmzwvxdegtfartbhoixx.supabase.co/functions/v1/genome-blog-daily?auto=1',
--     headers := '{"Content-Type": "text/plain"}'::jsonb,
--     body := '{"action":"generate","auto":true}'
--   );
--   $$
-- );
