const assert = require('assert');
const http = require('http');

// Set test environment
process.env.NODE_ENV = 'test';
process.env.DB_PATH = './data/test_parking.db';

const app = require('../src/server');

let server;
let baseUrl;

function request(method, path, body = null, headers = {}) {
  return new Promise((resolve, reject) => {
    const url = new URL(path, baseUrl);
    const reqOptions = {
      method,
      hostname: url.hostname,
      port: url.port,
      path: url.pathname + url.search,
      headers: {
        'Content-Type': 'application/json',
        ...headers
      }
    };

    const req = http.request(reqOptions, (res) => {
      let data = '';
      res.on('data', (chunk) => (data += chunk));
      res.on('end', () => {
        let parsed = data;
        try {
          parsed = JSON.parse(data);
        } catch (e) {}
        resolve({
          status: res.statusCode,
          headers: res.headers,
          body: parsed
        });
      });
    });

    req.on('error', reject);
    if (body) {
      req.write(typeof body === 'object' ? JSON.stringify(body) : body);
    }
    req.end();
  });
}

async function runTests() {
  console.log('--- Memulai Pengujian Otomatis Backend Parkir ---');

  await new Promise((resolve) => {
    server = app.listen(0, () => {
      const port = server.address().port;
      baseUrl = `http://127.0.0.1:${port}`;
      console.log(`Test Server aktif di ${baseUrl}`);
      resolve();
    });
  });

  try {
    // 1. Health Check
    console.log('\n[TEST 1] GET /api/health');
    const healthRes = await request('GET', '/api/health');
    assert.strictEqual(healthRes.status, 200);
    assert.strictEqual(healthRes.body.status, 'OK');
    console.log('✓ Health check berhasil');

    // 2. Public Slots
    console.log('\n[TEST 2] GET /api/public/slots');
    const slotRes = await request('GET', '/api/public/slots');
    assert.strictEqual(slotRes.status, 200);
    assert(slotRes.body.data.areas.length > 0);
    console.log(`✓ Ketersediaan slot publik berhasil diambil (${slotRes.body.data.areas.length} area)`);

    // 3. Login Petugas
    console.log('\n[TEST 3] POST /api/auth/login (Sebagai Petugas)');
    const loginPetugas = await request('POST', '/api/auth/login', {
      username: 'petugas1',
      password: 'password123'
    });
    assert.strictEqual(loginPetugas.status, 200);
    assert(loginPetugas.body.data.token);
    const petugasToken = loginPetugas.body.data.token;
    console.log('✓ Login petugas berhasil');

    // 4. Login Admin
    console.log('\n[TEST 4] POST /api/auth/login (Sebagai Admin)');
    const loginAdmin = await request('POST', '/api/auth/login', {
      username: 'admin',
      password: 'password123'
    });
    assert.strictEqual(loginAdmin.status, 200);
    const adminToken = loginAdmin.body.data.token;
    console.log('✓ Login admin berhasil');

    // 5. Login Owner
    console.log('\n[TEST 5] POST /api/auth/login (Sebagai Owner)');
    const loginOwner = await request('POST', '/api/auth/login', {
      username: 'owner',
      password: 'password123'
    });
    assert.strictEqual(loginOwner.status, 200);
    const ownerToken = loginOwner.body.data.token;
    console.log('✓ Login owner berhasil');

    // 6. Alur Masuk (Activity Diagram: Customer datang -> Petugas catat plat -> Sistem alokasi slot & buka gate)
    console.log('\n[TEST 6] POST /api/petugas/entry (Catat Kendaraan Masuk)');
    const testPlate = 'B 8899 TUK';
    const entryRes = await request(
      'POST',
      '/api/petugas/entry',
      {
        plateNumber: testPlate,
        vehicleTypeCode: 'MOBIL',
        entryGate: 'Gate Masuk Timur'
      },
      { Authorization: `Bearer ${petugasToken}` }
    );

    assert.strictEqual(entryRes.status, 201);
    assert(entryRes.body.data.transaction.ticket_number);
    assert.strictEqual(entryRes.body.data.gate.status, 'OPENED');
    assert(entryRes.body.data.thermalTicket.includes(testPlate));
    const ticketNumber = entryRes.body.data.transaction.ticket_number;
    console.log(`✓ Kendaraan berhasil masuk. Tiket: ${ticketNumber}, Gate dibuka`);

    // 7. Cek Duplikasi Masuk (Kendaraan yang sama belum keluar)
    console.log('\n[TEST 7] POST /api/petugas/entry (Validasi Plat Kembar Aktif)');
    const duplicateRes = await request(
      'POST',
      '/api/petugas/entry',
      {
        plateNumber: testPlate,
        vehicleTypeCode: 'MOBIL'
      },
      { Authorization: `Bearer ${petugasToken}` }
    );
    assert.strictEqual(duplicateRes.status, 400);
    console.log('✓ Validasi plat ganda berhasil dicegah');

    // 8. Cek Karcis & Hitung Biaya oleh Petugas (Activity Diagram: Petugas periksa karcis -> Sistem cari data & hitung biaya)
    console.log('\n[TEST 8] POST /api/petugas/check-ticket (Periksa Tiket & Hitung Biaya)');
    const checkRes = await request(
      'POST',
      '/api/petugas/check-ticket',
      { ticketNumber },
      { Authorization: `Bearer ${petugasToken}` }
    );
    assert.strictEqual(checkRes.status, 200);
    assert.strictEqual(checkRes.body.data.ticketNumber, ticketNumber);
    assert(checkRes.body.data.billing.totalCost !== undefined);
    console.log(`✓ Karcis valid. Total biaya terhitung: Rp ${checkRes.body.data.billing.totalCost}`);

    // 9. Customer Cek Tiket Mandiri (Public)
    console.log('\n[TEST 9] GET /api/public/ticket/:ticketNumber');
    const pubTicket = await request('GET', `/api/public/ticket/${ticketNumber}`);
    assert.strictEqual(pubTicket.status, 200);
    assert.strictEqual(pubTicket.body.data.plateNumber, testPlate);
    console.log('✓ Cek status karcis publik berhasil');

    // 10. Konfirmasi Pembayaran & Keluar (Activity Diagram: Customer bayar -> Petugas konfirmasi -> Sistem update slot -> Gate keluar buka)
    console.log('\n[TEST 10] POST /api/petugas/confirm-payment (Bayar & Buka Gate Keluar)');
    const payRes = await request(
      'POST',
      '/api/petugas/confirm-payment',
      {
        ticketNumber,
        paymentMethod: 'QRIS',
        amountPaid: checkRes.body.data.billing.totalCost,
        exitGate: 'Gate Keluar Barat'
      },
      { Authorization: `Bearer ${petugasToken}` }
    );
    assert.strictEqual(payRes.status, 200);
    assert.strictEqual(payRes.body.data.transaction.status, 'COMPLETED');
    assert.strictEqual(payRes.body.data.gate.status, 'OPENED');
    assert(payRes.body.data.thermalReceipt.includes('STRUK PEMBAYARAN'));
    console.log('✓ Pembayaran berhasil dikonfirmasi. Slot dikosongkan & Gate Keluar dibuka');

    // 11. Owner Dashboard Overview
    console.log('\n[TEST 11] GET /api/owner/overview (Dashboard Owner)');
    const ownerRes = await request('GET', '/api/owner/overview', null, {
      Authorization: `Bearer ${ownerToken}`
    });
    assert.strictEqual(ownerRes.status, 200);
    assert(ownerRes.body.data.metrics.today.vehicles >= 1);
    console.log(`✓ Dashboard Owner berhasil memuat metrik omset hari ini: Rp ${ownerRes.body.data.metrics.today.revenue}`);

    // 12. Admin CRUD Tarif & Laporan
    console.log('\n[TEST 12] GET /api/admin/report (Laporan Transaksi Admin)');
    const adminReport = await request('GET', '/api/admin/report', null, {
      Authorization: `Bearer ${adminToken}`
    });
    assert.strictEqual(adminReport.status, 200);
    assert(adminReport.body.data.summary.totalVehicles >= 1);
    console.log('✓ Laporan admin berhasil di-generate');

    console.log('\n=========================================');
    console.log('🎉 SEMUA 12 TEST SUITE LULUS 100%! 🎉');
    console.log('Backend Sistem Parkir berfungsi sempurna!');
    console.log('=========================================\n');
  } catch (err) {
    console.error('Test gagal:', err);
    process.exitCode = 1;
  } finally {
    server.close();
  }
}

runTests();
