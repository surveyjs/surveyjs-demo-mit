import type { SchemaDefinition, SurveyJSON } from "./types";

/**
 * Event Desk: an organizer's form a few days before Northfield Summit 2027
 * (14–16 January 2027), with 2,000 attendees in the event database and 30
 * sessions in the programme.
 *
 * Demonstrates: a Dynamic Matrix whose rows live in a database and are read page
 * by page through a `dataSource` (assigned in code by `/event-desk`, never in
 * this JSON), the Filter control over it — search, quick filters, presets, All
 * Filters — and server-side sorting; the same Filter control over a Dynamic
 * Panel whose items are the form's own data; and a Review page whose numbers
 * come from the database and from the form.
 *
 * The attendee rows never enter `survey.data`: a data-source matrix keeps its
 * records in the source. Each column's `defaultValue` exists because survey-core
 * inserts a new row into the source as soon as it is added, before anything is
 * typed, so the defaults alone have to make a record the server will store.
 *
 * Choice values are the strings stored in the `attendees` table and the ones the
 * presets compare against. The write check reads them from the visitor's own copy
 * of this definition, so a diet added on `/configure` can be stored.
 */

const TICKETS = [
  { value: "general", text: "General" },
  { value: "vip", text: "VIP" },
  { value: "speaker", text: "Speaker" },
  { value: "sponsor", text: "Sponsor" },
  { value: "student", text: "Student" },
];

const RSVPS = [
  { value: "invited", text: "Invited" },
  { value: "confirmed", text: "Confirmed" },
  { value: "declined", text: "Declined" },
  { value: "waitlist", text: "Waitlist" },
];

const DIETS = [
  { value: "none", text: "None" },
  { value: "vegetarian", text: "Vegetarian" },
  { value: "vegan", text: "Vegan" },
  { value: "gluten-free", text: "Gluten-free" },
  { value: "halal", text: "Halal" },
  { value: "kosher", text: "Kosher" },
];

const TRACKS = [
  { value: "product", text: "Product" },
  { value: "engineering", text: "Engineering" },
  { value: "design", text: "Design" },
  { value: "business", text: "Business" },
];

const DAYS = [
  { value: "day1", text: "Day 1 · Thu 14 Jan" },
  { value: "day2", text: "Day 2 · Fri 15 Jan" },
  { value: "day3", text: "Day 3 · Sat 16 Jan" },
];

const ROOMS = [
  { value: "hall-a", text: "Hall A" },
  { value: "hall-b", text: "Hall B" },
  { value: "room-1", text: "Room 1" },
  { value: "room-2", text: "Room 2" },
  { value: "room-3", text: "Room 3" },
  { value: "studio", text: "Studio" },
];

const count = (name: string, title: string) => ({
  type: "text",
  name,
  title,
  inputType: "number",
  readOnly: true,
  startWithNewLine: false,
});

export const eventDeskJson: SurveyJSON = {
  showQuestionNumbers: "off",
  widthMode: "responsive",
  questionErrorLocation: "bottom",
  showProgressBar: true,
  progressBarLocation: "belowheader",
  progressBarType: "pages",
  progressBarShowPageTitles: true,
  pages: [
    {
      name: "attendeesPage",
      title: "Attendees",
      description: "Chase unconfirmed guests and seat the confirmed ones.",
      elements: [
        {
          type: "filter",
          name: "attendeeFilter",
          titleLocation: "hidden",
          targetQuestion: "attendees",
          searchFields: ["name", "company"],
          searchPlaceholder: "Search by name or company…",
          presets: [
            { name: "notConfirmed", title: "Not confirmed", expression: "{rsvp} anyof ['invited', 'waitlist']" },
            { name: "needsTable", title: "Needs a table", expression: "{rsvp} = 'confirmed' and {table} empty" },
            { name: "speakers", title: "Speakers", expression: "{ticket} = 'speaker'" },
          ],
          allowAddPresets: true,
          // The list is the whole set of fields the control offers, in this order.
          fields: [
            { name: "ticket" },
            { name: "rsvp" },
            { name: "diet" },
            { name: "table", operators: ["equal"] },
            { name: "checkedIn" },
            { name: "name", showInQuickFilters: false },
            { name: "company", showInQuickFilters: false },
            { name: "email", showInQuickFilters: false },
            { name: "registeredOn", showInQuickFilters: false, operators: ["greater", "less"] },
          ],
        },
        {
          type: "matrixdynamic",
          name: "attendees",
          title: "Attendees",
          titleLocation: "hidden",
          rowCount: 0,
          pageSize: 10,
          allowSort: true,
          maxSortLevel: 2,
          addRowText: "Add attendee",
          removeRowText: "Remove",
          confirmDelete: true,
          columns: [
            { name: "id", title: "Id", cellType: "text", visible: false },
            { name: "name", title: "Name", cellType: "text", isRequired: true, defaultValue: "New attendee", minWidth: "150px" },
            { name: "company", title: "Company", cellType: "text", minWidth: "140px" },
            { name: "email", title: "Email", cellType: "text", inputType: "email", minWidth: "190px" },
            { name: "ticket", title: "Ticket", cellType: "dropdown", choices: TICKETS, defaultValue: "general", allowClear: false, minWidth: "110px" },
            { name: "rsvp", title: "RSVP", cellType: "dropdown", choices: RSVPS, defaultValue: "invited", allowClear: false, minWidth: "120px" },
            { name: "diet", title: "Diet", cellType: "dropdown", choices: DIETS, defaultValue: "none", allowClear: false, minWidth: "120px" },
            { name: "table", title: "Table", cellType: "text", inputType: "number", min: 1, max: 40, minWidth: "80px" },
            { name: "checkedIn", title: "Checked in", cellType: "boolean", renderAs: "checkbox", defaultValue: false },
            {
              name: "registeredOn",
              title: "Registered",
              cellType: "text",
              inputType: "date",
              defaultValueExpression: "today()",
              minWidth: "140px",
            },
          ],
        },
      ],
    },
    {
      name: "sessionsPage",
      title: "Sessions",
      description: "Check that every session has a room.",
      elements: [
        {
          type: "filter",
          name: "sessionFilter",
          titleLocation: "hidden",
          targetQuestion: "sessions",
          searchFields: ["title", "speaker"],
          searchPlaceholder: "Search by title or speaker…",
          presets: [
            { name: "noRoom", title: "No room yet", expression: "{room} empty" },
            { name: "dayTwo", title: "Day 2", expression: "{day} = 'day2'" },
          ],
          fields: [
            { name: "day" },
            { name: "track" },
            { name: "room" },
            { name: "title", showInQuickFilters: false },
            { name: "speaker", showInQuickFilters: false },
            { name: "capacity", showInQuickFilters: false },
            { name: "abstract", showInQuickFilters: false },
          ],
        },
        {
          type: "paneldynamic",
          name: "sessions",
          title: "Sessions",
          titleLocation: "hidden",
          displayMode: "list",
          panelsState: "collapsed",
          pageSize: 6,
          allowSort: true,
          allowAddPanel: false,
          allowRemovePanel: false,
          templateTitle: "{panel.title}",
          templateElements: [
            { type: "text", name: "title", title: "Title", isRequired: true },
            { type: "text", name: "speaker", title: "Speaker", startWithNewLine: false },
            { type: "dropdown", name: "track", title: "Track", choices: TRACKS },
            { type: "dropdown", name: "day", title: "Day", choices: DAYS, startWithNewLine: false },
            { type: "dropdown", name: "room", title: "Room", choices: ROOMS, startWithNewLine: false },
            { type: "text", name: "capacity", title: "Capacity", inputType: "number", min: 0, startWithNewLine: false },
            { type: "comment", name: "abstract", title: "Abstract", rows: 2 },
          ],
        },
      ],
    },
    {
      name: "reviewPage",
      title: "Review",
      description: "The numbers the venue needs. Attendee totals come from the database as you open this page.",
      elements: [
        {
          type: "panel",
          name: "headcount",
          title: "Headcount",
          elements: [
            { ...count("confirmedCount", "Confirmed"), startWithNewLine: true },
            count("invitedCount", "Invited, no answer yet"),
            count("waitlistCount", "Waitlist"),
            count("declinedCount", "Declined"),
            count("unseatedCount", "Confirmed without a table"),
          ],
        },
        {
          type: "panel",
          name: "cateringPanel",
          title: "Catering",
          elements: [
            {
              type: "matrixdynamic",
              name: "catering",
              title: "Confirmed guests per diet",
              readOnly: true,
              rowCount: 0,
              allowAddRows: false,
              allowRemoveRows: false,
              columns: [
                { name: "diet", title: "Diet", cellType: "text" },
                { name: "count", title: "Guests", cellType: "text", inputType: "number" },
              ],
            },
            {
              type: "text",
              name: "cateringLine",
              title: "Catering line for the venue",
              readOnly: true,
            },
          ],
        },
        {
          type: "panel",
          name: "programme",
          title: "Programme",
          elements: [
            {
              type: "expression",
              name: "sessionsWithoutRoom",
              title: "Sessions without a room",
              expression: "countInArray({sessions}, 'title', {room} empty)",
            },
            {
              type: "expression",
              name: "sessionsDay1",
              title: "Day 1",
              expression: "countInArray({sessions}, 'title', {day} = 'day1')",
              startWithNewLine: false,
            },
            {
              type: "expression",
              name: "sessionsDay2",
              title: "Day 2",
              expression: "countInArray({sessions}, 'title', {day} = 'day2')",
              startWithNewLine: false,
            },
            {
              type: "expression",
              name: "sessionsDay3",
              title: "Day 3",
              expression: "countInArray({sessions}, 'title', {day} = 'day3')",
              startWithNewLine: false,
            },
          ],
        },
      ],
    },
  ],
  completedHtml:
    "<h4>Thank you — the final numbers are on their way to the venue.</h4>" +
    "<p>{confirmedCount} confirmed guests. Catering: {cateringLine}.</p>",
};

export const eventDeskSchema: SchemaDefinition = {
  id: "event-desk",
  title: "Event Desk",
  description:
    "Northfield Summit 2027: 2,000 attendees from the event database and 30 sessions, filtered, sorted and sent to the venue.",
  json: eventDeskJson,
};
