let current: (() => Promise<unknown>) | undefined;
export function registerProjectFlush(flush: () => Promise<unknown>) {
  current = flush;
  return () => {
    if (current === flush) current = undefined;
  };
}
export async function flushProject() {
  await current?.();
}
