const db = require('../database/db');
const config = require('../config');

class ParkingService {
  /**
   * Menghasilkan nomor karcis unik: PKR-YYYYMMDD-HHMMSS-RAND
   */
  static generateTicketNumber() {
    const now = new Date();
    const yyyy = now.getFullYear();
    const mm = String(now.getMonth() + 1).padStart(2, '0');
    const dd = String(now.getDate()).padStart(2, '0');
    const hh = String(now.getHours()).padStart(2, '0');
    const min = String(now.getMinutes()).padStart(2, '0');
    const ss = String(now.getSeconds()).padStart(2, '0');
    const rand = Math.floor(1000 + Math.random() * 9000);
    return `PKR-${yyyy}${mm}${dd}-${hh}${min}${ss}-${rand}`;
  }

  /**
   * Menghitung durasi dan biaya parkir berdasarkan jenis kendaraan dan waktu
   */
  static calculateParkingFee(vehicleType, entryTimeStr, exitTimeStr = null, isLostTicket = false) {
    const entry = new Date(entryTimeStr);
    const exit = exitTimeStr ? new Date(exitTimeStr) : new Date();

    const diffMs = Math.max(0, exit.getTime() - entry.getTime());
    const durationMinutes = Math.max(1, Math.ceil(diffMs / (1000 * 60)));
    const totalHours = Math.ceil(durationMinutes / 60);

    let baseCost = 0;
    let hourlyCost = 0;
    let penaltyCost = isLostTicket ? (vehicleType.lost_ticket_penalty || 25000) : 0;
    let totalCost = 0;

    // Grace period check (misal < 5 menit drop-off bebas biaya dasar)
    if (durationMinutes <= vehicleType.grace_period_mins && !isLostTicket) {
      baseCost = 0;
      hourlyCost = 0;
      totalCost = 0;
    } else {
      baseCost = vehicleType.base_rate;
      const additionalHours = Math.max(0, totalHours - 1);
      hourlyCost = additionalHours * vehicleType.hourly_rate;

      let subtotal = baseCost + hourlyCost;

      // Cek apakah ada batasan tarif harian maksimal
      if (vehicleType.daily_max_rate && vehicleType.daily_max_rate > 0) {
        const days = Math.ceil(durationMinutes / 1440);
        const maxAllowed = days * vehicleType.daily_max_rate;
        if (subtotal > maxAllowed) {
          subtotal = maxAllowed;
        }
      }

      totalCost = subtotal + penaltyCost;
    }

    return {
      durationMinutes,
      durationFormatted: this.formatDuration(durationMinutes),
      totalHours,
      baseCost,
      hourlyCost,
      penaltyCost,
      totalCost,
      isGracePeriod: durationMinutes <= vehicleType.grace_period_mins && !isLostTicket
    };
  }

  static formatDuration(minutes) {
    const hours = Math.floor(minutes / 60);
    const mins = minutes % 60;
    if (hours === 0) return `${mins} menit`;
    return `${hours} jam ${mins} menit`;
  }

  /**
   * Mengalokasikan slot parkir (mengurangi slot kosong / menambah occupied)
   */
  static allocateSlot(vehicleTypeCode, preferredAreaId = null) {
    let area = null;
    if (preferredAreaId) {
      area = db.prepare('SELECT * FROM parking_areas WHERE id = ?').get(preferredAreaId);
    }

    if (!area) {
      // Cari area yang cocok dan masih ada kapasitas
      area = db.prepare(`
        SELECT * FROM parking_areas 
        WHERE vehicle_type_code = ? AND status != 'MAINTENANCE' AND occupied_slots < total_capacity
        ORDER BY (total_capacity - occupied_slots) DESC
        LIMIT 1
      `).get(vehicleTypeCode);
    }

    if (!area) {
      // Jika semua area penuh atau belum diatur
      return { success: false, message: `Kapasitas parkir untuk ${vehicleTypeCode} sudah penuh!`, area: null };
    }

    const newOccupied = area.occupied_slots + 1;
    const newStatus = newOccupied >= area.total_capacity ? 'FULL' : 'AVAILABLE';

    db.prepare(`
      UPDATE parking_areas
      SET occupied_slots = ?, status = ?
      WHERE id = ?
    `).run(newOccupied, newStatus, area.id);

    return {
      success: true,
      area: {
        id: area.id,
        name: area.area_name,
        availableSlots: area.total_capacity - newOccupied,
        totalCapacity: area.total_capacity,
        status: newStatus
      }
    };
  }

  /**
   * Memperbarui slot parkir saat kendaraan keluar (menambah slot kosong)
   */
  static releaseSlot(areaId) {
    if (!areaId) return;

    const area = db.prepare('SELECT * FROM parking_areas WHERE id = ?').get(areaId);
    if (!area) return;

    const newOccupied = Math.max(0, area.occupied_slots - 1);
    const newStatus = area.status === 'MAINTENANCE' ? 'MAINTENANCE' : 'AVAILABLE';

    db.prepare(`
      UPDATE parking_areas
      SET occupied_slots = ?, status = ?
      WHERE id = ?
    `).run(newOccupied, newStatus, area.id);

    return {
      id: area.id,
      name: area.area_name,
      availableSlots: area.total_capacity - newOccupied,
      totalCapacity: area.total_capacity,
      status: newStatus
    };
  }

  /**
   * Simulasi buka dan tutup Barrier Gate otomatis
   */
  static triggerGate(gateName, direction, action, ticketNumber = null, operatorId = null) {
    db.prepare(`
      INSERT INTO gate_logs (gate_name, direction, action, ticket_number, operator_id)
      VALUES (?, ?, ?, ?, ?)
    `).run(gateName, direction, action, ticketNumber, operatorId);

    return {
      gate: gateName,
      direction,
      status: action === 'OPEN' ? 'OPENED' : 'CLOSED',
      message: `Palang ${gateName} berhasil di-${action === 'OPEN' ? 'buka' : 'tutup'}.`,
      autoCloseDelaySeconds: config.defaultGateTimeoutSec,
      timestamp: new Date().toISOString()
    };
  }
}

module.exports = ParkingService;
