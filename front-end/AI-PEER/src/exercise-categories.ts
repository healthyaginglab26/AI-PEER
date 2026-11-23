import type { ExerciseRule } from "./vision/exercises";

export type ExerciseCategory = ExerciseRule["category"];

export const OTAGO_CATEGORIES = ["warmup", "strength", "balance"] as const;

const TITLE_KEYS: Record<ExerciseCategory, string> = {
  assessment: "exercise.assessmentTitle",
  warmup: "exercise.otagoTitle",
  strength: "exercise.otagoTitle",
  balance: "exercise.otagoTitle",
  upperBody: "exercise.upperBodyTitle",
  lowerBody: "exercise.lowerBodyTitle",
  core: "exercise.coreTitle",
  dynamicBalance: "exercise.dynamicBalanceTitle",
};

export function getExerciseCategoryTitleKey(category?: ExerciseCategory): string {
  const titleKey = category && TITLE_KEYS[category];
  return typeof titleKey === "string" ? titleKey : "exercise.exercise";
}
