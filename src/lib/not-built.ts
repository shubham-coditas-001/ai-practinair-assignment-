/** Placeholder body for contracts whose module is not built yet. */
export function notBuilt(name: string): never {
  throw new Error(`${name} is not built yet`);
}
