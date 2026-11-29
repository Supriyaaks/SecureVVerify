from concurrent.futures import ThreadPoolExecutor
from typing import Protocol, Optional, List, Tuple, Dict, Any
from dataclasses import dataclass
from datetime import datetime

_STATS_EXECUTOR = ThreadPoolExecutor(max_workers=4, thread_name_prefix="svv_p2_supabase")

@dataclass
class VehicleRecord:
    """Data transfer object for a vehicle record."""
    registration_number: str
    status: str  # ACTIVE, EXPIRED, or REVOKED
    id: Optional[str] = None
    registration_date: Optional[str] = None
    reg_year: Optional[int] = None
    state: Optional[str] = None
    rto_office: Optional[str] = None
    category: Optional[str] = None
    sub_type: Optional[str] = None
    brand: Optional[str] = None
    fuel_type: Optional[str] = None
    emission_norm: Optional[str] = None
    engine_cc: Optional[int] = None
    seating_capacity: Optional[int] = None
    vehicle_age: Optional[int] = None
    data_source: Optional[str] = None
    is_synthetic: Optional[bool] = None

@dataclass
class AuditLogEntry:
    """Data transfer object for an audit log entry."""
    id: Optional[str]
    vehicle_id: str
    action: str
    changed_field: Optional[str]
    old_value: Optional[str]
    new_value: Optional[str]
    changed_at: Optional[datetime] = None
    changed_by: Optional[str] = None
    reason: Optional[str] = None

class VehicleRepository(Protocol):
    """
    Interface for vehicle database operations.
    """
    def get_vehicle_by_reg_number(self, reg_number: str) -> Optional[VehicleRecord]:
        """Search for a vehicle by its exact registration number."""
        ...
    def get_vehicle_by_id(self, vehicle_id: str) -> Optional[VehicleRecord]:
        """Retrieve a vehicle by its internal UUID."""
        ...
    def create_vehicle(self, record: VehicleRecord) -> VehicleRecord:
        """Insert a new vehicle record. Raises exception if registration_number is duplicate."""
        ...
    def update_vehicle(self, vehicle_id: str, updates: dict) -> VehicleRecord:
        """Update specific fields of a vehicle record."""
        ...
    def log_audit_event(self, event: AuditLogEntry) -> None:
        """Insert a record into the audit logs."""
        ...
    def get_vehicle_history(self, vehicle_id: str) -> List[AuditLogEntry]:
        """Retrieve all audit logs for a specific vehicle."""
        ...
    def list_vehicles(self, search: Optional[str] = None, status: Optional[str] = None, limit: int = 50) -> List[VehicleRecord]:
        """List and search vehicles with optional filtering."""
        ...
    def list_vehicles_paginated(
        self,
        search: Optional[str] = None,
        status: Optional[str] = None,
        page: int = 1,
        page_size: int = 50,
    ) -> Tuple[List[VehicleRecord], int]:
        """List and search vehicles with deterministic ordering and total matching count."""
        ...
    def get_vehicle_stats(self) -> Dict[str, Any]:
        """Return exact aggregate vehicle count and per-status counts."""
        ...

class MockVehicleRepository(VehicleRepository):
    """
    In-memory repository strictly for isolated unit testing.
    The live production application uses SupabaseVehicleRepository exclusively.
    """
    def __init__(self, initial_vehicles: Optional[dict] = None):
        self._vehicles = dict(initial_vehicles) if initial_vehicles is not None else {
            "KA01AB1234": VehicleRecord("KA 01 AB 1234", "ACTIVE", id="v1"),
            "DL05CD1234": VehicleRecord("DL 05 CD 1234", "EXPIRED", id="v2"),
            "MH12C123": VehicleRecord("MH 12 C 123", "REVOKED", id="v3"),
        }
        self._audit_logs = []

    def get_vehicle_by_reg_number(self, reg_number: str) -> Optional[VehicleRecord]:
        lookup_key = reg_number.replace(" ", "")
        return self._vehicles.get(lookup_key)

    def get_vehicle_by_id(self, vehicle_id: str) -> Optional[VehicleRecord]:
        for v in self._vehicles.values():
            if v.id == vehicle_id:
                return v
        return None

    def create_vehicle(self, record: VehicleRecord) -> VehicleRecord:
        lookup_key = record.registration_number.replace(" ", "")
        if lookup_key in self._vehicles:
            raise Exception("Duplicate registration number")

        import uuid
        record.id = str(uuid.uuid4())
        self._vehicles[lookup_key] = record
        return record

    def update_vehicle(self, vehicle_id: str, updates: dict) -> VehicleRecord:
        vehicle = self.get_vehicle_by_id(vehicle_id)
        if not vehicle:
            raise Exception("Vehicle not found")

        # Update fields
        for key, value in updates.items():
            if hasattr(vehicle, key):
                setattr(vehicle, key, value)
        return vehicle

    def log_audit_event(self, event: AuditLogEntry) -> None:
        # Simulate a failure for specific test cases
        if event.reason == "TRIGGER_FAILURE":
            raise Exception("Audit log insertion failed")

        import uuid
        event.id = str(uuid.uuid4())
        self._audit_logs.append(event)

    def get_vehicle_history(self, vehicle_id: str) -> List[AuditLogEntry]:
        return [log for log in self._audit_logs if log.vehicle_id == vehicle_id]

    def _filter_and_sort(self, search: Optional[str] = None, status: Optional[str] = None) -> List[VehicleRecord]:
        results = list(self._vehicles.values())
        if status and status.upper() != "ALL":
            results = [v for v in results if v.status.upper() == status.upper()]
        if search and search.strip():
            s = search.strip().upper().replace(" ", "")
            results = [v for v in results if s in v.registration_number.replace(" ", "").upper() or (v.id and s in v.id.upper())]
        results.sort(key=lambda v: (v.registration_number.replace(" ", "").upper(), v.id or ""))
        return results

    def list_vehicles(self, search: Optional[str] = None, status: Optional[str] = None, limit: int = 50) -> List[VehicleRecord]:
        return self._filter_and_sort(search=search, status=status)[:limit]

    def list_vehicles_paginated(
        self,
        search: Optional[str] = None,
        status: Optional[str] = None,
        page: int = 1,
        page_size: int = 50,
    ) -> Tuple[List[VehicleRecord], int]:
        filtered = self._filter_and_sort(search=search, status=status)
        total = len(filtered)
        page = max(1, page)
        page_size = max(1, min(page_size, 200))
        offset = (page - 1) * page_size
        if offset >= total:
            return [], total
        return filtered[offset : offset + page_size], total

    def get_vehicle_stats(self) -> Dict[str, Any]:
        all_records = list(self._vehicles.values())
        total = len(all_records)
        active = sum(1 for v in all_records if v.status.upper() == "ACTIVE")
        expired = sum(1 for v in all_records if v.status.upper() == "EXPIRED")
        revoked = sum(1 for v in all_records if v.status.upper() == "REVOKED")
        statuses_sum = active + expired + revoked
        other = max(0, total - statuses_sum)
        return {
            "total": total,
            "active": active,
            "expired": expired,
            "revoked": revoked,
            "other": other,
            "statuses_sum": statuses_sum,
            "reconciled": (statuses_sum + other == total),
            "source": "mock",
        }

class SupabaseVehicleRepository(VehicleRepository):
    """
    Actual Supabase implementation.
    """
    def __init__(self, client):
        self.client = client

    def get_vehicle_by_reg_number(self, reg_number: str) -> Optional[VehicleRecord]:
        # Normalize lookup key by removing internal spaces and uppercasing
        lookup_key = reg_number.replace(" ", "").upper()
        response = self.client.table("vehicles").select("*").eq("registration_number", lookup_key).execute()
        data = response.data
        if not data:
            return None
        rec = data[0]
        clean_rec = {k: v for k, v in rec.items() if k in VehicleRecord.__dataclass_fields__}
        return VehicleRecord(**clean_rec)

    def get_vehicle_by_id(self, vehicle_id: str) -> Optional[VehicleRecord]:
        response = self.client.table("vehicles").select("*").eq("id", vehicle_id).execute()
        data = response.data
        if not data:
            return None
        rec = data[0]
        clean_rec = {k: v for k, v in rec.items() if k in VehicleRecord.__dataclass_fields__}
        return VehicleRecord(**clean_rec)

    def create_vehicle(self, record: VehicleRecord) -> VehicleRecord:
        # Ensure registration number is saved without spaces
        if record.registration_number:
            record.registration_number = record.registration_number.replace(" ", "").upper()
        data = {k: v for k, v in record.__dict__.items() if v is not None}
        response = self.client.table("vehicles").insert(data).execute()
        if not response.data:
            raise Exception("Failed to insert vehicle record into database.")
        return VehicleRecord(**response.data[0])

    def update_vehicle(self, vehicle_id: str, updates: dict) -> VehicleRecord:
        # Strip fields that must not be sent to DB update
        updates_clean = {k: v for k, v in updates.items() if k not in ("id", "registration_number")}
        response = self.client.table("vehicles").update(updates_clean).eq("id", vehicle_id).execute()
        if not response.data:
            raise Exception("Vehicle not found or update failed.")
        return VehicleRecord(**response.data[0])

    def log_audit_event(self, event: AuditLogEntry) -> None:
        data = {k: v for k, v in event.__dict__.items() if v is not None}
        if isinstance(data.get("changed_at"), datetime):
            data["changed_at"] = data["changed_at"].isoformat()
        self.client.table("vehicle_audit_logs").insert(data).execute()

    def get_vehicle_history(self, vehicle_id: str) -> List[AuditLogEntry]:
        response = self.client.table("vehicle_audit_logs").select("*").eq("vehicle_id", vehicle_id).execute()
        results = []
        for log in response.data:
            clean_log = {k: v for k, v in log.items() if k in AuditLogEntry.__dataclass_fields__}
            results.append(AuditLogEntry(**clean_log))
        return results

    @staticmethod
    def _apply_vehicle_filters(query, search: Optional[str] = None, status: Optional[str] = None):
        if status and status.upper() != "ALL":
            query = query.eq("status", status.upper())
        if search and search.strip():
            s = search.strip().upper().replace(" ", "")
            query = query.ilike("registration_number", f"%{s}%")
        return query

    @staticmethod
    def _to_vehicle_record(rec: Dict[str, Any]) -> VehicleRecord:
        clean_rec = {k: v for k, v in rec.items() if k in VehicleRecord.__dataclass_fields__}
        return VehicleRecord(**clean_rec)

    def list_vehicles(self, search: Optional[str] = None, status: Optional[str] = None, limit: int = 50) -> List[VehicleRecord]:
        query = self._apply_vehicle_filters(self.client.table("vehicles").select("*"), search=search, status=status)
        response = query.order("registration_number").order("id").limit(limit).execute()
        return [self._to_vehicle_record(rec) for rec in (response.data or [])]

    def list_vehicles_paginated(
        self,
        search: Optional[str] = None,
        status: Optional[str] = None,
        page: int = 1,
        page_size: int = 50,
    ) -> Tuple[List[VehicleRecord], int]:
        page = max(1, page)
        page_size = max(1, min(page_size, 200))
        offset = (page - 1) * page_size
        end = offset + page_size - 1

        # Fetch rows and exact count in a single PostgREST roundtrip
        data_query = self._apply_vehicle_filters(
            self.client.table("vehicles").select("*", count="exact"),
            search=search,
            status=status,
        )
        try:
            response = data_query.order("registration_number").order("id").range(offset, end).execute()
            total = int(response.count if response.count is not None else len(response.data or []))
            records = [self._to_vehicle_record(rec) for rec in (response.data or [])]
            return records, total
        except Exception as exc:
            # Handle out-of-range page offsets (PostgREST PGRST103 / HTTP 416) cleanly without losing total
            err_str = str(exc)
            if "PGRST103" in err_str or "416" in err_str or "Requested range" in err_str:
                count_resp = self._apply_vehicle_filters(
                    self.client.table("vehicles").select("id", count="exact"),
                    search=search,
                    status=status,
                ).limit(0).execute()
                return [], int(count_resp.count or 0)
            raise

    def get_vehicle_stats(self) -> Dict[str, Any]:
        # Run all 4 Supabase exact-count queries concurrently (~1 RTT instead of 4 sequential RTTs)
        def _count(status_val: Optional[str] = None) -> int:
            q = self.client.table("vehicles").select("id", count="exact")
            if status_val is not None:
                q = q.eq("status", status_val)
            return int(q.limit(0).execute().count or 0)

        f_total = _STATS_EXECUTOR.submit(_count, None)
        f_active = _STATS_EXECUTOR.submit(_count, "ACTIVE")
        f_expired = _STATS_EXECUTOR.submit(_count, "EXPIRED")
        f_revoked = _STATS_EXECUTOR.submit(_count, "REVOKED")

        total = f_total.result()
        active = f_active.result()
        expired = f_expired.result()
        revoked = f_revoked.result()
        statuses_sum = active + expired + revoked
        other = max(0, total - statuses_sum)
        return {
            "total": total,
            "active": active,
            "expired": expired,
            "revoked": revoked,
            "other": other,
            "statuses_sum": statuses_sum,
            "reconciled": (statuses_sum + other == total),
            "source": "supabase",
        }

_mock_instance: Optional[MockVehicleRepository] = None

def get_mock_repository() -> MockVehicleRepository:
    """Returns a shared in-memory mock repository instance for development/testing."""
    global _mock_instance
    if _mock_instance is None:
        _mock_instance = MockVehicleRepository()
    return _mock_instance

def reset_mock_repository() -> None:
    """Resets the shared in-memory mock repository instance."""
    global _mock_instance
    _mock_instance = MockVehicleRepository()

def get_repository() -> VehicleRepository:
    """
    Factory to retrieve repository based on DATABASE_MODE in config.
    - 'supabase' (default): Live SupabaseVehicleRepository using get_supabase_client().
      Fails explicitly without silent fallback if configuration or connection is invalid.
    - 'mock': Shared in-memory MockVehicleRepository strictly for isolated unit test runs.
    """
    from app.core.config import get_settings
    settings = get_settings()
    mode = getattr(settings, "DATABASE_MODE", "supabase").lower()

    if mode == "supabase":
        from app.db.supabase_client import get_supabase_client
        client = get_supabase_client()
        return SupabaseVehicleRepository(client)
    elif mode == "mock":
        return get_mock_repository()
    else:
        raise ValueError(f"Unknown DATABASE_MODE '{mode}'. Expected 'supabase' or 'mock'.")
