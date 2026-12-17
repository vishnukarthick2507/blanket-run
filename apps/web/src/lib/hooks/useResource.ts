"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export interface ResourceState<T> {
  data: T | undefined;
  error: unknown;
  loading: boolean;
  reload: () => void;
}

/**
 * Loads async data on the client. Keeps loading, error, and data separate so
 * pages can show a loading state and an error state without mixing them.
 */
export function useResource<T>(
  loader: () => Promise<T>,
  deps: ReadonlyArray<unknown>,
): ResourceState<T> {
  const [data, setData] = useState<T | undefined>(undefined);
  const [error, setError] = useState<unknown>(null);
  const [loading, setLoading] = useState(true);
  const [nonce, setNonce] = useState(0);
  const loaderRef = useRef(loader);
  loaderRef.current = loader;

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    loaderRef
      .current()
      .then((result) => {
        if (!cancelled) {
          setData(result);
          setLoading(false);
        }
      })
      .catch((cause: unknown) => {
        if (!cancelled) {
          setError(cause);
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, nonce]);

  const reload = useCallback(() => setNonce((value) => value + 1), []);

  return { data, error, loading, reload };
}

export interface PaginatedState<T> {
  items: T[];
  error: unknown;
  loading: boolean;
  loadingMore: boolean;
  hasMore: boolean;
  loadMore: () => void;
  reload: () => void;
}

/** Loads the first page, then appends pages with the opaque nextToken. */
export function usePaginatedResource<T>(
  loader: (
    nextToken: string | undefined,
  ) => Promise<{ items: T[]; nextToken: string | null }>,
  deps: ReadonlyArray<unknown>,
): PaginatedState<T> {
  const [items, setItems] = useState<T[]>([]);
  const [nextToken, setNextToken] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [nonce, setNonce] = useState(0);
  const loaderRef = useRef(loader);
  loaderRef.current = loader;

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    loaderRef
      .current(undefined)
      .then((page) => {
        if (cancelled) return;
        setItems(page.items);
        setNextToken(page.nextToken);
        setLoading(false);
      })
      .catch((cause: unknown) => {
        if (cancelled) return;
        setError(cause);
        setItems([]);
        setNextToken(null);
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, nonce]);

  const loadMore = useCallback(() => {
    if (!nextToken || loadingMore) return;
    setLoadingMore(true);
    loaderRef
      .current(nextToken)
      .then((page) => {
        setItems((current) => [...current, ...page.items]);
        setNextToken(page.nextToken);
      })
      .catch((cause: unknown) => {
        setError(cause);
      })
      .finally(() => setLoadingMore(false));
  }, [nextToken, loadingMore]);

  const reload = useCallback(() => setNonce((value) => value + 1), []);

  return {
    items,
    error,
    loading,
    loadingMore,
    hasMore: nextToken !== null,
    loadMore,
    reload,
  };
}

export interface MutationState {
  pending: boolean;
  error: unknown;
  reset: () => void;
  run: <T>(action: () => Promise<T>) => Promise<T | undefined>;
}

/** Handles pending and error state for a single form or action. */
export function useMutation(): MutationState {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const reset = useCallback(() => setError(null), []);

  const run = useCallback(
    async <T>(action: () => Promise<T>): Promise<T | undefined> => {
      setPending(true);
      setError(null);
      try {
        return await action();
      } catch (cause: unknown) {
        setError(cause);
        return undefined;
      } finally {
        setPending(false);
      }
    },
    [],
  );

  return { pending, error, reset, run };
}
