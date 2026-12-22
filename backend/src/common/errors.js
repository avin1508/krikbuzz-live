// An error that already knows which HTTP status to send.
// Services throw it; the error handler below turns it into a response.
export class HttpError extends Error {
  constructor(status, message, extra = {}) {
    super(message);
    this.status = status;
    this.extra = extra; // optional extra fields, e.g. { retryAfter: 10 }
  }
}

export function notFound(req, res) {
  res.status(404).json({ error: 'Not found' });
}

// Express 5 sends errors from async handlers here automatically.
// Every error response has the same shape: { "error": "message" }.
// Express only treats a function as an error handler if it has all 4 arguments,
// so `next` stays in the list even though it is not used.
export function errorHandler(err, req, res, next) {
  if (err instanceof HttpError) {
    return res.status(err.status).json({ error: err.message, ...err.extra });
  }

  // Errors from express.json(), like broken JSON (400) or a body that is too big (413).
  if (err.expose && err.status) {
    return res.status(err.status).json({ error: err.message });
  }

  console.error(err);
  res.status(500).json({ error: 'Something went wrong' });
}
