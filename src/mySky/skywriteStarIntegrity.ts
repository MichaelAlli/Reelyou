/** One canonical post id, one data-backed star. Decorative stars are not passed in. */
export function uniqueSkywritesById<T extends { id: string }>(posts: readonly T[]): T[] {
  const seen = new Set<string>();
  const unique: T[] = [];
  for (const post of posts) {
    if (!post.id || seen.has(post.id)) continue;
    seen.add(post.id);
    unique.push(post);
  }
  return unique;
}

export function auditPostStarIds(
  postIds: readonly string[],
  starSourceIds: readonly string[],
): {
  postCount: number;
  starCount: number;
  missing: string[];
  duplicate: string[];
  orphan: string[];
} {
  const posts = uniqueSkywritesById(postIds.map((id) => ({ id }))).map((entry) => entry.id);
  const counts = new Map<string, number>();
  for (const id of starSourceIds) {
    if (!id) continue;
    counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  const postSet = new Set(posts);
  return {
    postCount: posts.length,
    starCount: counts.size,
    missing: posts.filter((id) => !counts.has(id)),
    duplicate: [...counts.entries()].filter(([, count]) => count > 1).map(([id]) => id),
    orphan: [...counts.keys()].filter((id) => !postSet.has(id)),
  };
}
