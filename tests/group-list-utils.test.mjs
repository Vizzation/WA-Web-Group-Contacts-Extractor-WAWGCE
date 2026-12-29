import assert from 'node:assert/strict';
import test from 'node:test';
import { filterAndSortGroups } from '../group-list-utils.mjs';

const groups = [
  { id: 'g10', name: 'Group 10', count: 10 },
  { id: 'b', name: 'Beta', count: 3 },
  { id: 'unknown', name: 'No count', count: null },
  { id: 'g2', name: 'Group 2', count: 10 },
  { id: 'a', name: 'Alpha', count: 7 }
];

test('sorts group names alphabetically with natural number ordering', () => {
  assert.deepEqual(
    filterAndSortGroups(groups).map(({ id }) => id),
    ['a', 'b', 'g2', 'g10', 'unknown']
  );
  assert.deepEqual(
    filterAndSortGroups(groups, '', 'name-desc').map(({ id }) => id),
    ['unknown', 'g10', 'g2', 'b', 'a']
  );
});

test('search is case-insensitive and returns groups in the chosen order', () => {
  assert.deepEqual(
    filterAndSortGroups(groups, 'gRoUp', 'members-desc').map(({ id }) => id),
    ['g2', 'g10']
  );
});

test('member-count sorting keeps unavailable counts last in both directions', () => {
  assert.deepEqual(
    filterAndSortGroups(groups, '', 'members-desc').map(({ id }) => id),
    ['g2', 'g10', 'a', 'b', 'unknown']
  );
  assert.deepEqual(
    filterAndSortGroups(groups, '', 'members-asc').map(({ id }) => id),
    ['b', 'a', 'g2', 'g10', 'unknown']
  );
});
