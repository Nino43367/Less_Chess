const crypto = require('crypto');
const { verifyToken } = require('./auth');

function generatePlayerHash(socket, browserId, authToken) {
  const username = verifyToken(authToken);
  if (username) {
    return `user:${username.toLowerCase()}`;
  }
  if (browserId && typeof browserId === 'string' && browserId.length >= 8) {
    return crypto.createHash('sha256').update(browserId).digest('hex').substring(0, 16);
  }
  const raw = socket.handshake.headers['x-forwarded-for']
    || socket.handshake.address
    || 'unknown';
  const ip = raw.split(',')[0].trim().toLowerCase().replace(/^::ffff:/, '');
  return crypto.createHash('sha256').update(ip).digest('hex').substring(0, 16);
}

module.exports = { generatePlayerHash };
