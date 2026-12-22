// Small helpers for lists: put together, count, work out shares.

/** Puts what belongs together into one list, in the order it came, e.g. all entries of a program */
export function groupBy<T>(list: T[], keyOf: (item: T) => string): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const item of list) {
    const group = groups.get(keyOf(item));
    if (group) group.push(item);
    else groups.set(keyOf(item), [item]);
  }
  return groups;
}

/** How often each value comes up */
export function countValues(values: Iterable<string>): Map<string, number> {
  const counts = new Map<string, number>();
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
  return counts;
}

export const percent = (part: number, whole: number) => (whole ? Math.round((part / whole) * 100) : 0);

export const sortedUnique = (values: string[]) => [...new Set(values)].sort();
