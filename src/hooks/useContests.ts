"use client";

import { useCallback, useEffect, useState } from "react";
import type { Contest } from "@/types/revision";

export type ContestPayload = {
  title: string;
  platform?: string;
  url?: string;
  startsAt: string;
  notes?: string;
};

export function useContests() {
  const [contests, setContests] = useState<Contest[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const controller = new AbortController();

    async function load() {
      try {
        const response = await fetch("/api/contests", {
          signal: controller.signal,
        });
        if (response.ok) {
          setContests((await response.json()) as Contest[]);
        }
      } catch (error) {
        if ((error as { name?: string }).name !== "AbortError") {
          console.error("Failed to load contests.");
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }

    void load();
    return () => controller.abort();
  }, []);

  const addContest = useCallback(async (payload: ContestPayload) => {
    const response = await fetch("/api/contests", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

    if (!response.ok) {
      const data = await response.json();
      throw new Error(data.error ?? "Failed to add contest.");
    }

    const contest = (await response.json()) as Contest;
    setContests((current) =>
      [...current, contest].sort((a, b) => a.startsAt.localeCompare(b.startsAt)),
    );
  }, []);

  const updateContest = useCallback(
    async (id: string, payload: ContestPayload) => {
      const response = await fetch(`/api/contests/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      if (!response.ok) {
        const data = await response.json();
        throw new Error(data.error ?? "Failed to update contest.");
      }

      const updated = (await response.json()) as Contest;
      setContests((current) =>
        current
          .map((item) => (item.id === id ? updated : item))
          .sort((a, b) => a.startsAt.localeCompare(b.startsAt)),
      );
    },
    [],
  );

  const deleteContest = useCallback(async (id: string) => {
    const response = await fetch(`/api/contests/${id}`, { method: "DELETE" });
    if (response.ok) {
      setContests((current) => current.filter((item) => item.id !== id));
    }
  }, []);

  return {
    contests,
    loading,
    addContest,
    updateContest,
    deleteContest,
  };
}
