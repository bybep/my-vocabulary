/* Bulk import limits. One import accepts at most LIMIT valid words. */
const BulkImport = (() => {
  const LIMIT = 500;

  function check(count) {
    const n = Math.max(0, Number(count) || 0);
    return { ok: n <= LIMIT, count: n, limit: LIMIT };
  }

  return { LIMIT, check };
})();
