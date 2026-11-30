import type { Plan } from "@safemonth/core";
import type { PlanDraft, ReaderFieldKey } from "@safemonth/ai";
import { formatSenInput } from "./format";
import { parsePlanForm, type PlanFormFields } from "./manualForm";

export type EditablePlanField = keyof PlanFormFields;

export interface ConfirmState {
  draft: PlanDraft;
  fields: PlanFormFields;
  flaggedFields: Set<ReaderFieldKey>;
  editedFields: Set<ReaderFieldKey>;
  acceptedFields: Set<ReaderFieldKey>;
}

export type ConfirmPlanResult =
  | { ok: true; plan: Plan }
  | {
      ok: false;
      reason: string;
      fieldErrors?: Partial<Record<EditablePlanField, string>>;
    };

export function createConfirmState(draft: PlanDraft): ConfirmState {
  const flaggedFields = new Set<ReaderFieldKey>(draft.flaggedFields);
  if (draft.values.name === null) flaggedFields.add("name");
  if (draft.values.monthlyAmountSen === null) flaggedFields.add("monthlyAmount");
  if (draft.values.remainingInstalments === null) {
    flaggedFields.add("remainingInstalments");
  }
  if (draft.values.firstDueMonth === null) flaggedFields.add("firstDueMonth");

  return {
    draft,
    fields: {
      name: draft.values.name ?? "",
      monthlyAmount:
        draft.values.monthlyAmountSen !== null
          ? formatSenInput(draft.values.monthlyAmountSen)
          : "",
      remainingInstalments:
        draft.values.remainingInstalments !== null
          ? String(draft.values.remainingInstalments)
          : "",
      firstDueMonth: draft.values.firstDueMonth ?? "",
    },
    flaggedFields,
    editedFields: new Set(),
    acceptedFields: new Set(),
  };
}

export function updateConfirmField(
  state: ConfirmState,
  field: EditablePlanField,
  value: string,
): ConfirmState {
  const nextEdited = new Set(state.editedFields);
  nextEdited.add(field);
  return {
    ...state,
    fields: { ...state.fields, [field]: value },
    editedFields: nextEdited,
  };
}

export function acceptFlaggedField(
  state: ConfirmState,
  field: ReaderFieldKey,
  accepted: boolean,
): ConfirmState {
  const nextAccepted = new Set(state.acceptedFields);
  if (accepted) {
    nextAccepted.add(field);
  } else {
    nextAccepted.delete(field);
  }
  return {
    ...state,
    acceptedFields: nextAccepted,
  };
}

export function getUnresolvedFlaggedFields(
  state: ConfirmState,
): ReaderFieldKey[] {
  const unresolved: ReaderFieldKey[] = [];
  for (const field of state.flaggedFields) {
    if (!state.editedFields.has(field) && !state.acceptedFields.has(field)) {
      unresolved.push(field);
    }
  }
  return unresolved;
}

export function canConfirmPlan(state: ConfirmState): boolean {
  if (getUnresolvedFlaggedFields(state).length > 0) {
    return false;
  }
  return parsePlanForm(state.fields, "check").ok;
}

export function confirmPlanDraft(
  state: ConfirmState,
  planId: string,
): ConfirmPlanResult {
  const unresolved = getUnresolvedFlaggedFields(state);
  if (unresolved.length > 0) {
    return {
      ok: false,
      reason: `Resolve or accept flagged fields first: ${unresolved.join(", ")}.`,
    };
  }

  const parsed = parsePlanForm(state.fields, planId);
  if (!parsed.ok) {
    return {
      ok: false,
      reason: "Please fix invalid plan fields before confirming.",
      fieldErrors: parsed.errors,
    };
  }

  return { ok: true, plan: parsed.value };
}
