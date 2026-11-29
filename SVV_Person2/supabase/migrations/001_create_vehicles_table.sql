-- ============================================================================
-- MIGRATION: Create Vehicles Table for Prototype
-- Purpose: Stores synthetic vehicle records for validation and matching.
-- Note: This table uses synthetic data for a college project prototype.
-- ============================================================================

-- Create the vehicles table
CREATE TABLE vehicles (
    -- 1. Primary Key: A random UUID for each record.
    -- Native to PostgreSQL 13+, ensuring each record has a unique internal identity.
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    -- 2. Registration Number: The unique identifier for the vehicle.
    -- Stores normalized (uppercase, no spaces) registration numbers.
    registration_number TEXT NOT NULL UNIQUE,

    -- 3. Registration Details
    registration_date DATE NOT NULL,
    reg_year INTEGER NOT NULL,
    state TEXT NOT NULL,
    rto_office TEXT NOT NULL,

    -- 4. Vehicle Attributes
    category TEXT NOT NULL,
    sub_type TEXT NOT NULL,
    brand TEXT NOT NULL,
    fuel_type TEXT NOT NULL,
    emission_norm TEXT NOT NULL,
    engine_cc INTEGER NOT NULL,
    seating_capacity INTEGER NOT NULL,
    vehicle_age INTEGER NOT NULL,

    -- 5. Validation Status
    -- Restricted to ACTIVE, EXPIRED, or REVOKED using a CHECK constraint.
    status TEXT NOT NULL CHECK (status IN ('ACTIVE', 'EXPIRED', 'REVOKED')),

    -- 6. Provenance Fields
    -- Explicitly mark this as synthetic prototype data to avoid confusion with real records.
    data_source TEXT NOT NULL,
    is_synthetic BOOLEAN NOT NULL CHECK (is_synthetic = TRUE)
);

-- Add a comment to the table for database documentation
COMMENT ON TABLE vehicles IS 'Synthetic vehicle registration data for prototype validation system.';

-- ============================================================================
-- SECURITY CONFIGURATION
-- ============================================================================

-- Enable Row Level Security (RLS)
-- This locks the table so that no one can access it via the public API.
ALTER TABLE vehicles ENABLE ROW LEVEL SECURITY;

-- Note: No public policies are created.
-- Only the FastAPI backend using the secure service_role key can access this data.
