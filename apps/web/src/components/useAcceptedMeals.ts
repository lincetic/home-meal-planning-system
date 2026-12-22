import { useCallback, useEffect, useRef, useState } from "react";
import { getAcceptedMeals } from "../api/endpoints";
import { toCalendarDate } from "./calendarDate";

type Result = Awaited<ReturnType<typeof getAcceptedMeals>>;
type MonthResult = { key: string; items: Result["items"]; error?: string };

export function useAcceptedMeals(householdId: string | null, month: Date) {
  const year = month.getFullYear();
  const monthIndex = month.getMonth();
  const from = toCalendarDate(new Date(year, monthIndex, 1));
  const to = toCalendarDate(new Date(year, monthIndex + 1, 0));
  const key = `${householdId}/${from}`;
  const [result, setResult] = useState<MonthResult>();
  const [revision, setRevision] = useState(0);
  const pending = useRef<AbortController | null>(null);
  const clear = useCallback(() => {
    pending.current?.abort();
    setResult(undefined);
  }, []);
  function refresh() {
    pending.current?.abort();
    setRevision((value) => value + 1);
  }

  useEffect(() => {
    if (!householdId) return;
    const request = new AbortController();
    pending.current = request;
    void getAcceptedMeals({ householdId, from, to }, request.signal).then(
      ({ items }) => { if (!request.signal.aborted) setResult({ key, items }); },
      (error: unknown) => {
        if (!request.signal.aborted) {
          setResult({ key, items: [], error: error instanceof Error ? error.message : "Request failed" });
        }
      },
    );
    return () => request.abort();
  }, [householdId, from, to, key, revision]);

  const current = result?.key === key ? result : undefined;
  return { items: current?.items ?? [], error: current?.error, loading: !current, clear, refresh };
}
