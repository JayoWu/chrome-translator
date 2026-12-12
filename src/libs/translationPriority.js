// Interactive translations go first. Preserve FIFO order within each group.
const rank = { selection: 3, article: 2, viewport: 1 };
export const priorityRank = (priority) => rank[priority] || 0;

export function insertByPriority(
  queue,
  item,
  priorityOf = (item) => item.priority
) {
  const priority = priorityRank(priorityOf(item));
  const index = priority
    ? queue.findIndex((other) => priorityRank(priorityOf(other)) < priority)
    : -1;
  if (index < 0) queue.push(item);
  else queue.splice(index, 0, item);
}
