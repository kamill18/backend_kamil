class ReceiptService {
  /**
   * Menghasilkan teks karcis masuk untuk dicetak (format thermal 58mm)
   */
  static formatEntryTicket(transaction, vehicleType, areaName, operatorName) {
    const divider = '================================';
    const subDivider = '--------------------------------';
    return `
${divider}
        SISTEM PARKIR ELEKTRONIK
             KARCIS MASUK
${divider}
No. Tiket    : ${transaction.ticket_number}
No. Polisi   : ${transaction.plate_number}
Jenis        : ${vehicleType.name}
Area Parkir  : ${areaName || '-'}
Waktu Masuk  : ${transaction.entry_time}
Gate Masuk   : ${transaction.entry_gate || 'Gate 1'}
Petugas      : ${operatorName || 'Petugas'}
${subDivider}
Tarif Masuk  : Rp ${Number(vehicleType.base_rate).toLocaleString('id-ID')}
Tarif /Jam   : Rp ${Number(vehicleType.hourly_rate).toLocaleString('id-ID')}
${subDivider}
  * Simpan karcis ini dengan baik *
  * Karcis hilang dikenakan denda *
  * Terima Kasih atas Kunjungan Anda *
${divider}
`.trim();
  }

  /**
   * Menghasilkan struk pembayaran keluar parkir (format thermal 58mm)
   */
  static formatExitReceipt(transaction, vehicleType, operatorName) {
    const divider = '================================';
    const subDivider = '--------------------------------';
    return `
${divider}
        STRUK PEMBAYARAN PARKIR
${divider}
No. Tiket    : ${transaction.ticket_number}
No. Polisi   : ${transaction.plate_number}
Jenis        : ${vehicleType.name}
Petugas      : ${operatorName || 'Petugas'}
Gate Keluar  : ${transaction.exit_gate || 'Gate Keluar 1'}
${subDivider}
Waktu Masuk  : ${transaction.entry_time}
Waktu Keluar : ${transaction.exit_time}
Durasi       : ${transaction.duration_minutes} menit (${Math.ceil(transaction.duration_minutes / 60)} jam)
${subDivider}
Tarif Dasar  : Rp ${Number(transaction.base_cost).toLocaleString('id-ID')}
Tarif Waktu  : Rp ${Number(transaction.hourly_cost).toLocaleString('id-ID')}
Denda Hilang : Rp ${Number(transaction.penalty_cost || 0).toLocaleString('id-ID')}
${subDivider}
TOTAL BIAYA  : Rp ${Number(transaction.total_cost).toLocaleString('id-ID')}
Jumlah Bayar : Rp ${Number(transaction.amount_paid).toLocaleString('id-ID')}
Kembalian    : Rp ${Number(transaction.change_returned).toLocaleString('id-ID')}
Metode Bayar : ${transaction.payment_method}
Status Bayar : LUNAS (${transaction.payment_status})
${divider}
        TERIMA KASIH & HATI-HATI
            DI JALAN KEMBALI
${divider}
`.trim();
  }
}

module.exports = ReceiptService;
