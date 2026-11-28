import { draftArticleRequestSchema } from "@/lib/validations/aiEditorial";
import { handleEditorialRequest } from "@/lib/ai/editorial/httpHandler";
import { draftEditorialArticle } from "@/lib/ai/editorial/service";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  return handleEditorialRequest(request, {
    action: "editorial_draft_article",
    schema: draftArticleRequestSchema,
    handler: draftEditorialArticle
  });
}

