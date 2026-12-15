import { getFormNavItem, getSchemaDefinition } from "@/schemas";
import { EventDeskDemo } from "@/components/event-desk/EventDeskDemo";
import { NeutralHeader } from "@/components/hosts/NeutralHeader";
import { pageMetadata } from "@/lib/metadata";
import { loadSurveyJson } from "@/storage/survey-json";

const nav = getFormNavItem("eventDesk");

export const metadata = pageMetadata(nav.id);

// The visitor's own definition, read on the server, so the form is in the HTML
// this page sends. The attendee rows are not: a data source is read from the
// browser, page by page.
export default async function EventDeskPage() {
  return (
    <div className="min-h-svh">
      <NeutralHeader
        title="Northfield Summit 2027 · Event desk"
        description="14–16 January 2027 · 2,000 attendees, 30 sessions"
        width="max-w-[96rem]"
      />
      <EventDeskDemo schema={(await loadSurveyJson(nav.schemaId)) ?? getSchemaDefinition(nav.schemaId).json} />
    </div>
  );
}
