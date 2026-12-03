/** HTTP-aware error. `extra` fields are merged into the JSON error body (e.g. { retryAfter }). */
export const httpError = (status, message, extra) => Object.assign(new Error(message), { status, extra });
