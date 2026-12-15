import { NextResponse } from "next/server";
import { attendeeSummary } from "@/storage/backend/attendees";
import { readAsVisitor } from "@/storage/backend/visitor";

/** `GET` → `{ summary }`: the Review page's numbers, from this visitor's attendees. */
export const runtime = "nodejs";

export async function GET() {
  return NextResponse.json({ summary: await readAsVisitor((store, uid) => attendeeSummary(store, uid)) });
}
