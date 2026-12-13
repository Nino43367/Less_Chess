const express = require('express');
const { RULES, RULE_CATEGORIES } = require('../mutators/mutatorDefs');
const { getTop, getPlayerScore } = require('../utils/scoreboard');
const { readMotd } = require('../utils/motd');
const { registerUser, loginUser, verifyToken } = require('../utils/auth');

const router = express.Router();

function setupApiRoutes() {
  router.get('/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  router.get('/rules', (_req, res) => {
    const rules = RULES.map(r => ({
      id: r.id,
      name: r.name,
      description: r.description,
      category: r.category,
    }));
    const categories = Object.values(RULE_CATEGORIES);
    res.json({ rules, categories });
  });

  router.get('/scoreboard', (_req, res) => {
    res.json({ players: getTop(25) });
  });

  router.get('/motd', (_req, res) => {
    res.json({ text: readMotd() });
  });

  router.post('/register', async (req, res) => {
    try {
      const { username, password } = req.body || {};
      const result = await registerUser(username, password);
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  router.post('/login', async (req, res) => {
    try {
      const { username, password } = req.body || {};
      const result = await loginUser(username, password);
      res.json(result);
    } catch (err) {
      res.status(401).json({ error: err.message });
    }
  });

  router.get('/me', (req, res) => {
    const token = (req.headers.authorization || '').replace('Bearer ', '');
    const username = verifyToken(token);
    if (!username) return res.status(401).json({ error: 'Not logged in' });

    const stats = getPlayerScore(`user:${username.toLowerCase()}`) || {
      name: username,
      elo: 300,
      score: 0,
      wins: 0,
      losses: 0,
      draws: 0,
      rank: null,
    };
    res.json({ username, stats });
  });

  return router;
}

module.exports = { setupApiRoutes };
