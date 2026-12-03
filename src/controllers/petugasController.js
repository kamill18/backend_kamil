const db = require('../database/db');
const ParkingService = require('../services/parkingService');
const ReceiptService = require('../services/receiptService');
const { logActivity } = require('../middlewares/auditLogger');

class PetugasController {
  /**
   * PROSES MASUK (ENTRY):
   * 1. Petugas mencatat nomor kendaraan (plat) dan jenis kendaraan
   * 2. Sistem generate nomor tiket & alokasikan slot parkir
   * 3. Sistem buka palang pintu masuk
   * 4. Memberikan karcis ke customer
   */
  static recordEntry(req, res, next) {
    try {
      const { plateNumber, vehicleTypeCode, parkingAreaId, entryGate = 'Gate Masuk 1' } = req.body;

      if (!plateNumber || !vehicleTypeCode) {
        return res.status(400).json({
          success: false,
          message: 'Nomor plat kendaraan dan jenis kendaraan wajib diisi.'
        });
      }

      const cleanPlate = plateNumber.trim().toUpperCase();

      // Cek apakah kendaraan ini sudah sedang parkir dan belum keluar
      const existingParked = db.prepare(`
        SELECT ticket_number, plate_number, entry_time 
        FROM parking_transactions 
        WHERE plate_number = ? AND status = 'PARKED'
      `).get(cleanPlate);

      if (existingParked) {
        return res.status(400).json({
          success: false,
          message: `Kendaraan dengan plat ${cleanPlate} sudah tercatat di dalam area parkir dengan tiket: ${existingParked.ticket_number} sejak ${existingParked.entry_time}.`
        });
      }

      // Cek jenis kendaraan
      const vehicleType = db.prepare('SELECT * FROM vehicle_types WHERE code = ? AND is_active = 1').get(vehicleTypeCode);
      if (!vehicleType) {
        return res.status(400).json({
          success: false,
          message: `Jenis kendaraan '${vehicleTypeCode}' tidak ditemukan atau nonaktif.`
        });
      }

      // Alokasi slot parkir
      const slotResult = ParkingService.allocateSlot(vehicleTypeCode, parkingAreaId);
      if (!slotResult.success) {
        return res.status(400).json({
          success: false,
          message: slotResult.message
        });
      }

      const ticketNumber = ParkingService.generateTicketNumber();
      const allocatedAreaId = slotResult.area ? slotResult.area.id : null;
      const allocatedAreaName = slotResult.area ? slotResult.area.name : null;

      // Simpan data kendaraan dan transaksi
      const insertStmt = db.prepare(`
        INSERT INTO parking_transactions (
          ticket_number, plate_number, vehicle_type_id, vehicle_type_code,
          parking_area_id, entry_time, entry_gate, entry_operator_id,
          status, payment_status
        ) VALUES (?, ?, ?, ?, ?, datetime('now', 'localtime'), ?, ?, 'PARKED', 'UNPAID')
      `);

      const result = insertStmt.run(
        ticketNumber,
        cleanPlate,
        vehicleType.id,
        vehicleType.code,
        allocatedAreaId,
        entryGate,
        req.user.id
      );

      // Ambil transaksi yang baru dibuat
      const transaction = db.prepare('SELECT * FROM parking_transactions WHERE id = ?').get(result.lastInsertRowid);

      // Buka gate masuk secara otomatis
      const gateAction = ParkingService.triggerGate(entryGate, 'ENTRY', 'OPEN', ticketNumber, req.user.id);

      // Buat format karcis fisik/thermal
      const thermalTicket = ReceiptService.formatEntryTicket(
        transaction,
        vehicleType,
        allocatedAreaName,
        req.user.name
      );

      logActivity(req.user.id, 'VEHICLE_ENTRY', `Kendaraan ${cleanPlate} masuk. Tiket: ${ticketNumber}`, req);

      return res.status(201).json({
        success: true,
        message: 'Data kendaraan masuk berhasil dicatat. Gate masuk dibuka.',
        data: {
          transaction,
          vehicleType: {
            id: vehicleType.id,
            name: vehicleType.name,
            code: vehicleType.code,
            baseRate: vehicleType.base_rate,
            hourlyRate: vehicleType.hourly_rate
          },
          slotInfo: slotResult.area,
          gate: gateAction,
          thermalTicket
        }
      });
    } catch (err) {
      next(err);
    }
  }

  /**
   * PROSES KELUAR TAHAP 1 (CHECK TICKET & BIAYA):
   * 1. Petugas menerima karcis dari customer (input nomor tiket atau plat)
   * 2. Sistem mencari data kendaraan
   * 3. Sistem menghitung durasi dan biaya parkir
   * 4. Memberitahukan biaya ke customer
   */
  static checkTicket(req, res, next) {
    try {
      const { ticketNumber, plateNumber, isLostTicket = false } = req.body;

      if (!ticketNumber && !plateNumber) {
        return res.status(400).json({
          success: false,
          message: 'Nomor karcis atau nomor plat kendaraan wajib disertakan.'
        });
      }

      let query = `
        SELECT t.*, v.name as vehicle_type_name, v.base_rate, v.hourly_rate, 
               v.daily_max_rate, v.lost_ticket_penalty, v.grace_period_mins,
               a.area_name
        FROM parking_transactions t
        JOIN vehicle_types v ON t.vehicle_type_id = v.id
        LEFT JOIN parking_areas a ON t.parking_area_id = a.id
        WHERE t.status = 'PARKED'
      `;
      let params = [];

      if (ticketNumber) {
        query += ' AND t.ticket_number = ?';
        params.push(ticketNumber.trim());
      } else {
        query += ' AND t.plate_number = ?';
        params.push(plateNumber.trim().toUpperCase());
      }

      const transaction = db.prepare(query).get(...params);

      if (!transaction) {
        return res.status(404).json({
          success: false,
          message: 'Data kendaraan aktif tidak ditemukan. Pastikan nomor tiket/plat benar dan kendaraan belum keluar.'
        });
      }

      const vehicleType = {
        base_rate: transaction.base_rate,
        hourly_rate: transaction.hourly_rate,
        daily_max_rate: transaction.daily_max_rate,
        lost_ticket_penalty: transaction.lost_ticket_penalty,
        grace_period_mins: transaction.grace_period_mins
      };

      const feeCalc = ParkingService.calculateParkingFee(
        vehicleType,
        transaction.entry_time,
        null,
        Boolean(isLostTicket)
      );

      return res.json({
        success: true,
        message: 'Data kendaraan ditemukan. Biaya parkir berhasil dihitung.',
        data: {
          ticketNumber: transaction.ticket_number,
          plateNumber: transaction.plate_number,
          vehicleTypeName: transaction.vehicle_type_name,
          areaName: transaction.area_name,
          entryTime: transaction.entry_time,
          currentTime: new Date().toISOString(),
          duration: feeCalc.durationFormatted,
          durationMinutes: feeCalc.durationMinutes,
          billing: {
            baseCost: feeCalc.baseCost,
            hourlyCost: feeCalc.hourlyCost,
            penaltyCost: feeCalc.penaltyCost,
            totalCost: feeCalc.totalCost,
            isGracePeriod: feeCalc.isGracePeriod,
            isLostTicket: Boolean(isLostTicket)
          }
        }
      });
    } catch (err) {
      next(err);
    }
  }

  /**
   * PROSES KELUAR TAHAP 2 (KONFIRMASI PEMBAYARAN & GATE OUT):
   * 1. Customer melakukan pembayaran
   * 2. Petugas mengonfirmasi pembayaran
   * 3. Sistem menyimpan transaksi keluar
   * 4. Sistem mengupdate slot parkir menjadi kosong kembali
   * 5. Sistem membuka gate keluar
   */
  static confirmPayment(req, res, next) {
    try {
      const {
        ticketNumber,
        paymentMethod = 'CASH',
        amountPaid,
        isLostTicket = false,
        exitGate = 'Gate Keluar 1',
        notes = ''
      } = req.body;

      if (!ticketNumber) {
        return res.status(400).json({
          success: false,
          message: 'Nomor karcis wajib diisi.'
        });
      }

      const validMethods = ['CASH', 'QRIS', 'CARD', 'EMONEY'];
      if (!validMethods.includes(paymentMethod)) {
        return res.status(400).json({
          success: false,
          message: `Metode pembayaran tidak valid. Pilihan: ${validMethods.join(', ')}`
        });
      }

      const transaction = db.prepare(`
        SELECT t.*, v.name as vehicle_type_name, v.base_rate, v.hourly_rate, 
               v.daily_max_rate, v.lost_ticket_penalty, v.grace_period_mins
        FROM parking_transactions t
        JOIN vehicle_types v ON t.vehicle_type_id = v.id
        WHERE t.ticket_number = ? AND t.status = 'PARKED'
      `).get(ticketNumber.trim());

      if (!transaction) {
        return res.status(404).json({
          success: false,
          message: 'Transaksi parkir aktif tidak ditemukan atau sudah diselesaikan.'
        });
      }

      const vehicleType = {
        name: transaction.vehicle_type_name,
        base_rate: transaction.base_rate,
        hourly_rate: transaction.hourly_rate,
        daily_max_rate: transaction.daily_max_rate,
        lost_ticket_penalty: transaction.lost_ticket_penalty,
        grace_period_mins: transaction.grace_period_mins
      };

      const now = new Date();
      const exitTimeStr = now.toISOString().replace('T', ' ').substring(0, 19);

      const feeCalc = ParkingService.calculateParkingFee(
        vehicleType,
        transaction.entry_time,
        exitTimeStr,
        Boolean(isLostTicket)
      );

      const paid = Number(amountPaid !== undefined ? amountPaid : feeCalc.totalCost);

      if (paid < feeCalc.totalCost) {
        return res.status(400).json({
          success: false,
          message: `Jumlah bayar (Rp ${paid.toLocaleString('id-ID')}) kurang dari total tagihan (Rp ${feeCalc.totalCost.toLocaleString('id-ID')}).`
        });
      }

      const changeReturned = paid - feeCalc.totalCost;
      const paymentStatus = isLostTicket ? 'LOST_TICKET_PAID' : 'PAID';

      // Update transaksi menjadi selesai
      db.prepare(`
        UPDATE parking_transactions
        SET exit_time = ?,
            duration_minutes = ?,
            exit_gate = ?,
            exit_operator_id = ?,
            base_cost = ?,
            hourly_cost = ?,
            penalty_cost = ?,
            total_cost = ?,
            amount_paid = ?,
            change_returned = ?,
            payment_method = ?,
            payment_status = ?,
            status = 'COMPLETED',
            notes = ?,
            updated_at = datetime('now', 'localtime')
        WHERE id = ?
      `).run(
        exitTimeStr,
        feeCalc.durationMinutes,
        exitGate,
        req.user.id,
        feeCalc.baseCost,
        feeCalc.hourlyCost,
        feeCalc.penaltyCost,
        feeCalc.totalCost,
        paid,
        changeReturned,
        paymentMethod,
        paymentStatus,
        notes,
        transaction.id
      );

      // Ambil transaksi yang telah diperbarui
      const updatedTx = db.prepare('SELECT * FROM parking_transactions WHERE id = ?').get(transaction.id);

      // 4. Update slot parkir menjadi kosong kembali
      const updatedSlot = ParkingService.releaseSlot(transaction.parking_area_id);

      // 5. Buka gate keluar
      const gateAction = ParkingService.triggerGate(exitGate, 'EXIT', 'OPEN', ticketNumber, req.user.id);

      // Cetak Struk Pembayaran
      const thermalReceipt = ReceiptService.formatExitReceipt(
        updatedTx,
        vehicleType,
        req.user.name
      );

      logActivity(
        req.user.id,
        'VEHICLE_EXIT',
        `Kendaraan ${transaction.plate_number} keluar. Total bayar: Rp ${feeCalc.totalCost} via ${paymentMethod}`,
        req
      );

      return res.json({
        success: true,
        message: 'Pembayaran berhasil dikonfirmasi. Gate keluar dibuka.',
        data: {
          transaction: updatedTx,
          payment: {
            totalCost: feeCalc.totalCost,
            amountPaid: paid,
            changeReturned,
            paymentMethod,
            paymentStatus
          },
          slotInfo: updatedSlot,
          gate: gateAction,
          thermalReceipt
        }
      });
    } catch (err) {
      next(err);
    }
  }

  /**
   * Lihat daftar kendaraan yang saat ini sedang parkir (aktif)
   */
  static getActiveParked(req, res, next) {
    try {
      const { search, vehicleType, page = 1, limit = 20 } = req.query;
      const offset = (Math.max(1, parseInt(page, 10)) - 1) * parseInt(limit, 10);

      let whereClauses = ["t.status = 'PARKED'"];
      let params = [];

      if (search) {
        whereClauses.push('(t.plate_number LIKE ? OR t.ticket_number LIKE ?)');
        params.push(`%${search.trim()}%`, `%${search.trim()}%`);
      }

      if (vehicleType) {
        whereClauses.push('t.vehicle_type_code = ?');
        params.push(vehicleType.trim().toUpperCase());
      }

      const whereSql = `WHERE ${whereClauses.join(' AND ')}`;

      const countRow = db.prepare(`
        SELECT COUNT(*) as total 
        FROM parking_transactions t 
        ${whereSql}
      `).get(...params);

      const items = db.prepare(`
        SELECT t.*, v.name as vehicle_type_name, a.area_name, u.name as entry_operator_name
        FROM parking_transactions t
        JOIN vehicle_types v ON t.vehicle_type_id = v.id
        LEFT JOIN parking_areas a ON t.parking_area_id = a.id
        LEFT JOIN users u ON t.entry_operator_id = u.id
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

  /**
   * Kontrol manual gate masuk / keluar oleh petugas
   */
  static controlGate(req, res, next) {
    try {
      const { gateName = 'Gate Masuk 1', direction = 'ENTRY', action = 'OPEN' } = req.body;
      const gateAction = ParkingService.triggerGate(gateName, direction, action, null, req.user.id);

      logActivity(req.user.id, 'MANUAL_GATE_CONTROL', `Petugas melakukan aksi ${action} pada ${gateName}`, req);

      return res.json({
        success: true,
        message: `Perintah kontrol gate berhasil dikirim: ${action} ${gateName}`,
        data: gateAction
      });
    } catch (err) {
      next(err);
    }
  }
}

module.exports = PetugasController;
