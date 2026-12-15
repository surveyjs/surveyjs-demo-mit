import type { SurveyData } from "../types";

/**
 * The 30 sessions of Northfield Summit 2027, the Event Desk form's own data:
 * unlike the attendees they live in the form and are sent with it. Ten a day;
 * five still have no room, which is what the "No room yet" preset is for.
 */
export const eventDeskSessions: SurveyData = {
  sessions: [
    { title: "Opening keynote: the year in products", speaker: "Maya Okafor", track: "business", day: "day1", room: "hall-a", capacity: 900, abstract: "What the commercial side of a software company does differently at scale." },
    { title: "Roadmaps that survive contact with customers", speaker: "Liam Brennan", track: "product", day: "day1", room: "hall-b", capacity: 400, abstract: "How product teams decide what to build next, with examples from the last year." },
    { title: "Migrating a monolith one table at a time", speaker: "Chen Nakamura", track: "engineering", day: "day1", room: "room-1", capacity: 120, abstract: "A practical session for engineers, with code, numbers and what went wrong." },
    { title: "Forms people finish", speaker: "Sofia Castillo", track: "design", day: "day1", room: "room-2", capacity: 120, abstract: "Hands-on design practice, with before-and-after examples from real products." },
    { title: "Paging, filtering and sorting at the database", speaker: "Ivan Petrov", track: "engineering", day: "day1", room: "room-3", capacity: 90, abstract: "A practical session for engineers, with code, numbers and what went wrong." },
    { title: "Pricing pages that explain themselves", speaker: "Hana Ito", track: "business", day: "day1", room: "studio", capacity: 60, abstract: "What the commercial side of a software company does differently at scale." },
    { title: "Discovery interviews without leading questions", speaker: "Omar Haddad", track: "product", day: "day1", capacity: 120, abstract: "How product teams decide what to build next, with examples from the last year." },
    { title: "Accessible data tables", speaker: "Grace Walsh", track: "design", day: "day1", room: "room-1", capacity: 120, abstract: "Hands-on design practice, with before-and-after examples from real products." },
    { title: "Observability for small teams", speaker: "Felix Weber", track: "engineering", day: "day1", room: "room-2", capacity: 120, abstract: "A practical session for engineers, with code, numbers and what went wrong." },
    { title: "Selling to procurement", speaker: "Nadia Varga", track: "business", day: "day1", room: "hall-b", capacity: 400, abstract: "What the commercial side of a software company does differently at scale." },
    { title: "Keynote: shipping weekly for ten years", speaker: "Victor Silva", track: "engineering", day: "day2", room: "hall-a", capacity: 900, abstract: "A practical session for engineers, with code, numbers and what went wrong." },
    { title: "Metrics that change decisions", speaker: "Priya Patel", track: "product", day: "day2", room: "hall-b", capacity: 400, abstract: "How product teams decide what to build next, with examples from the last year." },
    { title: "Design systems after version one", speaker: "Yara Lindqvist", track: "design", day: "day2", room: "room-1", capacity: 120, abstract: "Hands-on design practice, with before-and-after examples from real products." },
    { title: "Offline-first forms in the field", speaker: "Emeka Mendes", track: "engineering", day: "day2", capacity: 120, abstract: "A practical session for engineers, with code, numbers and what went wrong." },
    { title: "Partnerships that last", speaker: "Rosa Garcia", track: "business", day: "day2", room: "room-2", capacity: 120, abstract: "What the commercial side of a software company does differently at scale." },
    { title: "Testing what users actually do", speaker: "Kai Tanaka", track: "engineering", day: "day2", room: "room-3", capacity: 90, abstract: "A practical session for engineers, with code, numbers and what went wrong." },
    { title: "Onboarding in five minutes or less", speaker: "Anna Hansen", track: "product", day: "day2", capacity: 120, abstract: "How product teams decide what to build next, with examples from the last year." },
    { title: "Writing microcopy with support tickets", speaker: "Jade Moreau", track: "design", day: "day2", room: "studio", capacity: 60, abstract: "Hands-on design practice, with before-and-after examples from real products." },
    { title: "Schema changes without downtime", speaker: "Tariq Kowalski", track: "engineering", day: "day2", room: "room-1", capacity: 120, abstract: "A practical session for engineers, with code, numbers and what went wrong." },
    { title: "Building a customer advisory board", speaker: "Leila Annand", track: "business", day: "day2", capacity: 60, abstract: "What the commercial side of a software company does differently at scale." },
    { title: "Closing panel: what we got wrong", speaker: "Ada O'Brien", track: "product", day: "day3", room: "hall-a", capacity: 900, abstract: "How product teams decide what to build next, with examples from the last year." },
    { title: "Search that understands your data", speaker: "Xavier Novak", track: "engineering", day: "day3", room: "hall-b", capacity: 400, abstract: "A practical session for engineers, with code, numbers and what went wrong." },
    { title: "Dark patterns we removed", speaker: "Zoe Eriksen", track: "design", day: "day3", room: "room-1", capacity: 120, abstract: "Hands-on design practice, with before-and-after examples from real products." },
    { title: "Running a profitable conference", speaker: "Ben Thompson", track: "business", day: "day3", room: "room-2", capacity: 120, abstract: "What the commercial side of a software company does differently at scale." },
    { title: "Rate limits and fair use", speaker: "Wen Xu", track: "engineering", day: "day3", room: "room-3", capacity: 90, abstract: "A practical session for engineers, with code, numbers and what went wrong." },
    { title: "Killing a feature gracefully", speaker: "Mateo Rossi", track: "product", day: "day3", capacity: 120, abstract: "How product teams decide what to build next, with examples from the last year." },
    { title: "Prototyping with real data", speaker: "Uma Sato", track: "design", day: "day3", room: "studio", capacity: 60, abstract: "Hands-on design practice, with before-and-after examples from real products." },
    { title: "Security reviews that ship", speaker: "Joanna Fischer", track: "engineering", day: "day3", room: "room-2", capacity: 120, abstract: "A practical session for engineers, with code, numbers and what went wrong." },
    { title: "Hiring your first sales team", speaker: "Sam Dubois", track: "business", day: "day3", room: "room-1", capacity: 120, abstract: "What the commercial side of a software company does differently at scale." },
    { title: "From survey to roadmap", speaker: "Elena Schmidt", track: "product", day: "day3", room: "hall-b", capacity: 400, abstract: "How product teams decide what to build next, with examples from the last year." },
  ],
};
