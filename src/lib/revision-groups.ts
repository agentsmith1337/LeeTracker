import type { Revision, RevisionCategory } from "@/types/revision";
import { todayString } from "@/lib/dates";

const CATEGORIES: RevisionCategory[] = ["CODING", "RIDDLE", "QUANT"];

export function groupRevisions(revisions: Revision[], today = todayString()) {
  const dueToday: Revision[] = [];
  const upcomingByCategory: Record<RevisionCategory, Revision[]> = {
    CODING: [],
    RIDDLE: [],
    QUANT: [],
  };

  for (const revision of revisions) {
    if (revision.revisionDate <= today) {
      dueToday.push(revision);
    } else {
      upcomingByCategory[revision.category].push(revision);
    }
  }

  return {
    dueToday,
    upcomingByCategory: CATEGORIES.map((category) => ({
      category,
      items: upcomingByCategory[category],
    })),
  };
}
