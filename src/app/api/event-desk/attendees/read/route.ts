import { NextResponse } from "next/server";
import { readAttendees } from "@/storage/backend/attendees";
import { readAsVisitor, readJsonObject } from "@/storage/backend/visitor";
import { parseReadRequest, queryRefusal } from "../respond";

/**
 * `POST { skip, take, filter, sort }` → `{ records, total, query }`: one page of
 * the visitor's attendees, the number that match, and the SQL `toSqlQuery` built,
 * for the page's "Show the query" strip. POST, because a filter can be longer
 * than a URL. A filter or sort that names an unknown field or does not parse is
 * a 400 with the reason.
 */
export const runtime = "nodejs";

export async function POST(request: Request) {
  const body = parseReadRequest(await readJsonObject(request));
  if (!body) {
    return NextResponse.json(
      { error: "Send { skip, take, filter, sort }: two whole numbers, a string and a list of { field, direction }." },
      { status: 400 },
    );
  }
  try {
    return NextResponse.json(await readAsVisitor((store, uid) => readAttendees(store, uid, body)));
  } catch (failure) {
    return queryRefusal(failure);
  }
}
