/**
 * Safety compatibility boundary for Phase 5.
 *
 * Phase 6 owns the blocks table. Until then, no pair is hidden and no request
 * is blocked. Every Phase 5 path that must respect blocking calls this single
 * function, so Phase 6 only has to change its body.
 *
 * The matching SQL function is public.hidden_pair(uuid, uuid), which returns
 * false. Phase 6 replaces its body too.
 */
export function isBlockedPair(_userA: string, _userB: string): boolean {
  return false;
}
