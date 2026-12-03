const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const db = require('../database/db');
const config = require('../config');
const { logActivity } = require('../middlewares/auditLogger');

class AuthController {
  static login(req, res, next) {
    try {
      const { username, password } = req.body;

      if (!username || !password) {
        return res.status(400).json({
          success: false,
          message: 'Username dan password wajib diisi.'
        });
      }

      const user = db.prepare('SELECT * FROM users WHERE username = ?').get(username);
      if (!user) {
        return res.status(401).json({
          success: false,
          message: 'Username atau password salah.'
        });
      }

      if (!user.is_active) {
        return res.status(403).json({
          success: false,
          message: 'Akun Anda dinonaktifkan. Hubungi Administrator.'
        });
      }

      const isMatch = bcrypt.compareSync(password, user.password);
      if (!isMatch) {
        return res.status(401).json({
          success: false,
          message: 'Username atau password salah.'
        });
      }

      const token = jwt.sign(
        { id: user.id, username: user.username, role: user.role },
        config.jwtSecret,
        { expiresIn: config.jwtExpiresIn }
      );

      logActivity(user.id, 'LOGIN', `Pengguna ${user.username} (${user.role}) berhasil masuk.`, req);

      return res.json({
        success: true,
        message: 'Login berhasil.',
        data: {
          token,
          user: {
            id: user.id,
            username: user.username,
            name: user.name,
            role: user.role,
            phone: user.phone
          }
        }
      });
    } catch (err) {
      next(err);
    }
  }

  static getProfile(req, res, next) {
    try {
      return res.json({
        success: true,
        data: req.user
      });
    } catch (err) {
      next(err);
    }
  }

  static changePassword(req, res, next) {
    try {
      const { oldPassword, newPassword } = req.body;
      if (!oldPassword || !newPassword) {
        return res.status(400).json({
          success: false,
          message: 'Password lama dan password baru wajib diisi.'
        });
      }

      const user = db.prepare('SELECT password FROM users WHERE id = ?').get(req.user.id);
      const isMatch = bcrypt.compareSync(oldPassword, user.password);
      if (!isMatch) {
        return res.status(400).json({
          success: false,
          message: 'Password lama tidak sesuai.'
        });
      }

      const salt = bcrypt.genSaltSync(10);
      const newHash = bcrypt.hashSync(newPassword, salt);

      db.prepare(`
        UPDATE users 
        SET password = ?, updated_at = datetime('now', 'localtime') 
        WHERE id = ?
      `).run(newHash, req.user.id);

      logActivity(req.user.id, 'CHANGE_PASSWORD', 'Pengguna mengganti kata sandi.', req);

      return res.json({
        success: true,
        message: 'Password berhasil diperbarui.'
      });
    } catch (err) {
      next(err);
    }
  }
}

module.exports = AuthController;
