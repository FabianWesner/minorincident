/** Wait at most the allotted loading time for a shipped crowd bake. */
export async function awaitBakeDelivery<T>(delivery: Promise<T> | undefined, budgetMs: number): Promise<T | undefined> {
  if (!delivery) return undefined;
  let timer: number | undefined;
  try {
    return await Promise.race([
      delivery,
      new Promise<undefined>(resolve => { timer = setTimeout(resolve, Math.min(budgetMs, 2_147_483_647)); }),
    ]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}
