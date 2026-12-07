import type { RevisionCategory } from "../../shared/types.ts";

export const CATEGORY_META: Record<
  RevisionCategory,
  { label: string; className: string; titlePlaceholder: string }
> = {
  CODING: { label: "Coding", className: "cat-coding", titlePlaceholder: "" },
  RIDDLE: { label: "Riddle", className: "cat-riddle", titlePlaceholder: "e.g. River crossing puzzle" },
  QUANT: { label: "Quant", className: "cat-quant", titlePlaceholder: "e.g. Bayes' theorem drills" },
};
