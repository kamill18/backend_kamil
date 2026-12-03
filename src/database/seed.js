const bcrypt = require('bcryptjs');
const db = require('./db');
const { initSchema } = require('./schema');

function seedDatabase() {
  initSchema();

  // 1. Seed Roles & Users
  const checkUser = db.prepare('SELECT COUNT(*) as count FROM users').get();
  if (checkUser.count === 0) {
    console.log('Seeding Users...');
    const salt = bcrypt.genSaltSync(10);
    const defaultPasswordHash = bcrypt.hashSync('password123', salt);

    const insertUser = db.prepare(`
      INSERT INTO users (username, password, name, role, phone)
      VALUES (?, ?, ?, ?, ?)
    `);

    insertUser.run('admin', defaultPasswordHash, 'Administrator Parkir', 'admin', '081234567890');
    insertUser.run('petugas1', defaultPasswordHash, 'Petugas Masuk 1', 'petugas', '081234567891');
    insertUser.run('petugas2', defaultPasswordHash, 'Petugas Keluar 1', 'petugas', '081234567892');
    insertUser.run('owner', defaultPasswordHash, 'Bapak Pemilik Parkir', 'owner', '081234567893');

    console.log('Users seeded (admin, petugas1, petugas2, owner with default pass: password123)');
  }

  // 2. Seed Jenis Kendaraan & Tarif
  const checkVehicle = db.prepare('SELECT COUNT(*) as count FROM vehicle_types').get();
  if (checkVehicle.count === 0) {
    console.log('Seeding Vehicle Types & Rates...');
    const insertVehicle = db.prepare(`
      INSERT INTO vehicle_types (name, code, base_rate, hourly_rate, daily_max_rate, lost_ticket_penalty, grace_period_mins)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);

    insertVehicle.run('Motor / Roda Dua', 'MOTOR', 2000, 1000, 15000, 25000, 5);
    insertVehicle.run('Mobil / Roda Empat', 'MOBIL', 5000, 3000, 40000, 50000, 5);
    insertVehicle.run('Truk / Bus / Roda Enam+', 'TRUK', 10000, 5000, 75000, 100000, 5);
    insertVehicle.run('Sepeda', 'SEPEDA', 1000, 500, 5000, 10000, 10);

    console.log('Vehicle types & rates seeded.');
  }

  // 3. Seed Area & Slot Parkir
  const checkArea = db.prepare('SELECT COUNT(*) as count FROM parking_areas').get();
  if (checkArea.count === 0) {
    console.log('Seeding Parking Areas...');
    const insertArea = db.prepare(`
      INSERT INTO parking_areas (area_name, vehicle_type_code, total_capacity, occupied_slots, status)
      VALUES (?, ?, ?, ?, ?)
    `);

    insertArea.run('Area A - Parkir Motor Lt 1', 'MOTOR', 100, 0, 'AVAILABLE');
    insertArea.run('Area B - Parkir Motor Lt 2', 'MOTOR', 80, 0, 'AVAILABLE');
    insertArea.run('Area C - Parkir Mobil Basemen', 'MOBIL', 50, 0, 'AVAILABLE');
    insertArea.run('Area D - Parkir Mobil Outdoor', 'MOBIL', 40, 0, 'AVAILABLE');
    insertArea.run('Area E - Parkir Truk & Bus', 'TRUK', 15, 0, 'AVAILABLE');
    insertArea.run('Area F - Parkir Sepeda', 'SEPEDA', 30, 0, 'AVAILABLE');

    console.log('Parking areas seeded.');
  }

  console.log('Database initialization & seeding completed successfully.');
}

if (require.main === module) {
  seedDatabase();
}

module.exports = { seedDatabase };
