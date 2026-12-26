import * as predictionService from './prediction.service.js';

export async function makePredictionHandler(req, res) {
  const prediction = await predictionService.makePrediction(req.params.id, req.user, req.body);
  res.status(201).json({ prediction });
}

export async function leaderboardHandler(req, res) {
  res.json({ leaderboard: await predictionService.getLeaderboard(req.params.id) });
}
