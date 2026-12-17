import type { ErrorRequestHandler } from "express";
import { ZodError } from "zod";

/** An error with an HTTP status and a message that is safe to show. */
export class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly extra: Record<string, unknown> = {},
  ) {
    super(message);
  }
}

export const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  if (err instanceof HttpError) {
    res.status(err.status).json({ error: err.message, ...err.extra });
    return;
  }
  if (err instanceof ZodError) {
    res.status(400).json({ error: "Invalid input", issues: err.issues.map((i) => ({ path: i.path, message: i.message })) });
    return;
  }
  if (err?.type === "entity.parse.failed") {
    res.status(400).json({ error: "Body is not valid JSON" });
    return;
  }
  console.error(err);
  res.status(500).json({ error: "Something went wrong" });
};

/** A single path parameter as a string (Express types can also allow string[]). */
export function param(v: string | string[] | undefined): string {
  if (typeof v !== "string") throw new HttpError(404, "Not found");
  return v;
}
