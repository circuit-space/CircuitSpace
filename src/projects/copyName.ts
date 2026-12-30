/** "Logger (copy)", then "Logger (copy 2)", so every copy can be told apart. */
export function copyName(original: string, projects: { name: string }[]): string {
  const names = new Set(projects.map(p => p.name.trim().toLowerCase()));
  const base = original.replace(/ \(copy(?: \d+)?\)$/i, '') || original;
  let candidate = base + ' (copy)';
  for (let i = 2; names.has(candidate.toLowerCase()); i++) {
    candidate = base + ' (copy ' + i + ')';
  }
  return candidate;
}
