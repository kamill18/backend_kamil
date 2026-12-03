const express = require('express');
const router = express.Router();
const OwnerController = require('../controllers/ownerController');
const { authenticate, authorize } = require('../middlewares/auth');

// Owner dan Admin dapat mengakses analitik dan laporan
router.use(authenticate, authorize('owner', 'admin'));

router.get('/overview', OwnerController.getDashboardOverview);
router.get('/revenue', OwnerController.getRevenueAnalytics);
router.get('/monitoring', OwnerController.getLiveMonitoring);

module.exports = router;
