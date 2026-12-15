import { Model, type QuestionMatrixDynamicModel } from "survey-core";
import { isAttendeeField } from "@/schemas/attendees";
import type { SurveyJSON } from "@/schemas/types";
import { sanitizeResponse, type CheckResponseResult, type ResponseFailure } from "./check-response";

/**
 * May this attendee write be stored? The check behind every Event Desk write.
 *
 * The definition that decides is the visitor's own, as for every other write:
 * a value is judged against the matching column of their `attendees` matrix,
 * through the same `sanitizeResponse` walk a record goes through. No second list
 * of choices is kept here, so a diet a visitor added on `/configure` can be
 * stored, and one they removed cannot.
 *
 * `fields` are the fields being written: `changedFields` for an edit, every field
 * of the record for an insert (plus `name`, `ticket` and `rsvp`, which the table
 * cannot store empty, so a record without them is refused). Only they are judged. Each refusal is named at
 * its cell, `attendees[0].<field>`, the way a records page names a matrix cell.
 *
 * survey-core only: no React, no Next.js.
 */

const MATRIX = "attendees";

/** Fields the `attendees` table cannot store empty (`NOT NULL`), whatever the definition says. */
const STORED_REQUIRED = new Set(["name", "ticket", "rsvp"]);

/** Fields the `attendees` table stores as `INTEGER`, whatever the definition says. */
const STORED_INTEGER = new Set(["table"]);

interface Column {
  isRequired: boolean;
  title: string;
  /** A text column with `inputType: "number"`, and its range from the definition. */
  number?: { min?: number; max?: number };
}

export function checkAttendeeWrite(
  definition: SurveyJSON,
  record: Record<string, unknown>,
  fields: readonly string[],
): CheckResponseResult {
  const failures: ResponseFailure[] = [];
  const refuse = (field: string, message: string) =>
    failures.push({ kind: "shape", path: `${MATRIX}[0].${field}`, name: MATRIX, message });

  const columns = matrixColumns(definition);
  const judged: string[] = [];
  for (const field of fields) {
    // 1. Only the table's columns, and never the key: the server assigns it.
    if (field === "id") {
      refuse(field, "the id is assigned by the server and is never written");
    } else if (!isAttendeeField(field)) {
      refuse(field, `"${field}" is not an attendee field`);
    } else if (!columns.has(field)) {
      // 2. A column the visitor renamed or deleted on /configure takes no writes.
      refuse(field, `"${field}" is not a column of this form`);
    } else {
      judged.push(field);
    }
  }

  // 3. Each value against its column: a choice the column offers, a value of the right type.
  if (judged.length > 0) {
    const row = Object.fromEntries(
      judged.filter((field) => !isEmpty(record[field])).map((field) => [field, record[field]]),
    );
    const allowed = new Set(judged.map((field) => `${MATRIX}[0].${field}`));
    const { rejections } = sanitizeResponse(definition, { [MATRIX]: [row] });
    for (const rejection of rejections) {
      if (allowed.has(rejection.path)) {
        failures.push({ kind: "shape", path: rejection.path, name: MATRIX, message: rejection.message });
      }
    }
  }

  // 4. A number column takes a number in its range: sanitizeResponse accepts any
  //    scalar for a text cell, and survey-core checks `min`/`max` only in validate().
  for (const field of judged) {
    const value = record[field];
    const number = columns.get(field)?.number;
    if (!number || isEmpty(value)) continue;
    const problem =
      typeof value !== "number" || !Number.isFinite(value)
        ? "is not a number"
        : STORED_INTEGER.has(field) && !Number.isInteger(value)
          ? "is not a whole number"
          : number.min !== undefined && value < number.min
            ? `is less than ${number.min}`
            : number.max !== undefined && value > number.max
              ? `is greater than ${number.max}`
              : undefined;
    if (problem) refuse(field, `${JSON.stringify(value)} ${problem}`);
  }

  // 5. A required column may not be emptied, and nor may a field the table needs.
  for (const field of judged) {
    if ((columns.get(field)?.isRequired || STORED_REQUIRED.has(field)) && isEmpty(record[field])) {
      failures.push({
        kind: "validation",
        path: `${MATRIX}[0].${field}`,
        name: MATRIX,
        title: columns.get(field)?.title,
        message: "Response required.",
      });
    }
  }

  if (failures.length === 0) return { ok: true, count: 0 };
  return { ok: false, count: failures.length, first: failures[0] };
}

/** The visitor's `attendees` matrix's columns by name; none when the matrix is gone. */
function matrixColumns(definition: SurveyJSON): Map<string, Column> {
  const model = new Model(definition);
  try {
    const matrix = model.getQuestionByName(MATRIX) as QuestionMatrixDynamicModel | null;
    const columns = new Map<string, Column>();
    if (matrix?.getType() === "matrixdynamic") {
      for (const column of matrix.columns) {
        const json = column.toJSON() as { cellType?: string; inputType?: string; min?: unknown; max?: unknown };
        const cellType = json.cellType ?? matrix.cellType;
        const number =
          cellType === "text" && json.inputType === "number"
            ? { min: numberOrUndefined(json.min), max: numberOrUndefined(json.max) }
            : undefined;
        columns.set(column.name, { isRequired: column.isRequired, title: column.title, number });
      }
    }
    return columns;
  } finally {
    model.dispose();
  }
}

function numberOrUndefined(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function isEmpty(value: unknown): boolean {
  return value === undefined || value === null || (typeof value === "string" && value.trim() === "");
}
