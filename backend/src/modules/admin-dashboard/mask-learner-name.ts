/**
 * Q495: "Nguyễn Minh Anh" → "Nguyễn M. A."; one word → its first letter. An
 * email typed as the name, or no name at all, is just "Học viên".
 */
export function maskLearnerName(name: string | null): string {
  const words = name?.trim().split(/\s+/u).filter(Boolean) ?? [];
  if (words.length === 0 || name?.includes('@')) return 'Học viên';
  const initials = words.map((word) => `${Array.from(word)[0].toUpperCase()}.`);
  return words.length === 1
    ? initials[0]
    : [words[0], ...initials.slice(1)].join(' ');
}
