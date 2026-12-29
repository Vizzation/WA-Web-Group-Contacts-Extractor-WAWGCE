const nameCollator = new Intl.Collator(undefined, {
  numeric: true,
  sensitivity: 'base'
});

function compareNames(left, right) {
  return nameCollator.compare(left.name, right.name);
}

function compareMemberCounts(left, right, descending) {
  const leftUnknown = !Number.isInteger(left.count);
  const rightUnknown = !Number.isInteger(right.count);
  if (leftUnknown !== rightUnknown) return leftUnknown ? 1 : -1;
  if (leftUnknown) return compareNames(left, right);

  const difference = descending
    ? right.count - left.count
    : left.count - right.count;
  return difference || compareNames(left, right);
}

export function filterAndSortGroups(groups, query = '', sortMode = 'name-asc') {
  const search = String(query).trim().toLocaleLowerCase();
  const matchingGroups = groups.filter((group) =>
    String(group.name).toLocaleLowerCase().includes(search)
  );

  const compare = sortMode === 'name-desc'
    ? (left, right) => compareNames(right, left)
    : sortMode === 'members-desc'
      ? (left, right) => compareMemberCounts(left, right, true)
      : sortMode === 'members-asc'
        ? (left, right) => compareMemberCounts(left, right, false)
        : compareNames;

  return matchingGroups.sort(compare);
}
