const express = require('express');
const router = express.Router();
const PublicController = require('../controllers/publicController');

// Endpoint publik (tidak perlu login)
router.get('/slots', PublicController.getLiveSlots);
router.get('/tariffs', PublicController.getTariffs);
router.get('/ticket/:ticketNumber', PublicController.checkTicket);

module.exports = router;
