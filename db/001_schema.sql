-- INDUS APPS Store — schema v1 (2026-12-20)
-- Security first: RLS on every table, least-privilege policies,
-- one login, role read from profiles. Admin panel is a separate site;
-- team has no final-approval power (enforced in app logic + policies below).

create extension if not exists pgcrypto;

-- ---------- Projects (unified admin/team panel: every INDUS project) ----------
create table if not exists public.projects (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null,
  name text not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

-- ---------- Profiles (role lives here, never chosen on login page) ----------
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  display_name text,
  role text not null default 'user' check (role in ('user','developer','team','admin')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------- Categories ----------
create table if not exists public.categories (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null,
  name text not null,
  sort_order int not null default 0
);

-- ---------- Apps ----------
create table if not exists public.apps (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null,
  name text not null,
  developer_name text not null default 'INDUS',
  developer_id uuid references public.profiles(id) on delete set null,
  category_id uuid references public.categories(id) on delete set null,
  short_description text,
  description text,
  icon_url text,
  banner_url text,
  screenshots jsonb not null default '[]'::jsonb,
  status text not null default 'draft'
    check (status in ('draft','in_review','approved','rejected','coming_soon','planned')),
  source_type text not null default 'official_link'
    check (source_type in ('hosted_apk','official_link','permission_pending')),
  apk_url text,
  official_url text,
  version text,
  size_mb numeric,
  age_rating text,
  is_featured boolean not null default false,
  is_indie_spotlight boolean not null default false,
  -- Sach Wala Store facts (shown in plain language on the app page)
  data_usage text,
  works_on_low_end boolean,
  permissions_info text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------- Wishlist / My Apps ----------
create table if not exists public.wishlist (
  user_id uuid not null references public.profiles(id) on delete cascade,
  app_id uuid not null references public.apps(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, app_id)
);

-- ---------- Developer submissions ----------
create table if not exists public.app_submissions (
  id uuid primary key default gen_random_uuid(),
  developer_id uuid not null references public.profiles(id) on delete cascade,
  app_id uuid references public.apps(id) on delete set null,
  status text not null default 'in_review'
    check (status in ('in_review','checked_by_team','approved','rejected')),
  reviewer_notes text,
  submitted_at timestamptz not null default now(),
  reviewed_at timestamptz
);

-- ---------- Reports ----------
create table if not exists public.reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid references public.profiles(id) on delete set null,
  app_id uuid references public.apps(id) on delete set null,
  reason text not null,
  details text,
  status text not null default 'open' check (status in ('open','in_progress','resolved','dismissed')),
  created_at timestamptz not null default now()
);

-- ---------- Team tasks (per project, for the unified panel) ----------
create table if not exists public.team_tasks (
  id uuid primary key default gen_random_uuid(),
  project_slug text not null default 'indus-apps-store',
  title text not null,
  description text,
  assigned_to uuid references public.profiles(id) on delete set null,
  status text not null default 'todo' check (status in ('todo','in_progress','done')),
  due_date date,
  created_at timestamptz not null default now()
);

-- ---------- App Request Board ----------
create table if not exists public.app_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles(id) on delete set null,
  title text not null,
  description text,
  status text not null default 'open'
    check (status in ('open','planned','in_progress','done','declined')),
  created_at timestamptz not null default now()
);

create table if not exists public.app_request_votes (
  request_id uuid not null references public.app_requests(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (request_id, user_id)
);

-- ---------- Announcements ----------
create table if not exists public.announcements (
  id uuid primary key default gen_random_uuid(),
  project_slug text not null default 'indus-apps-store',
  title text not null,
  body text,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create index if not exists apps_status_idx on public.apps(status);
create index if not exists apps_category_idx on public.apps(category_id);
create index if not exists apps_developer_idx on public.apps(developer_id);
create index if not exists submissions_status_idx on public.app_submissions(status);
create index if not exists reports_status_idx on public.reports(status);
create index if not exists votes_request_idx on public.app_request_votes(request_id);

-- ---------- Role helpers ----------
create or replace function public.current_role()
returns text language sql stable security definer set search_path = public as $$
  select role from public.profiles where id = auth.uid()
$$;

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(public.current_role() = 'admin', false)
$$;

create or replace function public.is_team_or_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(public.current_role() in ('team','admin'), false)
$$;

-- ---------- New user -> profile (role always starts as 'user') ----------
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email, display_name)
  values (new.id, new.email, coalesce(new.raw_user_meta_data->>'display_name', split_part(new.email,'@',1)))
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------- Role can only be changed by an admin ----------
create or replace function public.guard_role_change()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.role is distinct from old.role and not public.is_admin() then
    raise exception 'Only an admin can change roles';
  end if;
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists profiles_guard_role on public.profiles;
create trigger profiles_guard_role
  before update on public.profiles
  for each row execute function public.guard_role_change();

-- ---------- Row Level Security ----------
alter table public.projects enable row level security;
alter table public.profiles enable row level security;
alter table public.categories enable row level security;
alter table public.apps enable row level security;
alter table public.wishlist enable row level security;
alter table public.app_submissions enable row level security;
alter table public.reports enable row level security;
alter table public.team_tasks enable row level security;
alter table public.app_requests enable row level security;
alter table public.app_request_votes enable row level security;
alter table public.announcements enable row level security;

-- projects: public read, admin write
drop policy if exists projects_read on public.projects;
create policy projects_read on public.projects for select using (true);
drop policy if exists projects_admin on public.projects;
create policy projects_admin on public.projects for all using (public.is_admin()) with check (public.is_admin());

-- profiles: own row, team/admin can read, admin manages
drop policy if exists profiles_read on public.profiles;
create policy profiles_read on public.profiles for select
  using (id = auth.uid() or public.is_team_or_admin());
drop policy if exists profiles_update_own on public.profiles;
create policy profiles_update_own on public.profiles for update
  using (id = auth.uid() or public.is_admin())
  with check (id = auth.uid() or public.is_admin());
drop policy if exists profiles_admin_delete on public.profiles;
create policy profiles_admin_delete on public.profiles for delete using (public.is_admin());

-- categories: public read, admin write
drop policy if exists categories_read on public.categories;
create policy categories_read on public.categories for select using (true);
drop policy if exists categories_admin on public.categories;
create policy categories_admin on public.categories for all using (public.is_admin()) with check (public.is_admin());

-- apps: public sees approved/coming_soon/planned; developer sees own; team/admin see all
drop policy if exists apps_read on public.apps;
create policy apps_read on public.apps for select
  using (status in ('approved','coming_soon','planned')
         or developer_id = auth.uid()
         or public.is_team_or_admin());
drop policy if exists apps_insert on public.apps;
create policy apps_insert on public.apps for insert
  with check (public.is_admin()
              or (developer_id = auth.uid() and public.current_role() in ('developer','admin')));
drop policy if exists apps_update on public.apps;
create policy apps_update on public.apps for update
  using (public.is_admin() or developer_id = auth.uid())
  with check (public.is_admin() or developer_id = auth.uid());
drop policy if exists apps_delete on public.apps;
create policy apps_delete on public.apps for delete using (public.is_admin());

-- wishlist: strictly own
drop policy if exists wishlist_own on public.wishlist;
create policy wishlist_own on public.wishlist for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- submissions: developer own, team/admin review
drop policy if exists submissions_read on public.app_submissions;
create policy submissions_read on public.app_submissions for select
  using (developer_id = auth.uid() or public.is_team_or_admin());
drop policy if exists submissions_insert on public.app_submissions;
create policy submissions_insert on public.app_submissions for insert
  with check (developer_id = auth.uid());
drop policy if exists submissions_update on public.app_submissions;
create policy submissions_update on public.app_submissions for update
  using (public.is_team_or_admin()) with check (public.is_team_or_admin());
drop policy if exists submissions_delete on public.app_submissions;
create policy submissions_delete on public.app_submissions for delete using (public.is_admin());

-- reports: anyone signed in can report; own + team/admin read; team/admin handle
drop policy if exists reports_insert on public.reports;
create policy reports_insert on public.reports for insert
  with check (reporter_id = auth.uid());
drop policy if exists reports_read on public.reports;
create policy reports_read on public.reports for select
  using (reporter_id = auth.uid() or public.is_team_or_admin());
drop policy if exists reports_update on public.reports;
create policy reports_update on public.reports for update
  using (public.is_team_or_admin()) with check (public.is_team_or_admin());

-- team tasks: team/admin only; admin creates/deletes
drop policy if exists tasks_read on public.team_tasks;
create policy tasks_read on public.team_tasks for select using (public.is_team_or_admin());
drop policy if exists tasks_insert on public.team_tasks;
create policy tasks_insert on public.team_tasks for insert with check (public.is_admin());
drop policy if exists tasks_update on public.team_tasks;
create policy tasks_update on public.team_tasks for update
  using (public.is_team_or_admin()) with check (public.is_team_or_admin());
drop policy if exists tasks_delete on public.team_tasks;
create policy tasks_delete on public.team_tasks for delete using (public.is_admin());

-- request board: public read, signed-in create, own/admin update
drop policy if exists requests_read on public.app_requests;
create policy requests_read on public.app_requests for select using (true);
drop policy if exists requests_insert on public.app_requests;
create policy requests_insert on public.app_requests for insert
  with check (user_id = auth.uid());
drop policy if exists requests_update on public.app_requests;
create policy requests_update on public.app_requests for update
  using (user_id = auth.uid() or public.is_admin())
  with check (user_id = auth.uid() or public.is_admin());
drop policy if exists requests_delete on public.app_requests;
create policy requests_delete on public.app_requests for delete using (public.is_admin());

-- votes: public read (counts), own insert/delete
drop policy if exists votes_read on public.app_request_votes;
create policy votes_read on public.app_request_votes for select using (true);
drop policy if exists votes_insert on public.app_request_votes;
create policy votes_insert on public.app_request_votes for insert
  with check (user_id = auth.uid());
drop policy if exists votes_delete on public.app_request_votes;
create policy votes_delete on public.app_request_votes for delete
  using (user_id = auth.uid());

-- announcements: public reads active, admin manages
drop policy if exists announcements_read on public.announcements;
create policy announcements_read on public.announcements for select
  using (is_active or public.is_admin());
drop policy if exists announcements_admin on public.announcements;
create policy announcements_admin on public.announcements for all
  using (public.is_admin()) with check (public.is_admin());

-- ---------- Seed: projects, categories, INDUS apps (honest status) ----------
insert into public.projects (slug, name) values
  ('indus-apps-store','INDUS APPS Store'),
  ('indus-arena','INDUS Arena')
on conflict (slug) do nothing;

insert into public.categories (slug, name, sort_order) values
  ('games','Games',1),('productivity','Productivity',2),('education','Education',3),
  ('tools','Tools',4),('photo-video','Photo & Video',5),('communication','Communication',6)
on conflict (slug) do nothing;

insert into public.apps (slug, name, developer_name, category_id, short_description, status, source_type, is_featured)
select 'indus-arena','INDUS Arena','INDUS', id,
  'Gaming community: player profiles, clans, teammate finder, scrims and leaderboard.',
  'coming_soon','official_link', true
from public.categories where slug='games'
on conflict (slug) do nothing;

insert into public.apps (slug, name, developer_name, category_id, short_description, status, source_type)
select v.slug, v.name, 'INDUS', c.id, v.descr, v.status, 'official_link'
from (values
  ('studyspark','StudySpark','education','Study help and revision tools for students.','coming_soon'),
  ('indus-notes','INDUS Notes','productivity','Fast, simple notes that work offline.','coming_soon'),
  ('promptdesk','PromptDesk','productivity','Organise and reuse your AI prompts.','planned'),
  ('pixelkit','PixelKit','photo-video','Quick photo tools for everyday edits.','planned'),
  ('quickconvert','QuickConvert','tools','Convert files and units in seconds.','coming_soon'),
  ('arena-companion','Arena Companion','games','Companion tools for competitive players.','planned'),
  ('indus-vpn','INDUS VPN','tools','Simple, honest VPN.','planned')
) as v(slug,name,cat,descr,status)
join public.categories c on c.slug = v.cat
on conflict (slug) do nothing;

-- ---------- Grants (RLS policies above still decide every row) ----------
grant usage on schema public to anon, authenticated;
grant select on public.projects, public.categories, public.apps,
  public.app_requests, public.app_request_votes, public.announcements to anon;
grant select, insert, update, delete on public.profiles, public.apps,
  public.wishlist, public.app_submissions, public.reports, public.team_tasks,
  public.app_requests, public.app_request_votes, public.announcements,
  public.projects, public.categories to authenticated;
grant execute on function public.current_role(), public.is_admin(), public.is_team_or_admin() to anon, authenticated;

-- App icon storage: public read, each developer uploads only into their own folder
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('app-icons','app-icons', true, 2097152, array['image/png','image/jpeg','image/webp','image/svg+xml'])
on conflict (id) do nothing;
create policy "app icons public read" on storage.objects for select
  using (bucket_id='app-icons');
create policy "developers upload own icons" on storage.objects for insert to authenticated
  with check (bucket_id='app-icons' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "developers update own icons" on storage.objects for update to authenticated
  using (bucket_id='app-icons' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "developers delete own icons" on storage.objects for delete to authenticated
  using (bucket_id='app-icons' and (storage.foldername(name))[1] = auth.uid()::text);
