import { programEventAssistRequestSchema } from "@/lib/validations/aiEditorial";
import { handleEditorialRequest } from "@/lib/ai/editorial/httpHandler";
import { assistProgramOrEvent } from "@/lib/ai/editorial/service";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  return handleEditorialRequest(request, {
    action: "editorial_program_event_assist",
    schema: programEventAssistRequestSchema,
    handler: assistProgramOrEvent
  });
}

