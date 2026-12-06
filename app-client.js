<!DOCTYPE html>
<html lang="id">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>MedPay RS - Sistem Payroll & Jurnal Umum</title>
    <link rel="stylesheet" href="style.css">
    <!-- Supabase JS SDK via CDN (Cocok untuk GitHub Pages) -->
    <script src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2"></script>
</head>
<body>
    <!-- Halaman Login -->
    <div id="auth-section" class="auth-container">
        <div class="auth-card">
            <h2>🏥 MedPay Hospital System</h2>
            <p>Sistem Penggajian & Jurnal Umum Rumah Sakit</p>
            <form id="login-form">
                <div class="form-group">
                    <label>Email Pegawai</label>
                    <input type="email" id="login-email" required placeholder="nama@rs-sehat.id">
                </div>
                <div class="form-group">
                    <label>Password</label>
                    <input type="password" id="login-password" required placeholder="••••••••">
                </div>
                <button type="submit" class="btn btn-primary w-100">Masuk Sistem</button>
            </form>
            <p id="auth-error" class="error-text"></p>
        </div>
    </div>

    <!-- Dashboard Utama -->
    <div id="app-section" class="hidden">
        <header class="navbar">
            <div class="brand">🏥 <strong>MedPay RS</strong></div>
            <div class="user-info">
                <span id="user-name-display"></span>
                <span id="user-role-badge" class="badge"></span>
                <button id="logout-btn" class="btn btn-outline">Keluar</button>
            </div>
        </header>

        <nav class="tabs">
            <button class="tab-btn active" data-target="tab-payroll">Daftar Payroll</button>
            <button class="tab-btn hr-only hidden" data-target="tab-employees">Data Pegawai (HR)</button>
            <button class="tab-btn finance-only hidden" data-target="tab-journal">General Journal</button>
        </nav>

        <main class="container">
            <!-- TAB 1: PAYROLL (Semua Role sesuai Hak Akses) -->
            <section id="tab-payroll" class="tab-content active">
                <div class="section-header">
                    <h3>Manajemen Penggajian</h3>
                    <button id="btn-open-payroll-modal" class="btn btn-primary hr-only hidden">+ Buat Slip Gaji</button>
                </div>
                <div class="table-responsive">
                    <table>
                        <thead>
                            <tr>
                                <th>Periode</th>
                                <th>Nama Pegawai</th>
                                <th>Departemen</th>
                                <th>Gaji Pokok</th>
                                <th>Tunjangan & Jasa</th>
                                <th>Potongan</th>
                                <th>Gaji Bersih</th>
                                <th>Status</th>
                                <th>Aksi</th>
                            </tr>
                        </thead>
                        <tbody id="payroll-table-body"></tbody>
                    </table>
                </div>
            </section>

            <!-- TAB 2: DATA PEGAWAI (Khusus HR) -->
            <section id="tab-employees" class="tab-content hidden">
                <div class="section-header">
                    <h3>Master Data Pegawai Rumah Sakit</h3>
                </div>
                <div class="table-responsive">
                    <table>
                        <thead>
                            <tr>
                                <th>Nama Lengkap</th>
                                <th>Email</th>
                                <th>Departemen</th>
                                <th>Jabatan</th>
                                <th>Role Sistem</th>
                                <th>Gaji Pokok</th>
                                <th>Aksi</th>
                            </tr>
                        </thead>
                        <tbody id="employee-table-body"></tbody>
                    </table>
                </div>
            </section>

            <!-- TAB 3: GENERAL JOURNAL (HR & Manager) -->
            <section id="tab-journal" class="tab-content hidden">
                <div class="section-header">
                    <h3>General Journal (Jurnal Umum Otomatis)</h3>
                </div>
                <div class="table-responsive">
                    <table>
                        <thead>
                            <tr>
                                <th>Tanggal</th>
                                <th>No. Referensi</th>
                                <th>Kode Akun</th>
                                <th>Nama Akun</th>
                                <th>Keterangan</th>
                                <th class="text-right">Debit (Rp)</th>
                                <th class="text-right">Kredit (Rp)</th>
                            </tr>
                        </thead>
                        <tbody id="journal-table-body"></tbody>
                        <tfoot>
                            <tr class="total-row">
                                <td colspan="5"><strong>TOTAL BALANCE</strong></td>
                                <td id="total-debit" class="text-right">0</td>
                                <td id="total-credit" class="text-right">0</td>
                            </tr>
                        </tfoot>
                    </table>
                </div>
            </section>
        </main>
    </div>

    <!-- Modal Form Create/Edit Payroll (Khusus HR) -->
    <div id="payroll-modal" class="modal hidden">
        <div class="modal-content">
            <h3 id="modal-title">Input Payroll Pegawai</h3>
            <form id="payroll-form">
                <input type="hidden" id="payroll-id">
                <div class="form-group">
                    <label>Pilih Pegawai</label>
                    <select id="payroll-employee" required></select>
                </div>
                <div class="form-group">
                    <label>Periode Bulan</label>
                    <input type="month" id="payroll-period" required>
                </div>
                <div class="form-row">
                    <div class="form-group">
                        <label>Gaji Pokok (Rp)</label>
                        <input type="number" id="payroll-base" required>
                    </div>
                    <div class="form-group">
                        <label>Tunjangan Jaga / Shift (Rp)</label>
                        <input type="number" id="payroll-shift" value="0">
                    </div>
                </div>
                <div class="form-row">
                    <div class="form-group">
                        <label>Jasa Medis / Tindakan (Rp)</label>
                        <input type="number" id="payroll-bonus" value="0">
                    </div>
                    <div class="form-group">
                        <label>Potongan PPh 21 & BPJS (Rp)</label>
                        <input type="number" id="payroll-tax" value="0">
                    </div>
                </div>
                <div class="form-group">
                    <label>Status Pengajuan</label>
                    <select id="payroll-status">
                        <option value="draft">Draft (Simpan Sementara)</option>
                        <option value="pending_approval">Ajukan ke Manager (Pending Approval)</option>
                    </select>
                </div>
                <div class="modal-actions">
                    <button type="button" id="btn-close-modal" class="btn btn-outline">Batal</button>
                    <button type="submit" class="btn btn-primary">Simpan Data</button>
                </div>
            </form>
        </div>
    </div>

    <<script src="app-client.js"></script>
const SUPABASE_URL = 'https://fbpynaiukhlfglyyunvr.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_RNtOPFE-wvRTiNafGAsBJA_2a_wd3PT';
const supabaseClient = supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

</body>
</html>
