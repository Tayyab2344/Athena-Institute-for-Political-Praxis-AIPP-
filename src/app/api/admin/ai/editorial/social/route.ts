import { generateSocialRequestSchema } from "@/lib/validations/aiEditorial";
import { handleEditorialRequest } from "@/lib/ai/editorial/httpHandler";
import { generateEditorialSocial } from "@/lib/ai/editorial/service";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  return handleEditorialRequest(request, {
    action: "editorial_generate_social",
    schema: generateSocialRequestSchema,
    handler: generateEditorialSocial
  });
}

