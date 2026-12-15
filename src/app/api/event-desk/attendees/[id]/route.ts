import { NextResponse } from "next/server";
import { type Attendee, type AttendeeField } from "@/schemas";
import { assertWithinValueLimit } from "@/storage/backend/sqlite";
import { removeAttendee, updateAttendee } from "@/storage/backend/attendees";
import { asObject, readJsonObject, refusal, requireVisitor, writeAsVisitor } from "@/storage/backend/visitor";
import { checkWrite } from "../respond";

/**
 * One attendee of the visitor's list.
 *
 * `PATCH { record, changedFields }` → 204 writes only `changedFields`, as
 * survey-core's `update` asks; 404 when the visitor has no attendee with that id
 * (deleted in another tab, say), and then nothing is written at all, not even
 * the visitor's first-write copy. `DELETE` → 204, an unknown id included.
 */
export const runtime = "nodejs";

type Context = { params: Promise<{ id: string }> };

/** Thrown inside the write transaction so a 404 rolls the first-write copy back too. */
class NoSuchAttendee extends Error {}

export async function PATCH(request: Request, context: Context) {
  const { id } = await context.params;
  const body = await readJsonObject(request);
  const record = asObject(body?.record);
  const changedFields = body?.changedFields;
  if (!record || !Array.isArray(changedFields) || !changedFields.every((field) => typeof field === "string")) {
    return NextResponse.json(
      { error: "Send { record, changedFields } with a JSON object and a list of field names." },
      { status: 400 },
    );
  }
  try {
    assertWithinValueLimit(body);
    await requireVisitor();
  } catch (failure) {
    return refusal(failure);
  }

  const refused = await checkWrite(record, changedFields);
  if (refused) return refused;

  try {
    await writeAsVisitor((store, uid) => {
      const fields = changedFields as AttendeeField[];
      if (!updateAttendee(store, uid, id, record as Partial<Attendee>, fields)) throw new NoSuchAttendee();
    });
  } catch (failure) {
    if (failure instanceof NoSuchAttendee) {
      return NextResponse.json({ error: "This attendee is no longer in the list." }, { status: 404 });
    }
    return refusal(failure);
  }
  return new NextResponse(null, { status: 204 });
}

export async function DELETE(_request: Request, context: Context) {
  const { id } = await context.params;
  try {
    await writeAsVisitor((store, uid) => removeAttendee(store, uid, id));
  } catch (failure) {
    return refusal(failure);
  }
  return new NextResponse(null, { status: 204 });
}
