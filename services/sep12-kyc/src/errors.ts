export class ApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export const bad = (message: string) => new ApiError(400, "INVALID_REQUEST", message);
export const missing = () => new ApiError(404, "NOT_FOUND", "Customer or revision not found");
export const conflict = (message: string) => new ApiError(409, "CONFLICT", message);
export const unavailable = () => new ApiError(503, "SERVICE_UNAVAILABLE", "The service could not complete the check");
