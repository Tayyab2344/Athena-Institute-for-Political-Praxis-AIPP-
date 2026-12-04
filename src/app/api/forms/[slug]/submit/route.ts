import { NextResponse } from "next/server";
import { validateRequestOrigin } from "@/lib/auth/csrf";
import { checkRateLimit, getClientIp } from "@/lib/auth/rate-limiter";
import { scheduleOutboxDispatchAfterResponse } from "@/lib/email/email-worker";
import { FormError, submitPublicForm } from "@/lib/forms/service";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ slug: string }> }
) {
  const originCheck = validateRequestOrigin(request);
  if (!originCheck.valid && originCheck.response) {
    return originCheck.response;
  }

  const clientIp = getClientIp(request);
  const rate = await checkRateLimit(`form:ip:${clientIp}`, 12, 15 * 60);
  if (!rate.allowed) {
    return NextResponse.json(
      { success: false, error: "Too many submissions from this connection. Please wait a few minutes." },
      { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } }
    );
  }

  const { slug } = await params;

  let body: {
    answers?: Record<string, unknown>;
    eventSlug?: string;
    hp_website?: string;
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ success: false, error: "Invalid submission payload." }, { status: 400 });
  }

  try {
    const result = await submitPublicForm({
      slug: slug.trim(),
      eventSlug: body.eventSlug,
      answers: body.answers || {},
      hpWebsite: body.hp_website,
      ipAddress: clientIp,
      userAgent: request.headers.get("user-agent") || undefined,
    });

    if (!result.isSpam) {
      scheduleOutboxDispatchAfterResponse("form-submission");
    }

    return NextResponse.json(
      {
        success: true,
        referenceNumber: result.submission.referenceNumber,
        message: result.successMessage,
      },
      { status: 201 }
    );
  } catch (err) {
    if (err instanceof FormError) {
      return NextResponse.json(
        {
          success: false,
          error: err.message,
          fieldErrors: err.fieldErrors,
        },
        { status: err.status }
      );
    }
    return NextResponse.json(
      { success: false, error: "Unable to record your submission right now. Please try again." },
      { status: 500 }
    );
  }
}

