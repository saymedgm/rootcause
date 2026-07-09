create table if not exists public.incident_posts (
    id bigserial primary key,
    title varchar(150) not null,
    service varchar(255) not null,
    severity varchar(255) not null,
    description text not null,
    recovery_action text not null,
    author varchar(255),
    likes integer not null default 0,
    created_at timestamp not null default now()
);

create index if not exists incident_posts_created_at_idx
    on public.incident_posts (created_at desc);

-- =========================================================================
-- Supabase Storage Setup for Option 2 (incident-images bucket)
-- =========================================================================

-- 1. Create a public storage bucket for incident images
insert into storage.buckets (id, name, public)
values ('incident-images', 'incident-images', true)
on conflict (id) do nothing;

-- 2. Enable public read access to images in the bucket
create policy "Allow Public Select Access"
on storage.objects for select
using ( bucket_id = 'incident-images' );

-- 3. Allow Google Authenticated users to upload images
create policy "Allow Authenticated Insert Access"
on storage.objects for insert
with check (
    bucket_id = 'incident-images'
    and auth.role() = 'authenticated'
);

