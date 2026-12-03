const db = require('../database/db');

class OwnerController {
  /**
   * DASHBOARD UTAMA OWNER:
   * Menampilkan ringkasan pendapatan, okupansi slot terkini, dan metrik aktivitas parkir.
   */
  static getDashboardOverview(req, res, next) {
    try {
      // 1. Pendapatan Hari Ini
      const todayRevenue = db.prepare(`
        SELECT 
          COUNT(*) as vehicles_today,
          COALESCE(SUM(total_cost), 0) as revenue_today
        FROM parking_transactions
        WHERE status = 'COMPLETED' AND date(exit_time) = date('now', 'localtime')
      `).get();

      // 2. Pendapatan Bulan Ini
      const monthRevenue = db.prepare(`
        SELECT 
          COUNT(*) as vehicles_month,
          COALESCE(SUM(total_cost), 0) as revenue_month
        FROM parking_transactions
        WHERE status = 'COMPLETED' AND strftime('%Y-%m', exit_time) = strftime('%Y-%m', 'now', 'localtime')
      `).get();

      // 3. Kendaraan Sedang Parkir Saat Ini (Real-time)
      const currentParked = db.prepare(`
        SELECT COUNT(*) as total_parked FROM parking_transactions WHERE status = 'PARKED'
      `).get().total_parked;

      // 4. Kapasitas Total dan Slot Terpakai Seluruh Area
      const capacityStats = db.prepare(`
        SELECT 
          COALESCE(SUM(total_capacity), 0) as total_capacity,
          COALESCE(SUM(occupied_slots), 0) as occupied_slots
        FROM parking_areas
        WHERE status != 'MAINTENANCE'
      `).get();

      const occupancyPercentage = capacityStats.total_capacity > 0
        ? Math.round((capacityStats.occupied_slots / capacityStats.total_capacity) * 100)
        : 0;

      // 5. Tren 7 Hari Terakhir (Pendapatan & Jumlah Kendaraan)
      const last7DaysTrend = db.prepare(`
        SELECT 
          date(exit_time) as date,
          COUNT(*) as vehicle_count,
          COALESCE(SUM(total_cost), 0) as daily_revenue
        FROM parking_transactions
        WHERE status = 'COMPLETED' AND date(exit_time) >= date('now', 'localtime', '-6 days')
        GROUP BY date(exit_time)
        ORDER BY date(exit_time) ASC
      `).all();

      return res.json({
        success: true,
        data: {
          metrics: {
            currentParkedVehicles: currentParked,
            totalCapacity: capacityStats.total_capacity,
            totalOccupiedSlots: capacityStats.occupied_slots,
            occupancyPercentage: `${occupancyPercentage}%`,
            today: {
              vehicles: todayRevenue.vehicles_today,
              revenue: todayRevenue.revenue_today
            },
            thisMonth: {
              vehicles: monthRevenue.vehicles_month,
              revenue: monthRevenue.revenue_month
            }
          },
          last7DaysTrend
        }
      });
    } catch (err) {
      next(err);
    }
  }

  /**
   * MELIHAT PENDAPATAN & ANALITIK KEUANGAN:
   * Rincian omset berdasarkan rentang tanggal, jenis kendaraan, dan metode bayar
   */
  static getRevenueAnalytics(req, res, next) {
    try {
      const { year = new Date().getFullYear(), month } = req.query;

      let dateFilter = "strftime('%Y', exit_time) = ?";
      let params = [String(year)];

      if (month) {
        dateFilter += " AND strftime('%m', exit_time) = ?";
        params.push(String(month).padStart(2, '0'));
      }

      // Omset per Bulan dalam setahun
      const monthlyBreakdown = db.prepare(`
        SELECT 
          strftime('%Y-%m', exit_time) as period,
          COUNT(*) as total_vehicles,
          COALESCE(SUM(total_cost), 0) as total_revenue,
          COALESCE(SUM(penalty_cost), 0) as total_penalties
        FROM parking_transactions
        WHERE status = 'COMPLETED' AND strftime('%Y', exit_time) = ?
        GROUP BY strftime('%Y-%m', exit_time)
        ORDER BY period ASC
      `).all(String(year));

      // Omset per Jenis Kendaraan
      const revenueByVehicle = db.prepare(`
        SELECT 
          t.vehicle_type_code,
          v.name as vehicle_name,
          COUNT(*) as vehicle_count,
          COALESCE(SUM(t.total_cost), 0) as revenue,
          ROUND(AVG(t.total_cost), 0) as avg_cost_per_vehicle
        FROM parking_transactions t
        JOIN vehicle_types v ON t.vehicle_type_id = v.id
        WHERE t.status = 'COMPLETED' AND ${dateFilter}
        GROUP BY t.vehicle_type_code, v.name
      `).all(...params);

      // Omset per Metode Pembayaran
      const revenueByMethod = db.prepare(`
        SELECT 
          payment_method,
          COUNT(*) as transaction_count,
          COALESCE(SUM(total_cost), 0) as total_amount
        FROM parking_transactions
        WHERE status = 'COMPLETED' AND ${dateFilter}
        GROUP BY payment_method
      `).all(...params);

      return res.json({
        success: true,
        data: {
          filter: { year, month: month || 'all' },
          monthlyBreakdown,
          revenueByVehicle,
          revenueByMethod
        }
      });
    } catch (err) {
      next(err);
    }
  }

  /**
   * MEMANTAU AKTIVITAS PARKIR SECARA REAL-TIME:
   * Menampilkan status okupansi tiap lantai/area, gate log terkini, dan aktivitas parkir terakhir
   */
  static getLiveMonitoring(req, res, next) {
    try {
      // Status semua area parkir
      const areas = db.prepare(`
        SELECT 
          a.id, a.area_name, a.vehicle_type_code, a.total_capacity, a.occupied_slots, a.status,
          (a.total_capacity - a.occupied_slots) as available_slots,
          ROUND((CAST(a.occupied_slots AS REAL) / a.total_capacity) * 100, 1) as occupancy_percentage
        FROM parking_areas a
        ORDER BY a.id ASC
      `).all();

      // Aktivitas Transaksi Terkini (10 kendaraan terakhir yang masuk/keluar)
      const recentActivities = db.prepare(`
        SELECT 
          t.id, t.ticket_number, t.plate_number, t.vehicle_type_code, t.status, 
          t.entry_time, t.exit_time, t.total_cost, a.area_name
        FROM parking_transactions t
        LEFT JOIN parking_areas a ON t.parking_area_id = a.id
        ORDER BY t.updated_at DESC
        LIMIT 10
      `).all();

      // Log Barrier Gate Terkini
      const recentGateLogs = db.prepare(`
        SELECT g.*, u.name as operator_name
        FROM gate_logs g
        LEFT JOIN users u ON g.operator_id = u.id
        ORDER BY g.timestamp DESC
        LIMIT 10
      `).all();

      return res.json({
        success: true,
        data: {
          areas,
          recentActivities,
          recentGateLogs
        }
      });
    } catch (err) {
      next(err);
    }
  }
}

module.exports = OwnerController;
