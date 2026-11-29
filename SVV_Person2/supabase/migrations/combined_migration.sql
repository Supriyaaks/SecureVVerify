-- ============================================================================
-- CONSOLIDATED MIGRATION: Phase 3 Supabase Database Setup
-- Project: Blockchain-Based Detection of Invalid Vehicle Numbers
-- Tables: vehicles, vehicle_audit_logs
-- ============================================================================

-- 1. Create the vehicles table
CREATE TABLE IF NOT EXISTS vehicles (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    registration_number TEXT NOT NULL UNIQUE,
    registration_date DATE NOT NULL,
    reg_year INTEGER NOT NULL,
    state TEXT NOT NULL,
    rto_office TEXT NOT NULL,
    category TEXT NOT NULL,
    sub_type TEXT NOT NULL,
    brand TEXT NOT NULL,
    fuel_type TEXT NOT NULL,
    emission_norm TEXT NOT NULL,
    engine_cc INTEGER NOT NULL,
    seating_capacity INTEGER NOT NULL,
    vehicle_age INTEGER NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('ACTIVE', 'EXPIRED', 'REVOKED')),
    data_source TEXT NOT NULL,
    is_synthetic BOOLEAN NOT NULL CHECK (is_synthetic = TRUE)
);

COMMENT ON TABLE vehicles IS 'Synthetic vehicle registration data for prototype validation system.';

-- Enable Row Level Security (RLS) on vehicles table
ALTER TABLE vehicles ENABLE ROW LEVEL SECURITY;

-- 2. Create the vehicle_audit_logs table
CREATE TABLE IF NOT EXISTS vehicle_audit_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    vehicle_id UUID NOT NULL,
    action TEXT NOT NULL CHECK (action IN ('CREATE', 'UPDATE')),
    changed_field TEXT,
    old_value TEXT,
    new_value TEXT,
    changed_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    changed_by TEXT NOT NULL,
    reason TEXT,
    -- Prevent deletion of vehicle records that have associated audit logs (audit trail immutability).
    CONSTRAINT fk_vehicle FOREIGN KEY (vehicle_id) REFERENCES vehicles(id) ON DELETE RESTRICT
);

-- Index for fast audit history retrieval by vehicle
CREATE INDEX IF NOT EXISTS idx_audit_vehicle_id ON vehicle_audit_logs(vehicle_id);

COMMENT ON TABLE vehicle_audit_logs IS 'Audit trail for all modifications to the vehicles table.';

-- Enable Row Level Security (RLS) on audit logs table
ALTER TABLE vehicle_audit_logs ENABLE ROW LEVEL SECURITY;
