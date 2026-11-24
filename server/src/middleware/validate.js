// Request validation with zod. Usage: router.post('/x', validate(schema), handler)
// Validates req.body by default; pass 'query' or 'params' to validate those instead.
// On success the parsed (trimmed, coerced) value replaces req.body.
import { ApiError } from '../utils/ApiError.js';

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
