const db = require('../database/db');

function logActivity(userId, action, details, req = null) {
  try {
    const ipAddress = req ? (req.headers['x-forwarded-for'] || req.socket.remoteAddress) : '127.0.0.1';
    const detailStr = typeof details === 'object' ? JSON.stringify(details) : String(details);

    const stmt = db.prepare(`
      INSERT INTO activity_logs (user_id, action, details, ip_address)
      VALUES (?, ?, ?, ?)
    `);
    stmt.run(userId || null, action, detailStr, ipAddress);
  } catch (err) {
    console.error('Failed to write activity log:', err.message);
  }
}

module.exports = { logActivity };
