import { useMemo, useState } from 'react';

/** Client-side paging for lists that are already fully loaded. */
export function usePaged<T>(items: T[], initialSize = 10) {
  const [page, setPage] = useState(1);
  const [pageSize, setSize] = useState(initialSize);
  const pages = Math.max(1, Math.ceil(items.length / pageSize));
  const cur = Math.min(page, pages);
  const slice = useMemo(() => items.slice((cur - 1) * pageSize, cur * pageSize), [items, cur, pageSize]);
  return { slice, page: cur, pageSize, total: items.length, setPage, resetPage: () => setPage(1), setPageSize: (n: number) => { setSize(n); setPage(1); } };
}

export const includesText = (parts: (string | undefined | null)[], term: string) => {
  const t = term.trim().toLowerCase();
  return !t || parts.some((p) => (p ?? '').toLowerCase().includes(t));
};
