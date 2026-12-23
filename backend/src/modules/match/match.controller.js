import * as matchService from './match.service.js';

export async function listMatchesHandler(req, res) {
  res.json({ matches: await matchService.listMatches() });
}

export async function matchDetailHandler(req, res) {
  res.json(await matchService.getMatchDetail(req.params.id));
}

export async function ballsSinceHandler(req, res) {
  res.json({ balls: await matchService.getBallsSince(req.params.id, req.query.since) });
}
