import { summarizeResearchRequestSchema } from "@/lib/validations/aiEditorial";
import { handleEditorialRequest } from "@/lib/ai/editorial/httpHandler";
import { summarizeApprovedResearch } from "@/lib/ai/editorial/service";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  return handleEditorialRequest(request, {
    action: "editorial_summarize_research",
    schema: summarizeResearchRequestSchema,
    handler: summarizeApprovedResearch
  });
}

