const express = require('express');
const router = express.Router();

const authRoutes = require('./authRoutes');
const petugasRoutes = require('./petugasRoutes');
const adminRoutes = require('./adminRoutes');
const ownerRoutes = require('./ownerRoutes');
const publicRoutes = require('./publicRoutes');

router.use('/auth', authRoutes);
router.use('/petugas', petugasRoutes);
router.use('/admin', adminRoutes);
router.use('/owner', ownerRoutes);
router.use('/public', publicRoutes);

// Health check endpoint
router.get('/health', (req, res) => {
  res.json({
    status: 'OK',
    app: 'Aplikasi Parkir Backend API',
    version: '1.0.0',
    timestamp: new Date().toISOString()
  });
});

module.exports = router;
