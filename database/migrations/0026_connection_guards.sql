-- 0026: Connection guards for Phase 6.
--
-- Phase 5's send_connection_request() already calls hidden_pair(), so a block
-- stops new requests. Account suspension is new in Phase 6. This trigger
-- covers every insert path, including a direct call to the function, without
-- replacing the Phase 5 function body.

create or replace function public.guard_connection_request()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if public.is_account_suspended(new.sender_id) then
    raise exception using errcode = '42501', message = 'ACCOUNT_SUSPENDED';
  end if;
  if public.is_account_suspended(new.recipient_id) then
    raise exception using errcode = 'P0001', message = 'RECIPIENT_NOT_AVAILABLE';
  end if;
  if public.hidden_pair(new.sender_id, new.recipient_id) then
    raise exception using errcode = '42501', message = 'BLOCKED';
  end if;
  return new;
end;
$$;

drop trigger if exists connection_requests_guard on public.connection_requests;
create trigger connection_requests_guard
  before insert on public.connection_requests
  for each row execute function public.guard_connection_request();

revoke all on function public.guard_connection_request() from public, anon, authenticated;
