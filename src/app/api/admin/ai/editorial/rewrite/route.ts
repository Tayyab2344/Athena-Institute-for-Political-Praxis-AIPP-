import { rewriteArticleRequestSchema } from "@/lib/validations/aiEditorial";
import { handleEditorialRequest } from "@/lib/ai/editorial/httpHandler";
import { rewriteEditorialArticle } from "@/lib/ai/editorial/service";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  return handleEditorialRequest(request, {
    action: "editorial_rewrite_article",
    schema: rewriteArticleRequestSchema,
    handler: rewriteEditorialArticle
  });
}

