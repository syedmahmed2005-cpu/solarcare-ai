// Request validation middleware for all routes: checks req.body (or query/params) with a
// zod schema and returns 400 with a message per field when it is invalid.
import { ApiError } from '../utils/ApiError.js';

// Returns middleware that validates req[source] with the zod schema.
export function validate(schema, source = 'body') {
  return (req, res, next) => {
    const result = schema.safeParse(req[source] ?? {});
    if (!result.success) {
      const details = result.error.issues.map((issue) => ({
        field: issue.path.join('.') || source,
        message: issue.message,
      }));
      return next(ApiError.badRequest(details[0]?.message || 'Invalid input', details));
    }
    // Express 5 makes req.query a getter, so parsed query/params go to req.validated.
    if (source === 'body') req.body = result.data;
    else req.validated = { ...(req.validated || {}), [source]: result.data };
    next();
  };
}
