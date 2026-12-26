import { askMatch } from './ask.service.js';

// Public (the contract gives no auth), so the rate limit is per IP address.
export async function askHandler(req, res) {
  res.json(await askMatch(req.params.id, req.body, req.ip));
}
