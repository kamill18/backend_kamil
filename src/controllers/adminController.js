const bcrypt = require('bcryptjs');
const db = require('../database/db');
const { logActivity } = require('../middlewares/auditLogger');

class AdminController {
  // ================== PENGELOLAAN PETUGAS / PENGGUNA ==================
  static getUsers(req, res, next) {
    try {
      const { role, search } = req.query;
      let query = 'SELECT id, username, name, role, phone, is_active, created_at, updated_at FROM users WHERE 1=1';
      let params = [];

      if (role) {
        query += ' AND role = ?';
        params.push(role);
      }
      if (search) {
        query += ' AND (username LIKE ? OR name LIKE ? OR phone LIKE ?)';
        params.push(`%${search}%`, `%${search}%`, `%${search}%`);
      }

      query += ' ORDER BY id ASC';
      const users = db.prepare(query).all(...params);

      return res.json({ success: true, data: users });
    } catch (err) {
      next(err);
    }
  }

  static createUser(req, res, next) {
    try {
      const { username, password, name, role = 'petugas', phone } = req.body;

      if (!username || !password || !name) {
        return res.status(400).json({
          success: false,
          message: 'Username, password, dan nama lengkap wajib diisi.'
        });
      }

      if (!['admin', 'petugas', 'owner'].includes(role)) {
        return res.status(400).json({
          success: false,
          message: 'Role harus salah satu dari: admin, petugas, owner.'
        });
      }

      const existing = db.prepare('SELECT id FROM users WHERE username = ?').get(username);
      if (existing) {
        return res.status(400).json({
          success: false,
          message: `Username '${username}' sudah terdaftar.`
        });
      }

      const salt = bcrypt.genSaltSync(10);
      const hashedPassword = bcrypt.hashSync(password, salt);

      const result = db.prepare(`
        INSERT INTO users (username, password, name, role, phone)
        VALUES (?, ?, ?, ?, ?)
      `).run(username.trim().toLowerCase(), hashedPassword, name.trim(), role, phone || null);

      logActivity(req.user.id, 'CREATE_USER', `Membuat akun pengguna: ${username} (${role})`, req);

      return res.status(201).json({
        success: true,
        message: 'Pengguna berhasil dibuat.',
        data: {
          id: result.lastInsertRowid,
          username,
          name,
          role,
          phone
        }
      });
    } catch (err) {
      next(err);
    }
  }

  static updateUser(req, res, next) {
    try {
      const { id } = req.params;
      const { name, phone, role, is_active } = req.body;

      const user = db.prepare('SELECT id, username FROM users WHERE id = ?').get(id);
      if (!user) {
        return res.status(404).json({ success: false, message: 'Pengguna tidak ditemukan.' });
      }

      db.prepare(`
        UPDATE users
        SET name = COALESCE(?, name),
            phone = COALESCE(?, phone),
            role = COALESCE(?, role),
            is_active = COALESCE(?, is_active),
            updated_at = datetime('now', 'localtime')
        WHERE id = ?
      `).run(name, phone, role, is_active !== undefined ? (is_active ? 1 : 0) : null, id);

      logActivity(req.user.id, 'UPDATE_USER', `Memperbarui akun pengguna ID ${id} (${user.username})`, req);

      const updated = db.prepare('SELECT id, username, name, role, phone, is_active, updated_at FROM users WHERE id = ?').get(id);
      return res.json({ success: true, message: 'Data pengguna berhasil diperbarui.', data: updated });
    } catch (err) {
      next(err);
    }
  }

  static resetUserPassword(req, res, next) {
    try {
      const { id } = req.params;
      const { newPassword } = req.body;

      if (!newPassword || newPassword.length < 6) {
        return res.status(400).json({
          success: false,
          message: 'Password baru minimal 6 karakter.'
        });
      }

      const user = db.prepare('SELECT id, username FROM users WHERE id = ?').get(id);
      if (!user) {
        return res.status(404).json({ success: false, message: 'Pengguna tidak ditemukan.' });
      }

      const salt = bcrypt.genSaltSync(10);
      const hashedPassword = bcrypt.hashSync(newPassword, salt);

      db.prepare(`
        UPDATE users 
        SET password = ?, updated_at = datetime('now', 'localtime')
        WHERE id = ?
      `).run(hashedPassword, id);

      logActivity(req.user.id, 'RESET_PASSWORD', `Mereset kata sandi akun ID ${id} (${user.username})`, req);

      return res.json({ success: true, message: 'Password pengguna berhasil direset.' });
    } catch (err) {
      next(err);
    }
  }

  // ================== PENGELOLAAN TARIF PARKIR ==================
  static getTariffs(req, res, next) {
    try {
      const tariffs = db.prepare('SELECT * FROM vehicle_types ORDER BY id ASC').all();
      return res.json({ success: true, data: tariffs });
    } catch (err) {
      next(err);
    }
  }

  static createTariff(req, res, next) {
    try {
      const { name, code, base_rate, hourly_rate, daily_max_rate = 0, lost_ticket_penalty = 25000, grace_period_mins = 5 } = req.body;

      if (!name || !code || base_rate === undefined || hourly_rate === undefined) {
        return res.status(400).json({
          success: false,
          message: 'Nama, kode, tarif dasar (base_rate), dan tarif per jam (hourly_rate) wajib diisi.'
        });
      }

      const cleanCode = code.trim().toUpperCase();
      const existing = db.prepare('SELECT id FROM vehicle_types WHERE code = ?').get(cleanCode);
      if (existing) {
        return res.status(400).json({ success: false, message: `Kode kendaraan '${cleanCode}' sudah ada.` });
      }

      const result = db.prepare(`
        INSERT INTO vehicle_types (name, code, base_rate, hourly_rate, daily_max_rate, lost_ticket_penalty, grace_period_mins)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `).run(name, cleanCode, base_rate, hourly_rate, daily_max_rate, lost_ticket_penalty, grace_period_mins);

      logActivity(req.user.id, 'CREATE_TARIFF', `Menambah tarif baru: ${name} (${cleanCode})`, req);

      const created = db.prepare('SELECT * FROM vehicle_types WHERE id = ?').get(result.lastInsertRowid);
      return res.status(201).json({ success: true, message: 'Tarif kendaraan berhasil ditambahkan.', data: created });
    } catch (err) {
      next(err);
    }
  }

  static updateTariff(req, res, next) {
    try {
      const { id } = req.params;
      const { name, base_rate, hourly_rate, daily_max_rate, lost_ticket_penalty, grace_period_mins, is_active } = req.body;

      const tariff = db.prepare('SELECT * FROM vehicle_types WHERE id = ?').get(id);
      if (!tariff) {
        return res.status(404).json({ success: false, message: 'Data tarif tidak ditemukan.' });
      }

      db.prepare(`
        UPDATE vehicle_types
        SET name = COALESCE(?, name),
            base_rate = COALESCE(?, base_rate),
            hourly_rate = COALESCE(?, hourly_rate),
            daily_max_rate = COALESCE(?, daily_max_rate),
            lost_ticket_penalty = COALESCE(?, lost_ticket_penalty),
            grace_period_mins = COALESCE(?, grace_period_mins),
            is_active = COALESCE(?, is_active)
        WHERE id = ?
      `).run(
        name,
        base_rate,
        hourly_rate,
        daily_max_rate,
        lost_ticket_penalty,
        grace_period_mins,
        is_active !== undefined ? (is_active ? 1 : 0) : null,
        id
      );

      logActivity(req.user.id, 'UPDATE_TARIFF', `Memperbarui tarif ID ${id} (${tariff.code})`, req);

      const updated = db.prepare('SELECT * FROM vehicle_types WHERE id = ?').get(id);
      return res.json({ success: true, message: 'Tarif kendaraan berhasil diperbarui.', data: updated });
    } catch (err) {
      next(err);
    }
  }

  // ================== PENGELOLAAN AREA & SLOT PARKIR ==================
  static getAreas(req, res, next) {
    try {
      const areas = db.prepare(`
        SELECT a.*, v.name as vehicle_type_name, (a.total_capacity - a.occupied_slots) as available_slots
        FROM parking_areas a
        JOIN vehicle_types v ON a.vehicle_type_code = v.code
        ORDER BY a.id ASC
      `).all();
      return res.json({ success: true, data: areas });
    } catch (err) {
      next(err);
    }
  }

  static createArea(req, res, next) {
    try {
      const { area_name, vehicle_type_code, total_capacity } = req.body;
      if (!area_name || !vehicle_type_code || !total_capacity) {
        return res.status(400).json({
          success: false,
          message: 'Nama area, kode tipe kendaraan, dan kapasitas total wajib diisi.'
        });
      }

      const cleanCode = vehicle_type_code.trim().toUpperCase();
      const vt = db.prepare('SELECT code FROM vehicle_types WHERE code = ?').get(cleanCode);
      if (!vt) {
        return res.status(400).json({ success: false, message: `Kode tipe kendaraan '${cleanCode}' tidak ditemukan.` });
      }

      const result = db.prepare(`
        INSERT INTO parking_areas (area_name, vehicle_type_code, total_capacity, occupied_slots, status)
        VALUES (?, ?, ?, 0, 'AVAILABLE')
      `).run(area_name, cleanCode, parseInt(total_capacity, 10));

      logActivity(req.user.id, 'CREATE_PARKING_AREA', `Menambah area parkir: ${area_name} kapasitas ${total_capacity}`, req);

      const created = db.prepare('SELECT * FROM parking_areas WHERE id = ?').get(result.lastInsertRowid);
      return res.status(201).json({ success: true, message: 'Area parkir berhasil ditambahkan.', data: created });
    } catch (err) {
      next(err);
    }
  }

  static updateArea(req, res, next) {
    try {
      const { id } = req.params;
      const { area_name, total_capacity, status } = req.body;

      const area = db.prepare('SELECT * FROM parking_areas WHERE id = ?').get(id);
      if (!area) {
        return res.status(404).json({ success: false, message: 'Area parkir tidak ditemukan.' });
      }

      db.prepare(`
        UPDATE parking_areas
        SET area_name = COALESCE(?, area_name),
            total_capacity = COALESCE(?, total_capacity),
            status = COALESCE(?, status)
        WHERE id = ?
      `).run(area_name, total_capacity, status, id);

      logActivity(req.user.id, 'UPDATE_PARKING_AREA', `Memperbarui area parkir ID ${id}`, req);

      const updated = db.prepare('SELECT * FROM parking_areas WHERE id = ?').get(id);
      return res.json({ success: true, message: 'Area parkir berhasil diperbarui.', data: updated });
    } catch (err) {
      next(err);
    }
  }

  // ================== PENGELOLAAN TRANSAKSI & LAPORAN ==================
  static getAllTransactions(req, res, next) {
    try {
      const { startDate, endDate, status, vehicleType, search, page = 1, limit = 20 } = req.query;
      const offset = (Math.max(1, parseInt(page, 10)) - 1) * parseInt(limit, 10);

      let whereClauses = ['1=1'];
      let params = [];

      if (startDate) {
        whereClauses.push('date(t.entry_time) >= date(?)');
        params.push(startDate);
      }
      if (endDate) {
        whereClauses.push('date(t.entry_time) <= date(?)');
        params.push(endDate);
      }
      if (status) {
        whereClauses.push('t.status = ?');
        params.push(status);
      }
      if (vehicleType) {
        whereClauses.push('t.vehicle_type_code = ?');
        params.push(vehicleType.trim().toUpperCase());
      }
      if (search) {
        whereClauses.push('(t.plate_number LIKE ? OR t.ticket_number LIKE ?)');
        params.push(`%${search.trim()}%`, `%${search.trim()}%`);
      }

      const whereSql = `WHERE ${whereClauses.join(' AND ')}`;

      const countRow = db.prepare(`SELECT COUNT(*) as total FROM parking_transactions t ${whereSql}`).get(...params);

      const items = db.prepare(`
        SELECT t.*, v.name as vehicle_type_name, a.area_name,
               u_in.name as entry_operator_name, u_out.name as exit_operator_name
        FROM parking_transactions t
        JOIN vehicle_types v ON t.vehicle_type_id = v.id
        LEFT JOIN parking_areas a ON t.parking_area_id = a.id
        LEFT JOIN users u_in ON t.entry_operator_id = u_in.id
        LEFT JOIN users u_out ON t.exit_operator_id = u_out.id
        ${whereSql}
        ORDER BY t.entry_time DESC
        LIMIT ? OFFSET ?
      `).all(...params, parseInt(limit, 10), offset);

      return res.json({
        success: true,
        data: {
          items,
          pagination: {
            totalItems: countRow.total,
            currentPage: parseInt(page, 10),
            totalPages: Math.ceil(countRow.total / parseInt(limit, 10)),
            limit: parseInt(limit, 10)
          }
        }
      });
    } catch (err) {
      next(err);
    }
  }

  static voidTransaction(req, res, next) {
    try {
      const { id } = req.params;
      const { reason } = req.body;

      const tx = db.prepare('SELECT * FROM parking_transactions WHERE id = ?').get(id);
      if (!tx) {
        return res.status(404).json({ success: false, message: 'Transaksi tidak ditemukan.' });
      }

      db.prepare(`
        UPDATE parking_transactions
        SET status = 'CANCELLED',
            payment_status = 'VOID',
            notes = COALESCE(notes || ' | ', '') || 'Dibatalkan oleh Admin: ' || ?,
            updated_at = datetime('now', 'localtime')
        WHERE id = ?
      `).run(reason || 'Pembatalan manual admin', id);

      // Jika kendaraan masih parked saat dibatalkan, lepaskan slotnya
      if (tx.status === 'PARKED' && tx.parking_area_id) {
        const ParkingService = require('../services/parkingService');
        ParkingService.releaseSlot(tx.parking_area_id);
      }

      logActivity(req.user.id, 'VOID_TRANSACTION', `Membatalkan tiket ${tx.ticket_number} alasan: ${reason}`, req);

      return res.json({ success: true, message: `Transaksi ${tx.ticket_number} berhasil dibatalkan.` });
    } catch (err) {
      next(err);
    }
  }

  static generateReport(req, res, next) {
    try {
      const { startDate, endDate, vehicleType } = req.query;

      let whereClauses = ["t.status = 'COMPLETED'"];
      let params = [];

      if (startDate) {
        whereClauses.push('date(t.exit_time) >= date(?)');
        params.push(startDate);
      }
      if (endDate) {
        whereClauses.push('date(t.exit_time) <= date(?)');
        params.push(endDate);
      }
      if (vehicleType) {
        whereClauses.push('t.vehicle_type_code = ?');
        params.push(vehicleType.trim().toUpperCase());
      }

      const whereSql = `WHERE ${whereClauses.join(' AND ')}`;

      // Ringkasan Finansial & Volume
      const summary = db.prepare(`
        SELECT 
          COUNT(*) as total_vehicles,
          COALESCE(SUM(t.total_cost), 0) as total_revenue,
          COALESCE(SUM(t.penalty_cost), 0) as total_penalty,
          COALESCE(AVG(t.duration_minutes), 0) as avg_duration_minutes
        FROM parking_transactions t
        ${whereSql}
      `).get(...params);

      // Breakdown per Jenis Kendaraan
      const byVehicle = db.prepare(`
        SELECT 
          t.vehicle_type_code,
          v.name as vehicle_type_name,
          COUNT(*) as count,
          COALESCE(SUM(t.total_cost), 0) as revenue
        FROM parking_transactions t
        JOIN vehicle_types v ON t.vehicle_type_id = v.id
        ${whereSql}
        GROUP BY t.vehicle_type_code, v.name
      `).all(...params);

      // Breakdown per Metode Pembayaran
      const byPaymentMethod = db.prepare(`
        SELECT 
          t.payment_method,
          COUNT(*) as count,
          COALESCE(SUM(t.total_cost), 0) as amount
        FROM parking_transactions t
        ${whereSql}
        GROUP BY t.payment_method
      `).all(...params);

      return res.json({
        success: true,
        data: {
          period: {
            startDate: startDate || 'Awal',
            endDate: endDate || 'Sekarang'
          },
          summary: {
            totalVehicles: summary.total_vehicles,
            totalRevenue: summary.total_revenue,
            totalPenalty: summary.total_penalty,
            avgDurationMinutes: Math.round(summary.avg_duration_minutes)
          },
          byVehicle,
          byPaymentMethod
        }
      });
    } catch (err) {
      next(err);
    }
  }

  static getActivityLogs(req, res, next) {
    try {
      const { page = 1, limit = 50 } = req.query;
      const offset = (Math.max(1, parseInt(page, 10)) - 1) * parseInt(limit, 10);

      const count = db.prepare('SELECT COUNT(*) as total FROM activity_logs').get().total;
      const logs = db.prepare(`
        SELECT l.*, u.username, u.name as user_name, u.role
        FROM activity_logs l
        LEFT JOIN users u ON l.user_id = u.id
        ORDER BY l.timestamp DESC
        LIMIT ? OFFSET ?
      `).all(parseInt(limit, 10), offset);

      return res.json({
        success: true,
        data: {
          logs,
          pagination: {
            totalItems: count,
            currentPage: parseInt(page, 10),
            totalPages: Math.ceil(count / parseInt(limit, 10))
          }
        }
      });
    } catch (err) {
      next(err);
    }
  }
}

module.exports = AdminController;
