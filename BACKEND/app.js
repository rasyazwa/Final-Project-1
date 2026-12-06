// Ganti dengan URL dan Anon Key proyek Supabase Anda
const SUPABASE_URL = 'https://fbpynaiukhlfglyyunvr.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_RNtOPFE-wvRTiNafGAsBJA_2a_wd3PT';
const supabaseClient = supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

const state = {
    user: null,
    profile: null,
    employees: [],
    payrolls: [],
    journals: []
};

const TAB_META = {
    'tab-payroll': {
        title: 'Payroll & Slip Gaji',
        subtitle: 'Kelola siklus penggajian, tunjangan medis, dan status persetujuan.'
    },
    'tab-employees': {
        title: 'Data Pegawai',
        subtitle: 'Atur gaji pokok, departemen, dan peran pegawai rumah sakit.'
    },
    'tab-journal': {
        title: 'General Journal',
        subtitle: 'Jurnal akuntansi otomatis dari payroll yang telah disetujui Manager.'
    }
};

function formatIDR(amount) {
    return new Intl.NumberFormat('id-ID', {
        style: 'currency',
        currency: 'IDR',
        maximumFractionDigits: 0
    }).format(Number(amount || 0));
}

function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text ?? '';
    return div.innerHTML;
}

function showToast(message, type = 'info') {
    const container = document.getElementById('toast-container');
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    el.textContent = message;
    container.appendChild(el);
    setTimeout(() => el.remove(), 3200);
}

// --- AUTH ---
async function initApp() {
    const { data: { session } } = await supabaseClient.auth.getSession();
    if (!session) {
        document.getElementById('auth-section').classList.remove('hidden');
        document.getElementById('app-section').classList.add('hidden');
        return;
    }

    state.user = session.user;
    const { data: profile, error } = await supabaseClient
        .from('profiles')
        .select('*')
        .eq('id', state.user.id)
        .single();

    if (error || !profile) {
        showToast('Profil user tidak ditemukan di tabel profiles.', 'error');
        return;
    }

    state.profile = profile;
    applyRoleAccess();
    await refreshAll();
}

function applyRoleAccess() {
    document.getElementById('auth-section').classList.add('hidden');
    document.getElementById('app-section').classList.remove('hidden');

    const initials = (state.profile.full_name || 'RS')
        .split(' ')
        .map(part => part[0])
        .slice(0, 2)
        .join('')
        .toUpperCase();

    document.getElementById('user-avatar').textContent = initials;
    document.getElementById('user-name-display').textContent = state.profile.full_name;
    document.getElementById('user-role-badge').textContent = state.profile.role.toUpperCase();

    const isHr = state.profile.role === 'hr';
    const isFinance = ['hr', 'manager'].includes(state.profile.role);

    document.querySelectorAll('.hr-only').forEach(el => el.classList.toggle('hidden', !isHr));
    document.querySelectorAll('.finance-only').forEach(el => el.classList.toggle('hidden', !isFinance));
}

document.getElementById('login-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = document.getElementById('login-submit-btn');
    const errorBox = document.getElementById('auth-error');
    errorBox.classList.add('hidden');
    btn.disabled = true;
    btn.textContent = 'Memeriksa akun...';

    const email = document.getElementById('login-email').value.trim();
    const password = document.getElementById('login-password').value;

    const { error } = await supabaseClient.auth.signInWithPassword({ email, password });
    btn.disabled = false;
    btn.textContent = 'Masuk ke Dashboard';

    if (error) {
        errorBox.textContent = error.message;
        errorBox.classList.remove('hidden');
        return;
    }

    await initApp();
    showToast('Berhasil masuk ke MedPay RS', 'success');
});

document.getElementById('logout-btn').addEventListener('click', async () => {
    await supabaseClient.auth.signOut();
    location.reload();
});

document.getElementById('btn-refresh').addEventListener('click', async () => {
    await refreshAll();
    showToast('Data diperbarui');
});

// --- DATA FETCHING ---
async function refreshAll() {
    const tasks = [fetchPayrolls()];
    if (['hr', 'manager'].includes(state.profile.role)) {
        tasks.push(fetchEmployees(), fetchJournals());
    }
    await Promise.all(tasks);
    updateKpis();
}

async function fetchEmployees() {
    const { data, error } = await supabaseClient
        .from('profiles')
        .select('*')
        .order('full_name');

    if (error) return showToast('Gagal memuat pegawai: ' + error.message, 'error');
    state.employees = data || [];
    renderEmployeeSelect();
    renderEmployeesTable();
}

async function fetchPayrolls() {
    const { data, error } = await supabaseClient
        .from('payrolls')
        .select('*, profiles!payrolls_employee_id_fkey(full_name, department, position)')
        .order('period_month', { ascending: false });

    if (error) return showToast('Gagal memuat payroll: ' + error.message, 'error');
    state.payrolls = data || [];
    renderPayrollsTable();
}

async function fetchJournals() {
    const { data, error } = await supabaseClient
        .from('general_journals')
        .select('*')
        .order('created_at', { ascending: false });

    if (error) return showToast('Gagal memuat jurnal: ' + error.message, 'error');
    state.journals = data || [];
    renderJournalsTable();
}

function updateKpis() {
    const netTotal = state.payrolls.reduce((sum, item) => sum + Number(item.net_salary || 0), 0);
    const pendingCount = state.payrolls.filter(item => item.status === 'pending_approval').length;

    document.getElementById('kpi-net-total').textContent = formatIDR(netTotal);
    document.getElementById('kpi-pending-count').textContent = String(pendingCount);

    if (['hr', 'manager'].includes(state.profile.role)) {
        const debit = state.journals.reduce((sum, j) => sum + Number(j.debit || 0), 0);
        const credit = state.journals.reduce((sum, j) => sum + Number(j.credit || 0), 0);
        const isBalanced = Math.round(debit) === Math.round(credit);

        const balanceEl = document.getElementById('kpi-journal-balance');
        balanceEl.textContent = isBalanced ? 'Balanced' : 'Unbalanced';
        balanceEl.className = `kpi-value ${isBalanced ? 'success-text' : 'warning-text'}`;
        document.getElementById('kpi-journal-entries').textContent = `${state.journals.length} baris jurnal`;
    }
}

// --- RENDERING ---
function renderEmployeeSelect() {
    const select = document.getElementById('payroll-employee');
    select.innerHTML = state.employees.map(emp =>
        `<option value="${escapeHtml(emp.id)}" data-salary="${Number(emp.base_salary || 0)}">${escapeHtml(emp.full_name)} — ${escapeHtml(emp.department)}</option>`
    ).join('');
}

function renderPayrollsTable() {
    const keyword = document.getElementById('payroll-search').value.trim().toLowerCase();
    const statusFilter = document.getElementById('payroll-status-filter').value;

    const filtered = state.payrolls.filter(p => {
        const name = (p.profiles?.full_name || '').toLowerCase();
        const dept = (p.profiles?.department || '').toLowerCase();
        const matchesSearch = !keyword || name.includes(keyword) || dept.includes(keyword);
        const matchesStatus = statusFilter === 'all' || p.status === statusFilter;
        return matchesSearch && matchesStatus;
    });

    const tbody = document.getElementById('payroll-table-body');
    if (!filtered.length) {
        tbody.innerHTML = `<tr><td colspan="9" class="empty-state">Tidak ada data payroll yang sesuai.</td></tr>`;
        return;
    }

    tbody.innerHTML = filtered.map(p => {
        const allowances = Number(p.shift_allowance || 0) + Number(p.medical_bonus || 0);
        let actions = '<span class="muted-text">—</span>';

        if (state.profile.role === 'hr' && p.status !== 'approved') {
            const safeData = encodeURIComponent(JSON.stringify(p));
            actions = `
                <div class="action-group">
                    <button class="btn btn-secondary btn-sm" onclick="editPayrollByEncoded('${safeData}')">Edit</button>
                    <button class="btn btn-reject btn-sm" onclick="removePayroll('${p.id}')">Hapus</button>
                </div>
            `;
        } else if (state.profile.role === 'manager' && p.status === 'pending_approval') {
            actions = `
                <div class="action-group">
                    <button class="btn btn-approve btn-sm" onclick="decidePayroll('${p.id}', 'approved')">Approve</button>
                    <button class="btn btn-reject btn-sm" onclick="decidePayroll('${p.id}', 'rejected')">Reject</button>
                </div>
            `;
        }

        return `
            <tr>
                <td><strong>${escapeHtml(p.period_month)}</strong></td>
                <td>
                    <div><strong>${escapeHtml(p.profiles?.full_name || '-')}</strong></div>
                    <div class="muted-text">${escapeHtml(p.profiles?.position || '')}</div>
                </td>
                <td>${escapeHtml(p.profiles?.department || '-')}</td>
                <td class="num">${formatIDR(p.base_salary)}</td>
                <td class="num">${formatIDR(allowances)}</td>
                <td class="num">${formatIDR(p.tax_deduction)}</td>
                <td class="num"><strong>${formatIDR(p.net_salary)}</strong></td>
                <td><span class="status-badge status-${escapeHtml(p.status)}">${escapeHtml(p.status.replace('_', ' '))}</span></td>
                <td class="actions-col">${actions}</td>
            </tr>
        `;
    }).join('');
}

function renderEmployeesTable() {
    const tbody = document.getElementById('employee-table-body');
    if (!state.employees.length) {
        tbody.innerHTML = `<tr><td colspan="7" class="empty-state">Belum ada data pegawai.</td></tr>`;
        return;
    }

    tbody.innerHTML = state.employees.map(emp => `
        <tr>
            <td><strong>${escapeHtml(emp.full_name)}</strong></td>
            <td>${escapeHtml(emp.email)}</td>
            <td>${escapeHtml(emp.department)}</td>
            <td>${escapeHtml(emp.position)}</td>
            <td><span class="role-pill">${escapeHtml(emp.role.toUpperCase())}</span></td>
            <td class="num"><strong>${formatIDR(emp.base_salary)}</strong></td>
            <td class="actions-col">
                <button class="btn btn-secondary btn-sm" onclick="updateEmployeeSalary('${emp.id}', ${Number(emp.base_salary || 0)})">Ubah Gaji</button>
            </td>
        </tr>
    `).join('');
}

function renderJournalsTable() {
    const tbody = document.getElementById('journal-table-body');
    let totalDebit = 0;
    let totalCredit = 0;

    if (!state.journals.length) {
        tbody.innerHTML = `<tr><td colspan="6" class="empty-state">Belum ada jurnal tercatat. Jurnal muncul otomatis saat payroll di-approve Manager.</td></tr>`;
        document.getElementById('total-debit').textContent = formatIDR(0);
        document.getElementById('total-credit').textContent = formatIDR(0);
        return;
    }

    tbody.innerHTML = state.journals.map(j => {
        totalDebit += Number(j.debit || 0);
        totalCredit += Number(j.credit || 0);
        return `
            <tr>
                <td>${escapeHtml(j.transaction_date)}</td>
                <td><code>${escapeHtml(j.reference_no)}</code></td>
                <td>
                    <div><strong>${escapeHtml(j.account_code)} — ${escapeHtml(j.account_name)}</strong></div>
                </td>
                <td>${escapeHtml(j.description || '')}</td>
                <td class="num">${Number(j.debit) > 0 ? formatIDR(j.debit) : '—'}</td>
                <td class="num">${Number(j.credit) > 0 ? formatIDR(j.credit) : '—'}</td>
            </tr>
        `;
    }).join('');

    document.getElementById('total-debit').textContent = formatIDR(totalDebit);
    document.getElementById('total-credit').textContent = formatIDR(totalCredit);
}

// --- CRUD ACTIONS ---
function updateNetPreview() {
    const base = Number(document.getElementById('payroll-base').value || 0);
    const shift = Number(document.getElementById('payroll-shift').value || 0);
    const bonus = Number(document.getElementById('payroll-bonus').value || 0);
    const tax = Number(document.getElementById('payroll-tax').value || 0);
    document.getElementById('preview-net-salary').textContent = formatIDR(base + shift + bonus - tax);
}

['payroll-base', 'payroll-shift', 'payroll-bonus', 'payroll-tax'].forEach(id => {
    document.getElementById(id).addEventListener('input', updateNetPreview);
});

document.getElementById('payroll-employee').addEventListener('change', (e) => {
    const salary = e.target.selectedOptions[0]?.dataset.salary || 0;
    document.getElementById('payroll-base').value = salary;
    updateNetPreview();
});

document.getElementById('btn-open-payroll-modal').addEventListener('click', () => {
    document.getElementById('modal-title').textContent = 'Buat Payroll Pegawai';
    document.getElementById('payroll-form').reset();
    document.getElementById('payroll-id').value = '';
    const firstOpt = document.getElementById('payroll-employee').selectedOptions[0];
    if (firstOpt) document.getElementById('payroll-base').value = firstOpt.dataset.salary;
    updateNetPreview();
    document.getElementById('payroll-modal').classList.remove('hidden');
});

window.editPayrollByEncoded = function(encoded) {
    const p = JSON.parse(decodeURIComponent(encoded));
    document.getElementById('modal-title').textContent = 'Edit Payroll Pegawai';
    document.getElementById('payroll-id').value = p.id;
    document.getElementById('payroll-employee').value = p.employee_id;
    document.getElementById('payroll-period').value = p.period_month;
    document.getElementById('payroll-base').value = p.base_salary;
    document.getElementById('payroll-shift').value = p.shift_allowance;
    document.getElementById('payroll-bonus').value = p.medical_bonus;
    document.getElementById('payroll-tax').value = p.tax_deduction;
    document.getElementById('payroll-status').value = p.status;
    updateNetPreview();
    document.getElementById('payroll-modal').classList.remove('hidden');
};

function closePayrollModal() {
    document.getElementById('payroll-modal').classList.add('hidden');
}

document.getElementById('btn-close-modal').addEventListener('click', closePayrollModal);
document.getElementById('btn-cancel-modal').addEventListener('click', closePayrollModal);

document.getElementById('payroll-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const id = document.getElementById('payroll-id').value;
    const payload = {
        employee_id: document.getElementById('payroll-employee').value,
        period_month: document.getElementById('payroll-period').value,
        base_salary: Number(document.getElementById('payroll-base').value || 0),
        shift_allowance: Number(document.getElementById('payroll-shift').value || 0),
        medical_bonus: Number(document.getElementById('payroll-bonus').value || 0),
        tax_deduction: Number(document.getElementById('payroll-tax').value || 0),
        status: document.getElementById('payroll-status').value,
        created_by: state.user.id
    };

    const req = id
        ? supabaseClient.from('payrolls').update(payload).eq('id', id)
        : supabaseClient.from('payrolls').insert([payload]);

    const { error } = await req;
    if (error) return showToast('Gagal menyimpan: ' + error.message, 'error');

    closePayrollModal();
    await refreshAll();
    showToast(id ? 'Payroll diperbarui' : 'Payroll baru disimpan', 'success');
});

window.removePayroll = async function(id) {
    if (!confirm('Hapus data payroll ini?')) return;
    const { error } = await supabaseClient.from('payrolls').delete().eq('id', id);
    if (error) return showToast('Gagal menghapus: ' + error.message, 'error');
    await refreshAll();
    showToast('Payroll dihapus', 'success');
};

window.updateEmployeeSalary = async function(empId, currentSalary) {
    const input = prompt('Masukkan Gaji Pokok baru (Rp):', currentSalary);
    if (input === null) return;
    const newSalary = Number(input);
    if (Number.isNaN(newSalary) || newSalary < 0) {
        return showToast('Nominal gaji tidak valid', 'error');
    }

    const { error } = await supabaseClient
        .from('profiles')
        .update({ base_salary: newSalary })
        .eq('id', empId);

    if (error) return showToast('Gagal mengubah gaji: ' + error.message, 'error');
    await fetchEmployees();
    showToast('Gaji pokok pegawai diperbarui', 'success');
};

window.decidePayroll = async function(id, status) {
    const label = status === 'approved' ? 'menyetujui (APPROVE)' : 'menolak (REJECT)';
    if (!confirm(`Yakin ingin ${label} payroll ini?`)) return;

    const { error } = await supabaseClient
        .from('payrolls')
        .update({ status, approved_by: state.user.id })
        .eq('id', id);

    if (error) return showToast('Gagal memproses status: ' + error.message, 'error');
    await refreshAll();
    showToast(`Payroll berhasil di-${status === 'approved' ? 'approve & dijurnalkan' : 'reject'}`, 'success');
};

// --- NAVIGATION & FILTERS ---
document.querySelectorAll('.nav-item').forEach(btn => {
    btn.addEventListener('click', () => {
        const target = btn.dataset.target;
        document.querySelectorAll('.nav-item').forEach(b => b.classList.remove('active'));
        document.querySelectorAll('.tab-panel').forEach(p => p.classList.add('hidden'));

        btn.classList.add('active');
        document.getElementById(target).classList.remove('hidden');

        if (TAB_META[target]) {
            document.getElementById('page-title').textContent = TAB_META[target].title;
            document.getElementById('page-subtitle').textContent = TAB_META[target].subtitle;
        }
    });
});

document.getElementById('payroll-search').addEventListener('input', renderPayrollsTable);
document.getElementById('payroll-status-filter').addEventListener('change', renderPayrollsTable);

initApp();
