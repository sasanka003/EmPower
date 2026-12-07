/**
 * Cache tags. One scheme for the whole platform so any module can invalidate
 * any cached read precisely:
 *
 *   org:{orgId}:{module}:{entity}         a list or collection
 *   org:{orgId}:{module}:{entity}:{id}    one record
 *
 * Tags are stored in plain text by Next.js: only ids, never emails, names or tokens.
 */
export function orgTag(orgId: string, module: string, entity: string, id?: string): string {
  return id ? `org:${orgId}:${module}:${entity}:${id}` : `org:${orgId}:${module}:${entity}`;
}

/** Everything cached for one user's access (memberships, roles) across orgs. */
export function userTag(userId: string): string {
  return `user:${userId}`;
}
