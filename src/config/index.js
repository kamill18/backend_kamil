const path = require('path');
require('dotenv').config();

module.exports = {
  port: process.env.PORT || 5000,
  nodeEnv: process.env.NODE_ENV || 'development',
  jwtSecret: process.env.JWT_SECRET || 'super_secret_parking_jwt_key_2026_!@#',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '24h',
  dbPath: process.env.DB_PATH || path.join(__dirname, '../../data/parking.db'),
  defaultGateTimeoutSec: parseInt(process.env.DEFAULT_GATE_TIMEOUT_SEC || '5', 10)
};
