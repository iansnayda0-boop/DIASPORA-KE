-- Qualify the outer id so the membership policy checks the conversation row.
drop policy if exists "conversations: read as member" on public.conversations;
create policy "conversations: read as member"
  on public.conversations for select
  to authenticated
  using (
    exists (
      select 1
      from public.conversation_members cm
      where cm.conversation_id = conversations.id
        and cm.user_id = (select auth.uid())
    )
  );
