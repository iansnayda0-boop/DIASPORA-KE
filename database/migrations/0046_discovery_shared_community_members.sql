-- Discovery sections need this RPC to recommend members with shared communities.
create or replace function public.discovery_shared_community_members()
returns table (
  user_id uuid,
  shared_communities bigint,
  shared_interests bigint
)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception using errcode = '42501', message = 'AUTH_REQUIRED';
  end if;

  return query
    select
      p.user_id,
      count(distinct cm.community_id) as shared_communities,
      (
        select count(*)
        from public.user_interests ui
        join public.user_interests mi on mi.interest_id = ui.interest_id
        where ui.user_id = p.user_id and mi.user_id = v_uid
      ) as shared_interests
    from public.profiles p
    join public.community_memberships cm
      on cm.user_id = p.user_id and cm.status = 'APPROVED'
    join public.community_memberships mine
      on mine.community_id = cm.community_id
     and mine.user_id = v_uid
     and mine.status = 'APPROVED'
    where p.user_id <> v_uid
      and p.discoverable
      and p.profile_visibility <> 'PRIVATE'
      and not public.hidden_pair(v_uid, p.user_id)
      and not exists (
        select 1 from public.connection_requests r
        where r.status in ('PENDING', 'ACCEPTED')
          and ((r.sender_id = v_uid and r.recipient_id = p.user_id)
            or (r.sender_id = p.user_id and r.recipient_id = v_uid))
      )
    group by p.user_id
    order by shared_communities desc, shared_interests desc, p.user_id
    limit 100;
end;
$$;

revoke all on function public.discovery_shared_community_members() from public, anon;
grant execute on function public.discovery_shared_community_members() to authenticated;

notify pgrst, 'reload schema';
