const express = require('express');
const router = express.Router();
const AdminController = require('../controllers/adminController');
const { authenticate, authorize } = require('../middlewares/auth');

// Hanya Admin yang memiliki akses ke modul admin
router.use(authenticate, authorize('admin'));

// Manajemen Petugas & Pengguna
router.get('/users', AdminController.getUsers);
router.post('/users', AdminController.createUser);
router.put('/users/:id', AdminController.updateUser);
router.put('/users/:id/reset-password', AdminController.resetUserPassword);

// Manajemen Tarif
router.get('/tariffs', AdminController.getTariffs);
router.post('/tariffs', AdminController.createTariff);
router.put('/tariffs/:id', AdminController.updateTariff);

// Manajemen Area & Slot
router.get('/areas', AdminController.getAreas);
router.post('/areas', AdminController.createArea);
router.put('/areas/:id', AdminController.updateArea);

// Manajemen Data Kendaraan / Transaksi
router.get('/transactions', AdminController.getAllTransactions);
router.post('/transactions/:id/void', AdminController.voidTransaction);

// Laporan & Log
router.get('/report', AdminController.generateReport);
router.get('/audit-logs', AdminController.getActivityLogs);

module.exports = router;
