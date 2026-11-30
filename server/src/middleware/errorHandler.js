// Central error handling for the whole API: 404 for unknown routes, and one JSON error
// shape { success: false, message, details? } for validation, database, auth and upload errors.
import mongoose from 'mongoose';
import { ApiError } from '../utils/ApiError.js';
import { config } from '../config/env.js';

// Turns any unknown /api route into a 404 JSON error.
export function notFound(req, res, next) {
  next(ApiError.notFound(`Route not found: ${req.method} ${req.originalUrl}`));
}

// Express recognises error handlers by their four arguments, so `next` must stay.
// eslint-disable-next-line no-unused-vars
export function errorHandler(err, req, res, next) {
  let status = err.status || err.statusCode || 500;
  let message = err.message || 'Something went wrong';
  let details = err.details;

  if (err instanceof mongoose.Error.ValidationError) {
    status = 400;
    message = 'Some fields are invalid';
    details = Object.values(err.errors).map((e) => ({ field: e.path, message: e.message }));
  } else if (err instanceof mongoose.Error.CastError) {
    status = 400;
    message = `Invalid value for ${err.path}`;
  } else if (err?.code === 11000) {
    status = 409;
    const field = Object.keys(err.keyValue || err.keyPattern || {})[0] || 'field';
    message = `This ${field} is already in use`;
    details = [{ field, message }];
  } else if (err?.name === 'JsonWebTokenError' || err?.name === 'TokenExpiredError') {
    status = 401;
    message = 'Your session has expired. Please log in again.';
  } else if (err?.name === 'MulterError') {
    status = 400;
    const maxSize = err.field === 'file' ? '10 MB' : '5 MB';
    message = err.code === 'LIMIT_FILE_SIZE' ? `The file is too large. The maximum size is ${maxSize}.` : `Upload error: ${err.message}`;
    details = [{ field: err.field || 'file', message }];
  } else if (err?.type === 'entity.parse.failed') {
    status = 400;
    message = 'Request body is not valid JSON';
  }

  if (status >= 500) {
    console.error('[error]', err);
    if (config.isProd) message = 'Something went wrong on our side. Please try again.';
  }

  res.status(status).json({
    success: false,
    message,
    ...(details ? { details } : {}),
    ...(!config.isProd && status >= 500 ? { stack: err.stack } : {}),
  });
}
