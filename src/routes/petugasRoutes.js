const express = require('express');
const router = express.Router();
const PetugasController = require('../controllers/petugasController');
const { authenticate, authorize } = require('../middlewares/auth');

// Petugas dan Admin memiliki akses ke operasional gate dan karcis
router.use(authenticate, authorize('petugas', 'admin'));

router.post('/entry', PetugasController.recordEntry);
router.post('/check-ticket', PetugasController.checkTicket);
router.post('/confirm-payment', PetugasController.confirmPayment);
router.get('/active', PetugasController.getActiveParked);
router.post('/gate-control', PetugasController.controlGate);

module.exports = router;
