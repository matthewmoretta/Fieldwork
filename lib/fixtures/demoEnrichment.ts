import { normaliseApollo, normaliseHunter, normaliseLusha, normaliseProspeo, type DbResult } from "@/lib/b2b";
import { deriveContext, resolveContacts, type MxState } from "@/lib/overseer";
import type { Enrichment, ProspectRecord } from "@/lib/client/types";

/**
 * Demo Mode for the contact Overseer. Shape-accurate sample responses from the
 * four databases (all fictional, reserved .example domains and Ofcom drama
 * numbers) run through the REAL normalisers and Overseer, so the demo shows
 * exactly what the live path would do.
 *
 * The story: three databases still hold Priya's old Fernbrook Payments email.
 * Hunter finds her current Halden address, which the email field agrees
 * with, so the Overseer promotes the outlier with an Evidence Override.
 */

const PRIYA: Record<string, unknown> = {
  Apollo: {
    person: {
      title: "VP Engineering",
      email: "priya.nh@fernbrook-payments.example",
      email_status: "verified",
      city: "Manchester",
      country: "United Kingdom",
      organization: { name: "Halden Analytics", primary_domain: "halden-analytics.example", primary_phone: { sanitized_number: "+441614960000" } },
      phone_numbers: [{ raw_number: "+44 7700 900555", sanitized_number: "+447700900555", type: "mobile" }],
      employment_history: [
        { organization_name: "Halden Analytics", current: true },
        { organization_name: "Fernbrook Payments", current: false },
      ],
    },
  },
  Prospeo: {
    error: false,
    person: {
      current_job_title: "VP Engineering",
      email: { status: "VERIFIED", revealed: true, email: "priya.nh@fernbrook-payments.example" },
      mobile: { status: "VERIFIED", revealed: true, mobile_international: "+44 7700 900123" },
      job_history: [{ company_name: "Halden Analytics", current: true }, { company_name: "Fernbrook Payments", current: false }],
    },
    company: { name: "Halden Analytics", domain: "halden-analytics.example" },
  },
  Lusha: {
    contact: {
      error: null,
      data: {
        jobTitle: "Head of Platform",
        company: { name: "Fernbrook Payments", domain: "fernbrook-payments.example" },
        emailAddresses: [{ email: "priya.nh@fernbrook-payments.example", emailType: "work", emailConfidence: "A" }],
        phoneNumbers: [
          { number: "+447700900123", phoneType: "mobile", doNotCall: false },
          { number: "+447700900777", phoneType: "mobile", doNotCall: true },
        ],
      },
    },
  },
  Hunter: { data: { email: "priya@halden-analytics.example", score: 94, domain: "halden-analytics.example", company: "Halden Analytics", position: "VP Engineering", verification: { status: "valid" } } },
};

const NORMALISE = { Apollo: normaliseApollo, Prospeo: normaliseProspeo, Lusha: normaliseLusha, Hunter: normaliseHunter } as const;

export function demoEnrichment(rec: ProspectRecord, useDatabases: boolean): Enrichment {
  const isPriya = rec.input.fullName.trim().toLowerCase() === "priya natarajan-hale";
  const databases: DbResult[] = useDatabases
    ? (Object.keys(NORMALISE) as (keyof typeof NORMALISE)[]).map((db) =>
        isPriya ? NORMALISE[db](PRIYA[db]) : { source: db, status: "no-match", message: "No matching person (demo).", contacts: [], person: null },
      )
    : [];
  const context = deriveContext({ company: rec.dossier?.company ?? null, location: rec.dossier?.corporate?.company?.city ?? null, pastedText: rec.input.pastedNotes ?? "" }, databases);
  // Demo domains are reserved (.example), so real MX lookups can't run: treat the sample work domains as verified.
  const mx: Record<string, MxState> = isPriya ? { "priya@halden-analytics.example": "valid", "priya.nh@fernbrook-payments.example": "valid" } : {};
  const result = resolveContacts({
    paste: { text: rec.input.pastedNotes ?? "", manualPhone: rec.input.phone ?? "", manualEmail: rec.input.email ?? "" },
    databases,
    osint: rec.dossier?.osintContacts ?? [],
    mx,
    verifier: useDatabases && isPriya ? { "priya@halden-analytics.example": "valid" } : {},
    context,
  });
  return {
    result,
    databases: databases.map((d) => ({ source: d.source, status: d.status, message: d.message, found: d.contacts.length })),
    usedDatabases: useDatabases,
    at: new Date().toISOString(),
    demo: true,
  };
}
