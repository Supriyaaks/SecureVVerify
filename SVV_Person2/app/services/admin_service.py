from app.services.validation_service import process_vehicle_input, validate_format, InputValidationError
from app.repositories.vehicle_repository import VehicleRepository, VehicleRecord, AuditLogEntry
from typing import Optional, List, Tuple, Dict, Any
from datetime import datetime, timezone

class AdminService:
    """
    Service for managing vehicle registrations and audit logs.
    """
    def __init__(self, repository: VehicleRepository):
        self.repository = repository

    def register_vehicle(self, vehicle_data: dict, admin_user: str) -> VehicleRecord:
        """
        Registers a new vehicle record.
        Validates format and checks for duplicates.
        """
        # 1. Normalize and Validate Registration Number
        reg_num = vehicle_data.get("registration_number")
        if not reg_num:
            raise ValueError("Registration number is required.")

        normalized_reg = process_vehicle_input(reg_num)
        if validate_format(normalized_reg) == "INVALID_FORMAT":
            raise ValueError("Invalid vehicle registration format.")

        # 2. Create Record Object
        record = VehicleRecord(
            registration_number=normalized_reg,
            status=vehicle_data.get("status", "ACTIVE"),
            registration_date=vehicle_data.get("registration_date"),
            reg_year=vehicle_data.get("reg_year"),
            state=vehicle_data.get("state"),
            rto_office=vehicle_data.get("rto_office"),
            category=vehicle_data.get("category"),
            sub_type=vehicle_data.get("sub_type"),
            brand=vehicle_data.get("brand"),
            fuel_type=vehicle_data.get("fuel_type"),
            emission_norm=vehicle_data.get("emission_norm"),
            engine_cc=vehicle_data.get("engine_cc"),
            seating_capacity=vehicle_data.get("seating_capacity"),
            vehicle_age=vehicle_data.get("vehicle_age"),
            data_source=vehicle_data.get("data_source", "ADMIN_PORTAL"),
            is_synthetic=vehicle_data.get("is_synthetic", True)
        )

        # 3. Persist and Log (Simulating Transaction)
        try:
            # Repository handles duplicate check via UNIQUE constraint
            created_vehicle = self.repository.create_vehicle(record)

            # Log the creation event
            self.repository.log_audit_event(AuditLogEntry(
                id=None,
                vehicle_id=created_vehicle.id,
                action="CREATE",
                changed_field="all",
                old_value=None,
                new_value=normalized_reg,
                changed_at=datetime.now(timezone.utc),
                changed_by=admin_user,
                reason=vehicle_data.get("reason", "Initial Registration")
            ))
            return created_vehicle
        except Exception as e:
            if "Duplicate" in str(e):
                raise ValueError("A vehicle with this registration number already exists.")
            raise e

    def update_vehicle_details(self, vehicle_id: str, updates: dict, admin_user: str) -> VehicleRecord:
        """
        Updates specific vehicle fields and logs changes.
        Prevents modification of registration_number.
        """
        # 1. Identify prohibited fields
        prohibited = {"id", "registration_number", "is_synthetic", "data_source"}
        if any(field in updates for field in prohibited):
            raise ValueError(f"Modification of fields {prohibited} is prohibited.")

        # Extract audit reason separately so it is not treated as a vehicle field
        reason = updates.pop("reason", "Administrative Update")

        # 2. Validate status if it's being updated
        if "status" in updates:
            status = updates["status"]
            if status not in ["ACTIVE", "EXPIRED", "REVOKED"]:
                raise ValueError("Invalid status value. Must be ACTIVE, EXPIRED, or REVOKED.")

        # 3. Fetch current state for audit log
        current_vehicle = self.repository.get_vehicle_by_id(vehicle_id)
        if not current_vehicle:
            raise ValueError("Vehicle not found.")

        # Snapshot current state before update for audit comparison and rollback
        old_state = {field: getattr(current_vehicle, field, None) for field in updates.keys()}

        # 4. Perform Update and Log (Simulating Transaction)
        try:
            updated_vehicle = self.repository.update_vehicle(vehicle_id, updates)

            # Log each changed field
            for field, new_val in updates.items():
                old_val = old_state.get(field)
                if old_val != new_val:
                    self.repository.log_audit_event(AuditLogEntry(
                        id=None,
                        vehicle_id=vehicle_id,
                        action="UPDATE",
                        changed_field=field,
                        old_value=str(old_val) if old_val is not None else None,
                        new_value=str(new_val) if new_val is not None else None,
                        changed_at=datetime.now(timezone.utc),
                        changed_by=admin_user,
                        reason=reason
                    ))

            return updated_vehicle
        except Exception as e:
            # Rollback to simulate transactional atomicity on audit logging failure
            try:
                self.repository.update_vehicle(vehicle_id, old_state)
            except Exception:
                pass
            raise e

    def get_history(self, vehicle_id: str) -> List[AuditLogEntry]:
        """Retrieves the full audit trail for a vehicle."""
        return self.repository.get_vehicle_history(vehicle_id)

    def list_vehicles(self, search: Optional[str] = None, status: Optional[str] = None, limit: int = 50) -> List[VehicleRecord]:
        """Lists vehicle records matching search and/or status."""
        return self.repository.list_vehicles(search=search, status=status, limit=limit)

    def list_vehicles_paginated(
        self,
        search: Optional[str] = None,
        status: Optional[str] = None,
        page: int = 1,
        page_size: int = 50,
    ) -> Tuple[List[VehicleRecord], int]:
        """Lists paginated vehicle records with exact total matching count."""
        return self.repository.list_vehicles_paginated(
            search=search,
            status=status,
            page=page,
            page_size=page_size,
        )

    def get_vehicle_stats(self) -> Dict[str, Any]:
        """Retrieves exact vehicle counts from the repository."""
        return self.repository.get_vehicle_stats()
