// The order names are listed in: by the numbers in them, as a person would count them.
// Sorted as text, "part 10" comes before "part 2", and a series is then made into
// guides out of order.

const compare = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' }).compare;

/** Compares two names so that the numbers in them count: "part 2" before "part 10". */
export function byName(a: string, b: string): number {
  return compare(a, b);
}

/**
 * Compares two paths, folder by folder, each by name as above. What is in a folder
 * comes before what is in the folders inside it, as the text sort had it.
 */
export function byPath(a: Array<string>, b: Array<string>): number {
  for (let at = 0; at < Math.min(a.length, b.length); at += 1) {
    // One ends here and the other goes deeper: the file before the folder beside it.
    const [lastOfA, lastOfB] = [at === a.length - 1, at === b.length - 1];
    if (lastOfA !== lastOfB) {return lastOfA ? -1 : 1;}
    const order = compare(a[at], b[at]);
    if (order !== 0) {return order;}
  }
  return a.length - b.length;
}
