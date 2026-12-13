const crypto = require('crypto');
const { Redis } = require('@upstash/redis');

const redis = new Redis({
  url: process.env.KV_REST_API_URL,
  token: process.env.KV_REST_API_TOKEN,
});

const USERS_KEY = 'thress:users';
const SECRET = process.env.CHESS_SECRET || 'thress-default-secret-change-me';

function normalizeUsername(username) {
  return String(username || '').trim();
}

function validateCredentials(username, password) {
  const clean = normalizeUsername(username);
  if (!/^[a-zA-Z0-9 _]{2,20}$/.test(clean)) {
    return 'Username must be 2-20 characters (letters, numbers, spaces, or _).';
  }
  if (!password || typeof password !== 'string' || password.length < 4 || password.length > 64) {
    return 'Password must be 4-64 characters.';
  }
  return null;
}

function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password, storedHash) {
  const [salt, key] = String(storedHash || '').split(':');
  if (!salt || !key) return false;
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return crypto.timingSafeEqual(Buffer.from(key, 'hex'), Buffer.from(derived, 'hex'));
}

function signToken(username) {
  const payload = Buffer.from(JSON.stringify({ u: username, t: Date.now() })).toString('base64url');
  const sig = crypto.createHmac('sha256', SECRET).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function verifyToken(token) {
  if (!token || typeof token !== 'string' || !token.includes('.')) return null;
  const [payload, sig] = token.split('.');
  const expected = crypto.createHmac('sha256', SECRET).update(payload).digest('base64url');
  if (sig !== expected) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    return parsed.u || null;
  } catch {
    return null;
  }
}

async function registerUser(username, password) {
  const err = validateCredentials(username, password);
  if (err) throw new Error(err);

  const clean = normalizeUsername(username);
  const key = clean.toLowerCase();
  const users = (await redis.get(USERS_KEY)) || {};

  if (users[key]) {
    throw new Error('That username is already taken.');
  }

  users[key] = {
    username: clean,
    passwordHash: hashPassword(password),
    createdAt: Date.now(),
  };

  await redis.set(USERS_KEY, users);
  return { username: clean, token: signToken(clean) };
}

async function loginUser(username, password) {
  const clean = normalizeUsername(username);
  const key = clean.toLowerCase();
  const users = (await redis.get(USERS_KEY)) || {};
  const user = users[key];

  if (!user || !verifyPassword(password, user.passwordHash)) {
    throw new Error('Invalid username or password.');
  }

  return { username: user.username, token: signToken(user.username) };
}

module.exports = { registerUser, loginUser, verifyToken };
