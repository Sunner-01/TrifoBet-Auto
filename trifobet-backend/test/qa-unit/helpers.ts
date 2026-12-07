export const config: any = { get: jest.fn(() => 'qa-placeholder') };
export function database() {
  const queues: any = {};
  const calls: any[] = [];
  const db: any = {
    calls,
    queue: (table: string, ...items: any[]) => {
      queues[table] = items;
    },
    from: jest.fn((table: string) => {
      const q: any = { table, ops: [] };
      calls.push(q);
      for (const method of [
        'select',
        'insert',
        'update',
        'delete',
        'upsert',
        'eq',
        'neq',
        'or',
        'in',
        'not',
        'order',
        'range',
        'limit',
        'gte',
        'lte',
        'lt',
        'gt',
        'is',
        'match',
      ])
        q[method] = jest.fn((...args: any[]) => {
          q.ops.push([method, ...args]);
          return q;
        });
      const take = () => {
        if (!queues[table]?.length)
          throw new Error('Falta respuesta mock para ' + table);
        return queues[table].shift();
      };
      q.single = jest.fn(async () => take());
      q.maybeSingle = q.single;
      q.then = (yes: any, no: any) =>
        Promise.resolve().then(take).then(yes, no);
      return q;
    }),
  };
  return db;
}
export const ok = (data: any = null) => ({ data, error: null });
export const fail = (message = 'fallo controlado') => ({
  data: null,
  error: { message },
});
export function writes(db: any, table: string, verb = 'update') {
  return db.calls
    .filter((q: any) => q.table === table)
    .flatMap((q: any) =>
      q.ops.filter((o: any) => o[0] === verb).map((o: any) => o[1]),
    );
}
