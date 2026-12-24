import * as matchService from './match.service.js';
import { simulate } from '../simulator/simulate.service.js';

export async function listMatchesHandler(req, res) {
  res.json({ matches: await matchService.listMatches() });
}

export async function matchDetailHandler(req, res) {
  res.json(await matchService.getMatchDetail(req.params.id));
}

export async function ballsSinceHandler(req, res) {
  res.json({ balls: await matchService.getBallsSince(req.params.id, req.query.since) });
}

// 200 for "status" (just reading), 202 for commands: accepted, the leader applies them in a moment.
export async function simulateHandler(req, res) {
  const result = await simulate(req.params.id, req.body);
  res.status(result.action === 'status' ? 200 : 202).json(result);
}
