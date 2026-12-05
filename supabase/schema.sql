create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  username text not null unique
    check (username ~ '^[a-z0-9_]{3,24}$'),
  display_name text not null
    check (char_length(display_name) between 1 and 60),
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;
grant select, update on public.profiles to authenticated;

drop policy if exists "Authenticated users can view profiles" on public.profiles;
create policy "Authenticated users can view profiles"
  on public.profiles for select
  to authenticated
  using (true);

drop policy if exists "Users can update their own profile" on public.profiles;
create policy "Users can update their own profile"
  on public.profiles for update
  to authenticated
  using (auth.uid() = id)
  with check (auth.uid() = id);

create or replace function public.create_profile_for_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, username, display_name)
  values (
    new.id,
    lower(new.raw_user_meta_data ->> 'username'),
    coalesce(new.raw_user_meta_data ->> 'display_name', '')
  );
  return new;
end;
$$;

drop trigger if exists create_profile_after_signup on auth.users;
create trigger create_profile_after_signup
  after insert on auth.users
  for each row execute function public.create_profile_for_new_user();

create table if not exists public.friend_requests (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references public.profiles (id) on delete cascade,
  receiver_id uuid not null references public.profiles (id) on delete cascade,
  status text not null default 'pending'
    check (status in ('pending', 'accepted', 'declined')),
  created_at timestamptz not null default now(),
  check (sender_id <> receiver_id)
);

create unique index if not exists friend_requests_one_active_pair
  on public.friend_requests (least(sender_id, receiver_id), greatest(sender_id, receiver_id))
  where status in ('pending', 'accepted');

alter table public.friend_requests enable row level security;
revoke all on public.friend_requests from public, anon, authenticated;
grant select, insert on public.friend_requests to authenticated;
grant update (status) on public.friend_requests to authenticated;

drop policy if exists "Participants can view friend requests" on public.friend_requests;
create policy "Participants can view friend requests"
  on public.friend_requests for select
  to authenticated
  using (auth.uid() = sender_id or auth.uid() = receiver_id);

drop policy if exists "Users can send friend requests" on public.friend_requests;
create policy "Users can send friend requests"
  on public.friend_requests for insert
  to authenticated
  with check (
    auth.uid() = sender_id
    and sender_id <> receiver_id
    and status = 'pending'
  );

drop policy if exists "Recipients can respond to friend requests" on public.friend_requests;
create policy "Recipients can respond to friend requests"
  on public.friend_requests for update
  to authenticated
  using (auth.uid() = receiver_id and status = 'pending')
  with check (auth.uid() = receiver_id and status in ('accepted', 'declined'));

create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references public.profiles (id) on delete cascade,
  recipient_id uuid not null references public.profiles (id) on delete cascade,
  body text not null default '' check (char_length(body) <= 2000),
  attachment_path text,
  attachment_name text check (attachment_name is null or char_length(attachment_name) <= 255),
  attachment_size bigint,
  attachment_type text,
  created_at timestamptz not null default now(),
  check (sender_id <> recipient_id),
  check (body <> '' or attachment_path is not null),
  check (
    (attachment_path is null and attachment_name is null and attachment_size is null)
    or (
      attachment_path is not null
      and attachment_name is not null
      and attachment_size between 0 and 20971520
      and attachment_path like sender_id::text || '/' || recipient_id::text || '/%'
    )
  )
);

create index if not exists messages_conversation_created_at
  on public.messages (sender_id, recipient_id, created_at);
create index if not exists messages_recipient_created_at
  on public.messages (recipient_id, created_at);

alter table public.messages enable row level security;
revoke all on public.messages from public, anon, authenticated;
grant select, insert on public.messages to authenticated;

drop policy if exists "Friends can read their messages" on public.messages;
create policy "Friends can read their messages"
  on public.messages for select
  to authenticated
  using (
    (auth.uid() = sender_id or auth.uid() = recipient_id)
    and exists (
      select 1
      from public.friend_requests as request
      where request.status = 'accepted'
        and (
          (request.sender_id = messages.sender_id and request.receiver_id = messages.recipient_id)
          or (request.sender_id = messages.recipient_id and request.receiver_id = messages.sender_id)
        )
    )
  );

drop policy if exists "Friends can send each other messages" on public.messages;
create policy "Friends can send each other messages"
  on public.messages for insert
  to authenticated
  with check (
    auth.uid() = sender_id
    and sender_id <> recipient_id
    and exists (
      select 1
      from public.friend_requests as request
      where request.status = 'accepted'
        and (
          (request.sender_id = messages.sender_id and request.receiver_id = messages.recipient_id)
          or (request.sender_id = messages.recipient_id and request.receiver_id = messages.sender_id)
        )
    )
  );

insert into storage.buckets (id, name, public, file_size_limit)
values ('friend-circle-files', 'friend-circle-files', false, 20971520)
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit;

drop policy if exists "Friends can read shared files" on storage.objects;
create policy "Friends can read shared files"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'friend-circle-files'
    and (
      (
        auth.uid()::text = split_part(name, '/', 1)
        and exists (
          select 1
          from public.friend_requests as request
          where request.status = 'accepted'
            and (
              (request.sender_id = auth.uid() and request.receiver_id::text = split_part(name, '/', 2))
              or (request.receiver_id = auth.uid() and request.sender_id::text = split_part(name, '/', 2))
            )
        )
      )
      or (
        auth.uid()::text = split_part(name, '/', 2)
        and exists (
          select 1
          from public.friend_requests as request
          where request.status = 'accepted'
            and (
              (request.sender_id = auth.uid() and request.receiver_id::text = split_part(name, '/', 1))
              or (request.receiver_id = auth.uid() and request.sender_id::text = split_part(name, '/', 1))
            )
        )
      )
    )
  );

drop policy if exists "Friends can upload shared files" on storage.objects;
create policy "Friends can upload shared files"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'friend-circle-files'
    and auth.uid()::text = split_part(name, '/', 1)
    and exists (
      select 1
      from public.friend_requests as request
      where request.status = 'accepted'
        and (
          (request.sender_id = auth.uid() and request.receiver_id::text = split_part(name, '/', 2))
          or (request.receiver_id = auth.uid() and request.sender_id::text = split_part(name, '/', 2))
        )
    )
  );

drop policy if exists "Users can remove unlinked file uploads" on storage.objects;
create policy "Users can remove unlinked file uploads"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'friend-circle-files'
    and auth.uid()::text = split_part(name, '/', 1)
    and not exists (
      select 1
      from public.messages as message
      where message.attachment_path = storage.objects.name
        and message.sender_id = auth.uid()
    )
  );

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'friend_requests'
    ) then
      alter publication supabase_realtime add table public.friend_requests;
    end if;
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'messages'
    ) then
      alter publication supabase_realtime add table public.messages;
    end if;
  end if;
end;
$$;
