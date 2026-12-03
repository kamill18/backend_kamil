const db = require('./db');

function initSchema() {
  db.exec(`
    -- Tabel Pengguna (Admin, Petugas, Owner)
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT UNIQUE NOT NULL,
      password TEXT NOT NULL,
      name TEXT NOT NULL,
      role TEXT CHECK(role IN ('admin', 'petugas', 'owner')) NOT NULL,
      phone TEXT,
      is_active INTEGER DEFAULT 1,
      created_at DATETIME DEFAULT (datetime('now', 'localtime')),
      updated_at DATETIME DEFAULT (datetime('now', 'localtime'))
    );

    -- Tabel Jenis Kendaraan & Tarif Parkir
    CREATE TABLE IF NOT EXISTS vehicle_types (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      code TEXT UNIQUE NOT NULL,
      base_rate REAL NOT NULL,
      hourly_rate REAL NOT NULL,
      daily_max_rate REAL DEFAULT 0,
      lost_ticket_penalty REAL NOT NULL DEFAULT 25000,
      grace_period_mins INTEGER NOT NULL DEFAULT 5,
      is_active INTEGER DEFAULT 1,
      created_at DATETIME DEFAULT (datetime('now', 'localtime'))
    );

    -- Tabel Area & Slot Parkir
    CREATE TABLE IF NOT EXISTS parking_areas (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      area_name TEXT NOT NULL UNIQUE,
      vehicle_type_code TEXT NOT NULL,
      total_capacity INTEGER NOT NULL,
      occupied_slots INTEGER DEFAULT 0,
      status TEXT CHECK(status IN ('AVAILABLE', 'FULL', 'MAINTENANCE')) DEFAULT 'AVAILABLE',
      FOREIGN KEY (vehicle_type_code) REFERENCES vehicle_types(code) ON UPDATE CASCADE
    );

    -- Tabel Transaksi Parkir
    CREATE TABLE IF NOT EXISTS parking_transactions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      ticket_number TEXT UNIQUE NOT NULL,
      plate_number TEXT NOT NULL,
      vehicle_type_id INTEGER NOT NULL,
      vehicle_type_code TEXT NOT NULL,
      parking_area_id INTEGER,
      entry_time DATETIME NOT NULL,
      exit_time DATETIME,
      duration_minutes INTEGER DEFAULT 0,
      entry_gate TEXT DEFAULT 'Gate Masuk 1',
      exit_gate TEXT,
      entry_operator_id INTEGER,
      exit_operator_id INTEGER,
      base_cost REAL DEFAULT 0,
      hourly_cost REAL DEFAULT 0,
      penalty_cost REAL DEFAULT 0,
      total_cost REAL DEFAULT 0,
      amount_paid REAL DEFAULT 0,
      change_returned REAL DEFAULT 0,
      payment_method TEXT CHECK(payment_method IN ('CASH', 'QRIS', 'CARD', 'EMONEY', 'NONE')) DEFAULT 'NONE',
      payment_status TEXT CHECK(payment_status IN ('UNPAID', 'PAID', 'LOST_TICKET_PAID', 'VOID')) DEFAULT 'UNPAID',
      status TEXT CHECK(status IN ('PARKED', 'COMPLETED', 'CANCELLED')) DEFAULT 'PARKED',
      notes TEXT,
      created_at DATETIME DEFAULT (datetime('now', 'localtime')),
      updated_at DATETIME DEFAULT (datetime('now', 'localtime')),
      FOREIGN KEY (vehicle_type_id) REFERENCES vehicle_types(id),
      FOREIGN KEY (parking_area_id) REFERENCES parking_areas(id),
      FOREIGN KEY (entry_operator_id) REFERENCES users(id),
      FOREIGN KEY (exit_operator_id) REFERENCES users(id)
    );

    -- Tabel Log Gate Masuk & Keluar
    CREATE TABLE IF NOT EXISTS gate_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      gate_name TEXT NOT NULL,
      direction TEXT CHECK(direction IN ('ENTRY', 'EXIT')) NOT NULL,
      action TEXT CHECK(action IN ('OPEN', 'CLOSE', 'MANUAL_OVERRIDE')) NOT NULL,
      ticket_number TEXT,
      operator_id INTEGER,
      timestamp DATETIME DEFAULT (datetime('now', 'localtime')),
      FOREIGN KEY (operator_id) REFERENCES users(id)
    );

    -- Tabel Log Aktivitas (Audit Trail)
    CREATE TABLE IF NOT EXISTS activity_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER,
      action TEXT NOT NULL,
      details TEXT,
      ip_address TEXT,
      timestamp DATETIME DEFAULT (datetime('now', 'localtime')),
      FOREIGN KEY (user_id) REFERENCES users(id)
    );

    -- Indeks untuk pencarian cepat nomor tiket dan plat nomor
    CREATE INDEX IF NOT EXISTS idx_transactions_ticket ON parking_transactions(ticket_number);
    CREATE INDEX IF NOT EXISTS idx_transactions_plate ON parking_transactions(plate_number);
    CREATE INDEX IF NOT EXISTS idx_transactions_status ON parking_transactions(status);
    CREATE INDEX IF NOT EXISTS idx_transactions_entry_time ON parking_transactions(entry_time);
  `);
}

module.exports = { initSchema };
