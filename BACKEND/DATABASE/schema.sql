-- 1. Tabel Profil & Role (Segregation of Duties)
CREATE TYPE user_role AS ENUM ('hr', 'manager', 'staff');

CREATE TABLE profiles (
    id UUID REFERENCES auth.users(id) ON DELETE CASCADE PRIMARY KEY,
    full_name TEXT NOT NULL,
    email TEXT UNIQUE NOT NULL,
    role user_role NOT NULL DEFAULT 'staff',
    department TEXT NOT NULL, -- e.g., 'IGD', 'Bedah', 'Farmasi', 'Administrasi'
    position TEXT NOT NULL,   -- e.g., 'Dokter Spesialis', 'Perawat', 'Staff Admin'
    base_salary NUMERIC(15, 2) NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 2. Tabel Payroll (Penggajian)
CREATE TYPE payroll_status AS ENUM ('draft', 'pending_approval', 'approved', 'rejected');

CREATE TABLE payrolls (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    employee_id UUID REFERENCES profiles(id) ON DELETE CASCADE NOT NULL,
    period_month VARCHAR(7) NOT NULL, -- Format: '2026-12'
    base_salary NUMERIC(15, 2) NOT NULL,
    shift_allowance NUMERIC(15, 2) DEFAULT 0, -- Tunjangan jaga malam/IGD
    medical_bonus NUMERIC(15, 2) DEFAULT 0,   -- Jasa medis/tindakan
    tax_deduction NUMERIC(15, 2) DEFAULT 0,   -- PPh 21 & BPJS
    net_salary NUMERIC(15, 2) GENERATED ALWAYS AS (base_salary + shift_allowance + medical_bonus - tax_deduction) STORED,
    status payroll_status DEFAULT 'draft',
    created_by UUID REFERENCES profiles(id),
    approved_by UUID REFERENCES profiles(id),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(employee_id, period_month)
);

-- 3. Tabel General Journal (Jurnal Umum Akuntansi)
CREATE TABLE general_journals (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    payroll_id UUID REFERENCES payrolls(id) ON DELETE CASCADE,
    transaction_date DATE NOT NULL DEFAULT CURRENT_DATE,
    reference_no VARCHAR(50) NOT NULL,
    account_code VARCHAR(20) NOT NULL,
    account_name VARCHAR(100) NOT NULL,
    description TEXT,
    debit NUMERIC(15, 2) DEFAULT 0,
    credit NUMERIC(15, 2) DEFAULT 0,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 4. Trigger Otomatis: Buat Jurnal Umum saat Manager Menyetujui Payroll
CREATE OR REPLACE FUNCTION generate_payroll_journal()
RETURNS TRIGGER AS $$
DECLARE
    emp_name TEXT;
    ref_code TEXT;
    gross_pay NUMERIC(15, 2);
BEGIN
    IF NEW.status = 'approved' AND OLD.status <> 'approved' THEN
        SELECT full_name INTO emp_name FROM profiles WHERE id = NEW.employee_id;
        ref_code := 'JRN-' || REPLACE(NEW.period_month, '-', '') || '-' || SUBSTRING(NEW.id::TEXT, 1, 6);
        gross_pay := NEW.base_salary + NEW.shift_allowance + NEW.medical_bonus;

        -- Debit: Beban Gaji & Jasa Medis (5101)
        INSERT INTO general_journals (payroll_id, reference_no, account_code, account_name, description, debit, credit)
        VALUES (NEW.id, ref_code, '5101', 'Beban Gaji & Jasa Medis', 'Pengakuan beban gaji ' || emp_name || ' (' || NEW.period_month || ')', gross_pay, 0);

        -- Kredit: Utang PPh 21 & BPJS (2102) jika ada potongan
        IF NEW.tax_deduction > 0 THEN
            INSERT INTO general_journals (payroll_id, reference_no, account_code, account_name, description, debit, credit)
            VALUES (NEW.id, ref_code, '2102', 'Utang Pajak PPh 21 & BPJS', 'Potongan pajak/BPJS ' || emp_name, 0, NEW.tax_deduction);
        END IF;

        -- Kredit: Kas / Bank Operasional RS (1101)
        INSERT INTO general_journals (payroll_id, reference_no, account_code, account_name, description, debit, credit)
        VALUES (NEW.id, ref_code, '1101', 'Kas / Bank Operasional RS', 'Pembayaran gaji bersih ' || emp_name, 0, NEW.net_salary);
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

CREATE TRIGGER trg_after_payroll_approved
AFTER UPDATE ON payrolls
FOR EACH ROW
EXECUTE FUNCTION generate_payroll_journal();

-- 5. Row Level Security (RLS) - Implementasi Segregation of Duties
ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE payrolls ENABLE ROW LEVEL SECURITY;
ALTER TABLE general_journals ENABLE ROW LEVEL SECURITY;

-- Helper Function untuk cek Role
CREATE OR REPLACE FUNCTION get_my_role()
RETURNS user_role AS $$
    SELECT role FROM profiles WHERE id = auth.uid();
$$ LANGUAGE sql SECURITY DEFINER;

-- Policy Profiles: Semua bisa baca profil sendiri; HR & Manager bisa baca semua; hanya HR yang bisa ubah
CREATE POLICY "Read profiles" ON profiles FOR SELECT USING (auth.uid() = id OR get_my_role() IN ('hr', 'manager'));
CREATE POLICY "HR manage profiles" ON profiles FOR ALL USING (get_my_role() = 'hr');

-- Policy Payrolls:
-- 1) Staff hanya lihat miliknya yang sudah 'approved'
CREATE POLICY "Staff view own approved payroll" ON payrolls FOR SELECT
USING (auth.uid() = employee_id AND status = 'approved');

-- 2) HR bisa melihat semua, membuat (INSERT), dan mengedit (UPDATE) selama belum 'approved'
CREATE POLICY "HR full CRUD draft/pending payrolls" ON payrolls FOR ALL
USING (get_my_role() = 'hr')
WITH CHECK (get_my_role() = 'hr' AND status IN ('draft', 'pending_approval'));

-- 3) Manager bisa melihat semua, dan hanya bisa UPDATE status (Approve/Reject)
CREATE POLICY "Manager view all payrolls" ON payrolls FOR SELECT
USING (get_my_role() = 'manager');

CREATE POLICY "Manager approve/reject payrolls" ON payrolls FOR UPDATE
USING (get_my_role() = 'manager')
WITH CHECK (get_my_role() = 'manager' AND status IN ('approved', 'rejected'));

-- Policy General Journals: HR dan Manager bisa melihat; sistem yang mengisi via trigger
CREATE POLICY "HR and Manager view journals" ON general_journals FOR SELECT
USING (get_my_role() IN ('hr', 'manager'));
