-- ============================================================================
-- MIGRATION: Create Vehicle Audit Logs Table
-- Purpose: Maintains a historical record of all changes to vehicle records.
-- ============================================================================

CREATE TABLE vehicle_audit_logs (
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

-- Index for fast history retrieval by vehicle
CREATE INDEX idx_audit_vehicle_id ON vehicle_audit_logs(vehicle_id);

COMMENT ON TABLE vehicle_audit_logs IS 'Audit trail for all modifications to the vehicles table.';

-- ============================================================================
-- SECURITY CONFIGURATION
-- ============================================================================

-- Enable Row Level Security (RLS)
ALTER TABLE vehicle_audit_logs ENABLE ROW LEVEL SECURITY;

