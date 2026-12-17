import { AsyncLocalStorage } from "node:async_hooks";

// B1 / S8-1: every vault query is scoped to one owner. The owner is set once per request (or per
// organise run) and read by every function in lib/db/. A query with no owner in scope throws instead
// of running unscoped, so forgetting the scope fails closed rather than leaking another user's rows.
const owners = new AsyncLocalStorage<string>();
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function withOwner<T>(id: string, fn: () => Promise<T>): Promise<T> {
  if (!uuid.test(id)) throw new Error("Owner id must be a uuid.");
  const current = owners.getStore();
  if (current && current !== id) throw new Error("Cannot switch owner inside an owner scope.");
  return owners.run(id, fn);
}

export function ownerId(): string {
  const id = owners.getStore();
  if (!id) throw new Error("No owner in scope: refusing an unscoped vault query.");
  return id;
}

export function hasOwner(): boolean {
  return owners.getStore() !== undefined;
}

// Fixed owner for offline checks and fakes. Never a real user's id.
export const CHECK_OWNER = "00000000-0000-4000-8000-0000000000aa";
