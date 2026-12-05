/**
 * An error with an HTTP status that is safe to show to the user.
 * Services throw it; the error handler turns it into JSON or an HTML page,
 * and controllers catch 4xx ones to re-render forms with the message.
 */
class HttpError extends Error {
  constructor(status, message, { code, details } = {}) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
    this.code = code || 'error';
    this.details = details;
  }
}

const badRequest = (message, details) => new HttpError(400, message, { code: 'validation_failed', details });
const unauthorized = (message = 'Log in to continue.') => new HttpError(401, message, { code: 'unauthorized' });
const forbidden = (message = 'Your account cannot do that.') => new HttpError(403, message, { code: 'forbidden' });
const notFound = (message = 'Not found.') => new HttpError(404, message, { code: 'not_found' });
const conflict = (message, code = 'conflict') => new HttpError(409, message, { code });

export { HttpError, badRequest, unauthorized, forbidden, notFound, conflict };
