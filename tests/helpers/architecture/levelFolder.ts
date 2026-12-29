/** Return level folder names using the supplied root, or the level-path syntax accepted by import checks. */
export function levelFoldersInPath(path: string, root?: string): string[] {
  if (root) {
    const escaped = root.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const match = new RegExp(`${escaped}(L(?:[1-9]|10))\\/`).exec(path);
    return match ? [match[1]!] : [];
  }
  return [...path.matchAll(/(?:^|\/)(?:levels\/)?(L(?:[1-9]|10))(?=\/|$)/g)].map(match => match[1]!);
}
