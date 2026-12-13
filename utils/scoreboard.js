const { Redis } = require('@upstash/redis');

const redis = new Redis({
  url: process.env.KV_REST_API_URL,
  token: process.env.KV_REST_API_TOKEN,
});

const SCOREBOARD_KEY = 'thress:scoreboard';
const MAX_ENTRIES = 5000;
const STARTING_ELO = 300;

let scores = {};
let loadPromise = null;

function load() {
  if (!loadPromise) {
    loadPromise = redis.get(SCOREBOARD_KEY)
      .then((data) => {
        if (data && typeof data === 'object') {
          scores = data;
        }
      })
      .catch((err) => {
        console.warn('[scoreboard] Failed to load:', err.message);
        loadPromise = null;
      });
  }
  return loadPromise;
}

async function save() {
  try {
    await redis.set(SCOREBOARD_KEY, scores);
  } catch (err) {
    console.warn('[scoreboard] Failed to save:', err.message);
  }
}

function ensureEntry(hash, name) {
  if (!scores[hash]) {
    scores[hash] = {
      name,
      score: 0,
      elo: STARTING_ELO,
      wins: 0,
      losses: 0,
      draws: 0,
      lastPlayed: Date.now(),
    };
  } else {
    scores[hash].name = name;
    if (typeof scores[hash].elo !== 'number') {
      scores[hash].elo = STARTING_ELO;
    }
  }
}

function calculateEloDelta(playerElo, opponentElo, actualScore) {
  const expected = 1 / (1 + Math.pow(10, (opponentElo - playerElo) / 400));
  return Math.round(32 * (actualScore - expected));
}

async function recordWin(hash, name, opponentHash = null) {
  await load();
  ensureEntry(hash, name);
  const oppElo = (opponentHash && scores[opponentHash]?.elo) || STARTING_ELO;
  const delta = Math.max(1, calculateEloDelta(scores[hash].elo, oppElo, 1));
  scores[hash].elo += delta;
  scores[hash].wins++;
  scores[hash].score++;
  scores[hash].lastPlayed = Date.now();
  prune();
  await save();
}

async function recordLoss(hash, name, opponentHash = null) {
  await load();
  ensureEntry(hash, name);
  const oppElo = (opponentHash && scores[opponentHash]?.elo) || STARTING_ELO;
  const delta = Math.min(-1, calculateEloDelta(scores[hash].elo, oppElo, 0));
  scores[hash].elo = Math.max(50, scores[hash].elo + delta);
  scores[hash].losses++;
  scores[hash].score = Math.max(0, scores[hash].score - 1);
  scores[hash].lastPlayed = Date.now();
  await save();
}

async function recordDraw(hash, name, opponentHash = null) {
  await load();
  ensureEntry(hash, name);
  const oppElo = (opponentHash && scores[opponentHash]?.elo) || STARTING_ELO;
  const delta = calculateEloDelta(scores[hash].elo, oppElo, 0.5);
  scores[hash].elo = Math.max(50, scores[hash].elo + delta);
  scores[hash].draws++;
  scores[hash].score++;
  scores[hash].lastPlayed = Date.now();
  await save();
}


function getSortedEntries() {
  return Object.entries(scores)
    .map(([hash, data]) => ({
      hash,
      name: data.name,
      elo: typeof data.elo === 'number' ? data.elo : STARTING_ELO,
      score: data.score || 0,
      wins: data.wins || 0,
      losses: data.losses || 0,
      draws: data.draws || 0,
    }))
    .sort((a, b) => b.elo - a.elo || b.wins - a.wins);
}

function getTop(n = 25) {
  return getSortedEntries()
    .slice(0, n)
    .map(({ hash, ...publicData }) => publicData);
}

function getPlayerScore(hash) {
  if (!scores[hash]) return null;
  const sorted = getSortedEntries();
  const rankIndex = sorted.findIndex(p => p.hash === hash);
  const entry = scores[hash];
  return {
    name: entry.name,
    elo: typeof entry.elo === 'number' ? entry.elo : STARTING_ELO,
    score: entry.score || 0,
    wins: entry.wins || 0,
    losses: entry.losses || 0,
    draws: entry.draws || 0,
    rank: rankIndex >= 0 ? rankIndex + 1 : null,
  };
}

// Returns 1, 2, 3 for top 3 players, or 0 if not in top 3
function getPlayerRank(hash) {
  if (!scores[hash]) return 0;
  const sorted = getSortedEntries();
  for (let i = 0; i < Math.min(3, sorted.length); i++) {
    if (sorted[i].hash === hash) return i + 1;
  }
  return 0;
}

// How many Elo points the #1 player leads #2 by (0 if fewer than 2 entries)
function getGoldLead() {
  const sorted = getSortedEntries();
  if (sorted.length < 2) return 0;
  return Math.max(0, sorted[0].elo - sorted[1].elo);
}

function prune() {
  const entries = Object.entries(scores);
  if (entries.length <= MAX_ENTRIES) return;
  entries.sort((a, b) => (b[1].elo || STARTING_ELO) - (a[1].elo || STARTING_ELO) || b[1].lastPlayed - a[1].lastPlayed);
  scores = Object.fromEntries(entries.slice(0, MAX_ENTRIES));
  save();
}

load();

module.exports = {
  recordWin,
  recordLoss,
  recordDraw,
  getTop,
  getPlayerScore,
  getPlayerRank,
  getGoldLead,
  prune,
};

