const db = require('../database/db');
const ParkingService = require('../services/parkingService');

class PublicController {
  /**
   * Cek ketersediaan slot parkir secara publik (untuk papan display LED depan / aplikasi customer)
   */
  static getLiveSlots(req, res, next) {
    try {
      const areas = db.prepare(`
        SELECT 
          a.id, a.area_name, a.vehicle_type_code, v.name as vehicle_type_name,
          a.total_capacity, a.occupied_slots,
          (a.total_capacity - a.occupied_slots) as available_slots,
          a.status
        FROM parking_areas a
        JOIN vehicle_types v ON a.vehicle_type_code = v.code
        WHERE a.status != 'MAINTENANCE'
        ORDER BY a.vehicle_type_code ASC, a.id ASC
      `).all();

      // Agregasi slot kosong per tipe kendaraan
      const summaryByVehicleType = db.prepare(`
        SELECT 
          v.code as vehicle_type_code,
          v.name as vehicle_type_name,
          SUM(a.total_capacity) as total_capacity,
          SUM(a.occupied_slots) as total_occupied,
          (SUM(a.total_capacity) - SUM(a.occupied_slots)) as total_available
        FROM parking_areas a
        JOIN vehicle_types v ON a.vehicle_type_code = v.code
        WHERE a.status != 'MAINTENANCE'
        GROUP BY v.code, v.name
      `).all();

      return res.json({
        success: true,
        data: {
          summary: summaryByVehicleType,
          areas
        }
      });
    } catch (err) {
      next(err);
    }
  }

  /**
   * Cek tarif parkir yang berlaku
   */
  static getTariffs(req, res, next) {
    try {
      const tariffs = db.prepare(`
        SELECT id, name, code, base_rate, hourly_rate, daily_max_rate, lost_ticket_penalty, grace_period_mins
        FROM vehicle_types
        WHERE is_active = 1
        ORDER BY base_rate ASC
      `).all();

      return res.json({
        success: true,
        data: tariffs
      });
    } catch (err) {
      next(err);
    }
  }

  /**
   * Customer scan barcode / input nomor tiket untuk cek estimasi biaya sebelum ke kasir
   */
  static checkTicket(req, res, next) {
    try {
      const { ticketNumber } = req.params;

      const transaction = db.prepare(`
        SELECT t.*, v.name as vehicle_type_name, v.base_rate, v.hourly_rate, 
               v.daily_max_rate, v.lost_ticket_penalty, v.grace_period_mins,
               a.area_name
        FROM parking_transactions t
        JOIN vehicle_types v ON t.vehicle_type_id = v.id
        LEFT JOIN parking_areas a ON t.parking_area_id = a.id
        WHERE t.ticket_number = ?
      `).get(ticketNumber.trim());

      if (!transaction) {
        return res.status(404).json({
          success: false,
          message: 'Nomor karcis tidak ditemukan.'
        });
      }

      if (transaction.status === 'COMPLETED') {
        return res.json({
          success: true,
          message: 'Karcis ini telah diselesaikan/dibayar.',
          data: {
            ticketNumber: transaction.ticket_number,
            plateNumber: transaction.plate_number,
            status: transaction.status,
            entryTime: transaction.entry_time,
            exitTime: transaction.exit_time,
            durationMinutes: transaction.duration_minutes,
            totalCost: transaction.total_cost,
            paymentMethod: transaction.payment_method,
            paymentStatus: transaction.payment_status
          }
        });
      }

      const vehicleType = {
        base_rate: transaction.base_rate,
        hourly_rate: transaction.hourly_rate,
        daily_max_rate: transaction.daily_max_rate,
        lost_ticket_penalty: transaction.lost_ticket_penalty,
        grace_period_mins: transaction.grace_period_mins
      };

      const feeCalc = ParkingService.calculateParkingFee(vehicleType, transaction.entry_time);

      return res.json({
        success: true,
        message: 'Informasi karcis ditemukan.',
        data: {
          ticketNumber: transaction.ticket_number,
          plateNumber: transaction.plate_number,
          vehicleTypeName: transaction.vehicle_type_name,
          areaName: transaction.area_name,
          entryTime: transaction.entry_time,
          currentTime: new Date().toISOString(),
          durationFormatted: feeCalc.durationFormatted,
          durationMinutes: feeCalc.durationMinutes,
          estimatedCost: feeCalc.totalCost,
          breakdown: {
            baseCost: feeCalc.baseCost,
            hourlyCost: feeCalc.hourlyCost,
            isGracePeriod: feeCalc.isGracePeriod
          }
        }
      });
    } catch (err) {
      next(err);
    }
  }
}

module.exports = PublicController;
