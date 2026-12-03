export class AiError extends Error {
  public readonly code: string;
  public readonly statusCode: number;
  public readonly retryable: boolean;

  constructor(message: string, code: string = "AI_ERROR", statusCode: number = 500, retryable: boolean = false) {
    super(message);
    this.name = "AiError";
    this.code = code;
    this.statusCode = statusCode;
    this.retryable = retryable;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export class AiConfigurationError extends AiError {
  constructor(message: string) {
    super(message, "AI_CONFIGURATION_ERROR", 500, false);
    this.name = "AiConfigurationError";
  }
}

export class AiCapabilityError extends AiError {
  constructor(message: string) {
    super(message, "AI_CAPABILITY_ERROR", 400, false);
    this.name = "AiCapabilityError";
  }
}

export class AiAuthenticationError extends AiError {
  constructor(message: string = "AI provider authentication failed. Please check credentials.") {
    super(message, "AI_AUTHENTICATION_ERROR", 401, false);
    this.name = "AiAuthenticationError";
  }
}

export class AiRateLimitError extends AiError {
  public readonly retryAfterSeconds?: number;

  constructor(message: string = "AI provider rate limit exceeded.", retryAfterSeconds?: number) {
    super(message, "AI_RATE_LIMIT_ERROR", 429, true);
    this.name = "AiRateLimitError";
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

export class AiTimeoutError extends AiError {
  constructor(message: string = "AI provider request timed out.") {
    super(message, "AI_TIMEOUT_ERROR", 504, true);
    this.name = "AiTimeoutError";
  }
}

export class AiProviderError extends AiError {
  public readonly providerName: string;
  public readonly rawError?: unknown;

  constructor(message: string, providerName: string, statusCode: number = 502, retryable: boolean = true, rawError?: unknown) {
    super(message, "AI_PROVIDER_ERROR", statusCode, retryable);
    this.name = "AiProviderError";
    this.providerName = providerName;
    this.rawError = rawError;
  }
}

