import { MAX_SPLIT_FRIENDS } from './splits';

// Rules for named friend groups. A group is a saved set of friends that can be picked as the split set of an expense,
// so it can hold no more friends than one split can.

export const MAX_GROUP_NAME = 40;

export class GroupError extends Error {}

// Returns the trimmed name and the friend ids without repeats, or throws a message the screen can show.
export function cleanGroup(name: string, friendIds: string[]): { name: string; friendIds: string[] } {
  const clean = name.trim();
  if (!clean) throw new GroupError('Enter a group name.');
  if (clean.length > MAX_GROUP_NAME) throw new GroupError(`Keep the name under ${MAX_GROUP_NAME} characters.`);
  const ids = [...new Set(friendIds)];
  if (ids.length === 0) throw new GroupError('Pick at least one friend.');
  if (ids.length > MAX_SPLIT_FRIENDS) throw new GroupError(`A group can hold up to ${MAX_SPLIT_FRIENDS} friends.`);
  return { name: clean, friendIds: ids };
}
