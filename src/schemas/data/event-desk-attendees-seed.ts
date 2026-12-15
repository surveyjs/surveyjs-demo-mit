import type { Attendee } from "../attendees";

/**
 * The 2,000 attendees of Northfield Summit 2027, generated rather than typed:
 * a seeded PRNG over fixed lists, so every start produces the same rows.
 *
 * The counts the presets depend on are allocated exactly, not drawn: 1,400
 * confirmed, 300 invited, 160 waitlist, 140 declined; 40 speakers; a table for
 * 1,120 of the confirmed guests. Only who gets what is shuffled.
 *
 * Some rows exist to trip a careless query: the surname O'Brien (a quote) and
 * the companies "100% Renewables" and "Sync_Labs" (LIKE wildcards).
 */

const FIRST_NAMES = [
  "Ada", "Amir", "Anna", "Ben", "Carla", "Chen", "Dana", "Diego", "Elena", "Emeka",
  "Fatima", "Felix", "Grace", "Hana", "Ivan", "Jade", "Joanna", "Kai", "Leila", "Liam",
  "Maya", "Mateo", "Nadia", "Noah", "Olga", "Omar", "Priya", "Quinn", "Rosa", "Sam",
  "Sofia", "Tariq", "Uma", "Victor", "Wen", "Xavier", "Yara", "Yusuf", "Zoe", "Hannah",
];

const LAST_NAMES = [
  "Adams", "Baker", "Brennan", "Castillo", "Chowdhury", "Dubois", "Eriksen", "Fischer", "Garcia", "Hansen",
  "Ito", "Jansen", "Kowalski", "Lambert", "Lindqvist", "Mendes", "Moreau", "Nakamura", "Novak", "O'Brien",
  "Okafor", "Patel", "Petrov", "Quinlan", "Rossi", "Sato", "Schmidt", "Silva", "Tanaka", "Thompson",
  "Ueda", "Varga", "Walsh", "Weber", "Xu", "Yamamoto", "Zielinski", "Annand", "Haddad", "Kim",
];

const COMPANIES = [
  "Acme Analytics", "Bluepeak Software", "Brightline Health", "Cobalt Robotics", "Copperleaf Bank",
  "Driftwood Media", "Evergreen Logistics", "Fernhill Insurance", "Foxglove Labs", "Granite Systems",
  "Harbor Freight Tech", "Helix Biotech", "Ironbark Energy", "Juniper Retail", "Kestrel Aviation",
  "Lumen Learning", "Maple & Oak Legal", "Meridian Telecom", "Northwind Foods", "Oakridge Capital",
  "Orbital Mapping", "Pinecrest Hotels", "Quarry Data", "Redwood Mobility", "Saltmarsh Studios",
  "Silverline Payments", "Stonebridge Builders", "Tidewater Shipping", "Umbra Security", "Vantage Cloud",
  "Willow Health", "Yellowfin Games", "Zephyr Wind", "100% Renewables", "Sync_Labs",
  "Annex Partners", "Beacon Civic", "Cedar Grove Schools", "Delta Freight", "Ember Design Co",
];

/** mulberry32: small, fast and the same in every runtime. */
function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffled<T>(items: T[], random: () => number): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

/** `[value, count]` pairs as one list of exactly that many values, shuffled. */
function allocate<T>(counts: readonly (readonly [T, number])[], random: () => number): T[] {
  return shuffled(
    counts.flatMap(([value, count]) => Array.from({ length: count }, () => value)),
    random,
  );
}

function slug(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}

const TOTAL = 2000;
const REGISTRATION_START = Date.UTC(2026, 8, 1);
const REGISTRATION_DAYS = 122; // 1 September to 31 December 2026

/** Build the seed. Pure: every call returns the same rows. */
export function generateAttendeeSeed(): Attendee[] {
  const random = mulberry32(2027);
  const pick = <T,>(list: readonly T[]) => list[Math.floor(random() * list.length)];

  const rsvps = allocate(
    [["confirmed", 1400], ["invited", 300], ["waitlist", 160], ["declined", 140]] as const,
    random,
  );
  const tickets = allocate(
    [["general", 1540], ["student", 200], ["vip", 160], ["sponsor", 60], ["speaker", 40]] as const,
    random,
  );
  const diets = allocate(
    [["none", 1400], ["vegetarian", 240], ["vegan", 120], ["gluten-free", 100], ["halal", 80], ["kosher", 60]] as const,
    random,
  );
  // 1,120 of the 1,400 confirmed guests have a table, 28 to each of the 40; 280 do not.
  const tables = shuffled(
    [...Array.from({ length: 1120 }, (_, i) => (i % 40) + 1), ...Array.from({ length: 280 }, () => null)],
    random,
  );
  // A few confirmed guests picked their badge up early.
  const checkedIn = shuffled(
    Array.from({ length: 1400 }, (_, i) => i < 45),
    random,
  );

  let confirmedIndex = 0;
  return Array.from({ length: TOTAL }, (_, i) => {
    const first = pick(FIRST_NAMES);
    const last = pick(LAST_NAMES);
    const company = pick(COMPANIES);
    const day = Math.floor(random() * REGISTRATION_DAYS);
    const rsvp = rsvps[i];
    const confirmed = rsvp === "confirmed";
    const table = confirmed ? tables[confirmedIndex] : null;
    const isCheckedIn = confirmed ? checkedIn[confirmedIndex] : false;
    if (confirmed) confirmedIndex++;
    return {
      id: `ATT-${String(i + 1).padStart(4, "0")}`,
      name: `${first} ${last}`,
      company,
      email: `${slug(first)}.${slug(last).replace(/-/g, "")}@${slug(company)}.example`,
      ticket: tickets[i],
      rsvp,
      diet: diets[i],
      table,
      checkedIn: isCheckedIn,
      registeredOn: new Date(REGISTRATION_START + day * 86_400_000).toISOString().slice(0, 10),
    };
  });
}

export const attendeeSeed: readonly Attendee[] = generateAttendeeSeed();
