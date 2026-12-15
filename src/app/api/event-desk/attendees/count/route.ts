import { NextResponse } from "next/server";
import { countAttendees } from "@/storage/backend/attendees";
import { readAsVisitor, readJsonObject } from "@/storage/backend/visitor";
import { queryRefusal } from "../respond";

/** `POST { filter }` → `{ count }`: the Filter control's result count, the same `WHERE` as a read. */
export const runtime = "nodejs";

export async function POST(request: Request) {
  const filter = (await readJsonObject(request))?.filter ?? "";
  if (typeof filter !== "string") {
    return NextResponse.json({ error: "Send { filter } with a string." }, { status: 400 });
  }
  try {
    return NextResponse.json({ count: await readAsVisitor((store, uid) => countAttendees(store, uid, filter)) });
  } catch (failure) {
    return queryRefusal(failure);
  }
}
