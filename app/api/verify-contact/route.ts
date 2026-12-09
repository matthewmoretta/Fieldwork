import { z } from "zod";
import { errorResponse, gate, okResponse, readJson } from "@/lib/server/guard";
import { verifyEmails } from "@/lib/server/mx";

// See app/api/research/route.ts for notes on this limit.
export const maxDuration = 60;
export const dynamic = "force-dynamic";

const BodySchema = z.object({ emails: z.array(z.string().max(320)).min(1).max(10) });

/** DNS MX check for up to 10 email addresses. Free, fast, no third-party API. */
export async function POST(req: Request) {
  const g = gate(req, "verify-contact", { limit: 30 });
  if (!g.ok) return g.response;
  let body: unknown;
  try {
    body = await readJson(req, 20_000);
  } catch {
    return errorResponse("bad_request", "The request body wasn't valid JSON.");
  }
  const parsed = BodySchema.safeParse(body);
  if (!parsed.success) return errorResponse("bad_request", "Send between 1 and 10 email addresses.");
  const results = await verifyEmails(parsed.data.emails);
  return okResponse({ results });
}
