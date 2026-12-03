const express = require('express');
const router = express.Router();
const AuthController = require('../controllers/authController');
const { authenticate } = require('../middlewares/auth');

router.post('/login', AuthController.login);
router.get('/me', authenticate, AuthController.getProfile);
router.put('/change-password', authenticate, AuthController.changePassword);

module.exports = router;
