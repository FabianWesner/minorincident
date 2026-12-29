/** Interleaved cell and score heap for budgeted navigation searches; retains tie ordering. */
export function heapPush(heap: number[], cell: number, score: number): void {
  let index = heap.length;
  heap.push(cell, score);
  while (index > 0) {
    const parent = ((index - 2) >> 2) * 2;
    if (heap[parent + 1] <= score) break;
    heap[index] = heap[parent];
    heap[index + 1] = heap[parent + 1];
    index = parent;
  }
  heap[index] = cell;
  heap[index + 1] = score;
}
export function heapPop(heap: number[]): number {
  const cell = heap[0],
    score = heap.pop()!,
    item = heap.pop()!;
  if (heap.length) {
    let index = 0;
    while (index * 2 + 2 < heap.length) {
      let next = index * 2 + 2;
      if (next + 2 < heap.length && heap[next + 3] < heap[next + 1]) next += 2;
      if (heap[next + 1] >= score) break;
      heap[index] = heap[next];
      heap[index + 1] = heap[next + 1];
      index = next;
    }
    heap[index] = item;
    heap[index + 1] = score;
  }
  return cell;
}
