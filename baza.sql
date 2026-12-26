-- ════════════════════════════════════════════════════════════════════
-- Prijemni · Biologija (Medicinski fakultet Novi Sad) — nalozi i napredak
--
-- Ovo pokreće build.js pri svakom objavljivanju na Renderu, ništa se ne
-- kopira ručno. Postojeći nalozi i napredak ostaju, osvežavaju se samo funkcije.
-- Može i u Supabase projektu koji već koristi druga aplikacija: sve tabele i
-- funkcije počinju sa bio_ i ne diraju ništa drugo.
--
-- Zašto ovako: sajt je običan HTML i svako može da vidi javni ključ. Zato
-- javni ključ ne vidi nijednu tabelu, a sve ide kroz funkcije ispod, koje
-- same proveravaju prijavu. Lozinke se čuvaju samo kao bcrypt heš, a u
-- tabeli sesija stoji heš tokena, ne sam token.
-- ════════════════════════════════════════════════════════════════════

create extension if not exists pgcrypto with schema extensions;

create table if not exists public.bio_users (
  id            bigint generated always as identity primary key,
  username      text not null unique check (username ~ '^[a-z0-9._-]{3,40}$'),
  full_name     text not null default '',
  pass_hash     text not null,
  role          text not null default 'student' check (role in ('student', 'admin')),
  failed_logins int  not null default 0,
  locked_until  timestamptz,
  created_at    timestamptz not null default now()
);

create table if not exists public.bio_sessions (
  token_hash text primary key,
  user_id    bigint not null references public.bio_users (id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '180 days'
);
create index if not exists bio_sessions_user_idx on public.bio_sessions (user_id);

create table if not exists public.bio_progress (
  user_id    bigint primary key references public.bio_users (id) on delete cascade,
  data       jsonb  not null default '{}'::jsonb,
  rev        bigint not null default 0,
  updated_at timestamptz not null default now()
);

-- Javni ključ (anon) ne sme da čita tabele direktno — inače bi svako ko otvori
-- stranicu mogao da izlista naloge i heševe lozinki.
alter table public.bio_users    enable row level security;
alter table public.bio_sessions enable row level security;
alter table public.bio_progress enable row level security;
revoke all on table public.bio_users, public.bio_sessions, public.bio_progress from anon, authenticated;


-- ── interne pomoćne funkcije (nisu dostupne spolja) ─────────────────

create or replace function public.bio_hash(p_token text)
returns text
language sql immutable
set search_path = public, extensions, pg_temp
as $$ select encode(digest(coalesce(p_token, ''), 'sha256'), 'hex') $$;

create or replace function public.bio_auth(p_token text, p_admin boolean default false)
returns public.bio_users
language plpgsql security definer
set search_path = public, extensions, pg_temp
as $$
declare
  u public.bio_users;
begin
  select usr.* into u
    from public.bio_sessions s
    join public.bio_users usr on usr.id = s.user_id
   where s.token_hash = public.bio_hash(p_token)
     and s.expires_at > now();
  if not found then
    -- hint služi aplikaciji da prepozna isteklu prijavu i vrati ekran za prijavu
    raise exception 'Пријава је истекла. Пријави се поново.' using hint = 'bio_auth';
  end if;
  if p_admin and u.role <> 'admin' then
    raise exception 'Ово може само администратор.';
  end if;
  return u;
end $$;


-- ── prijava ─────────────────────────────────────────────────────────

-- Greška se vraća kao rezultat, a ne kao exception: exception bi poništio i
-- upis brojača pogrešnih pokušaja, pa zaključavanje nikad ne bi proradilo.
create or replace function public.bio_login(p_username text, p_password text)
returns json
language plpgsql security definer
set search_path = public, extensions, pg_temp
as $$
declare
  u       public.bio_users;
  v_token text;
  v_err   constant text := 'Погрешно корисничко име или лозинка.';
begin
  select * into u from public.bio_users where username = lower(btrim(coalesce(p_username, '')));
  if not found then
    perform crypt('x', gen_salt('bf', 8));  -- isto trajanje kao kad nalog postoji
    return json_build_object('ok', false, 'error', v_err);
  end if;

  if u.locked_until is not null and u.locked_until > now() then
    return json_build_object('ok', false, 'error', 'Превише погрешних покушаја. Сачекај 10 минута па покушај поново.');
  end if;

  if crypt(coalesce(p_password, ''), u.pass_hash) <> u.pass_hash then
    update public.bio_users
       set failed_logins = case when failed_logins + 1 >= 8 then 0 else failed_logins + 1 end,
           locked_until  = case when failed_logins + 1 >= 8 then now() + interval '10 minutes' end
     where id = u.id;
    return json_build_object('ok', false, 'error', v_err);
  end if;

  update public.bio_users set failed_logins = 0, locked_until = null where id = u.id;
  delete from public.bio_sessions where expires_at < now();

  v_token := encode(gen_random_bytes(32), 'hex');
  insert into public.bio_sessions (token_hash, user_id) values (public.bio_hash(v_token), u.id);

  return json_build_object(
    'ok', true,
    'token', v_token,
    'user', json_build_object('username', u.username, 'full_name', u.full_name, 'role', u.role));
end $$;

create or replace function public.bio_logout(p_token text)
returns json
language sql security definer
set search_path = public, extensions, pg_temp
as $$
  delete from public.bio_sessions where token_hash = public.bio_hash(p_token);
  select json_build_object('ok', true);
$$;


-- ── napredak ────────────────────────────────────────────────────────

create or replace function public.bio_load(p_token text)
returns json
language plpgsql security definer
set search_path = public, extensions, pg_temp
as $$
declare
  u  public.bio_users;
  pr public.bio_progress;
begin
  u := public.bio_auth(p_token);
  -- ko redovno uči, ne treba da se ponovo prijavljuje
  update public.bio_sessions set expires_at = now() + interval '180 days'
   where token_hash = public.bio_hash(p_token);
  select * into pr from public.bio_progress where user_id = u.id;
  return json_build_object(
    'user', json_build_object('username', u.username, 'full_name', u.full_name, 'role', u.role),
    'data', pr.data,
    'rev',  coalesce(pr.rev, 0));
end $$;

-- p_rev je verzija koju je uređaj poslednji put video. Ako je u međuvremenu
-- drugi uređaj sačuvao noviju, ne prepisujemo je: vraćamo je uređaju da spoji
-- oba napretka i pošalje ponovo.
create or replace function public.bio_save(p_token text, p_data jsonb, p_rev bigint)
returns json
language plpgsql security definer
set search_path = public, extensions, pg_temp
as $$
declare
  u     public.bio_users;
  v_rev bigint;
begin
  u := public.bio_auth(p_token);
  if p_data is null or jsonb_typeof(p_data) <> 'object' then
    raise exception 'Неисправни подаци о напретку.';
  end if;
  if pg_column_size(p_data) > 1000000 then
    raise exception 'Подаци о напретку су превелики.';
  end if;

  insert into public.bio_progress as pr (user_id, data, rev, updated_at)
  values (u.id, p_data, 1, now())
  on conflict (user_id) do update
     set data = excluded.data, rev = pr.rev + 1, updated_at = now()
   where pr.rev = coalesce(p_rev, 0)
  returning pr.rev into v_rev;

  if v_rev is null then
    return (select json_build_object('ok', false, 'conflict', true, 'data', data, 'rev', rev)
              from public.bio_progress where user_id = u.id);
  end if;
  return json_build_object('ok', true, 'rev', v_rev);
end $$;


-- ── nalozi (samo administrator) ─────────────────────────────────────

create or replace function public.bio_admin_list(p_token text)
returns json
language plpgsql security definer
set search_path = public, extensions, pg_temp
as $$
begin
  perform public.bio_auth(p_token, true);
  return coalesce(
    (select json_agg(json_build_object('username', username, 'full_name', full_name, 'role', role, 'created_at', created_at)
                     order by role, full_name, username)
       from public.bio_users),
    '[]'::json);
end $$;

create or replace function public.bio_admin_create(p_token text, p_full_name text, p_username text, p_password text)
returns json
language plpgsql security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_user text := lower(btrim(coalesce(p_username, '')));
begin
  perform public.bio_auth(p_token, true);
  if btrim(coalesce(p_full_name, '')) = '' then
    raise exception 'Упиши име и презиме.';
  end if;
  if v_user !~ '^[a-z0-9._-]{3,40}$' then
    raise exception 'Корисничко име: 3–40 знакова, само мала латинична слова без квачица, бројеви, тачка и цртица.';
  end if;
  if length(coalesce(p_password, '')) < 6 then
    raise exception 'Лозинка мора имати бар 6 знакова.';
  end if;
  if exists (select 1 from public.bio_users where username = v_user) then
    raise exception 'Корисничко име „%“ је заузето.', v_user;
  end if;
  insert into public.bio_users (username, full_name, pass_hash)
  values (v_user, btrim(p_full_name), crypt(p_password, gen_salt('bf', 8)));
  return json_build_object('ok', true, 'username', v_user);
end $$;

create or replace function public.bio_admin_password(p_token text, p_username text, p_password text)
returns json
language plpgsql security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_id bigint;
begin
  perform public.bio_auth(p_token, true);
  if length(coalesce(p_password, '')) < 6 then
    raise exception 'Лозинка мора имати бар 6 знакова.';
  end if;
  update public.bio_users
     set pass_hash = crypt(p_password, gen_salt('bf', 8)), failed_logins = 0, locked_until = null
   where username = lower(btrim(coalesce(p_username, '')))
  returning id into v_id;
  if v_id is null then
    raise exception 'Тај налог не постоји.';
  end if;
  -- stara lozinka više ne važi nigde; administrator koji menja svoju ostaje prijavljen
  delete from public.bio_sessions where user_id = v_id and token_hash <> public.bio_hash(p_token);
  return json_build_object('ok', true);
end $$;

create or replace function public.bio_admin_delete(p_token text, p_username text)
returns json
language plpgsql security definer
set search_path = public, extensions, pg_temp
as $$
declare
  a public.bio_users;
begin
  a := public.bio_auth(p_token, true);
  if lower(btrim(coalesce(p_username, ''))) = a.username then
    raise exception 'Не можеш обрисати сопствени налог.';
  end if;
  delete from public.bio_users where username = lower(btrim(coalesce(p_username, '')));
  if not found then
    raise exception 'Тај налог не постоји.';
  end if;
  return json_build_object('ok', true);
end $$;


-- ── prava ───────────────────────────────────────────────────────────
-- Supabase novim funkcijama sam daje pravo izvršavanja svima; pomoćne zato
-- izričito zatvaramo, a javne izričito otvaramo.

revoke all on function public.bio_hash(text)          from public, anon, authenticated;
revoke all on function public.bio_auth(text, boolean) from public, anon, authenticated;

revoke all on function public.bio_login(text, text)                         from public;
revoke all on function public.bio_logout(text)                              from public;
revoke all on function public.bio_load(text)                                from public;
revoke all on function public.bio_save(text, jsonb, bigint)                 from public;
revoke all on function public.bio_admin_list(text)                          from public;
revoke all on function public.bio_admin_create(text, text, text, text)      from public;
revoke all on function public.bio_admin_password(text, text, text)          from public;
revoke all on function public.bio_admin_delete(text, text)                  from public;

grant execute on function public.bio_login(text, text)                      to anon, authenticated;
grant execute on function public.bio_logout(text)                           to anon, authenticated;
grant execute on function public.bio_load(text)                             to anon, authenticated;
grant execute on function public.bio_save(text, jsonb, bigint)              to anon, authenticated;
grant execute on function public.bio_admin_list(text)                       to anon, authenticated;
grant execute on function public.bio_admin_create(text, text, text, text)   to anon, authenticated;
grant execute on function public.bio_admin_password(text, text, text)       to anon, authenticated;
grant execute on function public.bio_admin_delete(text, text)               to anon, authenticated;

notify pgrst, 'reload schema';
