from typing import List, Optional
from sqlalchemy.orm import Session
from backend.models.registration import Registration

class RegistrationRepository:
    """
    Data access layer for off-chain vehicle registration records.
    """
    def __init__(self, db: Session):
        self.db = db

    def get_by_id(self, reg_id: int) -> Optional[Registration]:
        return self.db.query(Registration).filter(Registration.id == reg_id).first()

    def get_by_reference(self, ref: str) -> Optional[Registration]:
        return self.db.query(Registration).filter(Registration.registration_reference == ref).first()

    def get_by_normalized_number(self, normalized_number: str) -> Optional[Registration]:
        return self.db.query(Registration).filter(
            Registration.normalized_registration_number == normalized_number
        ).first()

    def get_by_protected_id(self, protected_id: str) -> Optional[Registration]:
        return self.db.query(Registration).filter(
            Registration.protected_identifier == protected_id
        ).first()

    def list_all(self, skip: int = 0, limit: int = 100, status: Optional[str] = None) -> List[Registration]:
        query = self.db.query(Registration)
        if status:
            query = query.filter(Registration.status == status)
        return query.offset(skip).limit(limit).all()

    def create(
        self,
        registration_number: str,
        normalized_number: str,
        protected_id: str,
        status: str = "ACTIVE",
        vehicle_class: Optional[str] = None,
        fuel_type: Optional[str] = None,
        issuing_rto: Optional[str] = None,
        registration_date: Optional[str] = None,
        fitness_expiry: Optional[str] = None,
        owner_category: Optional[str] = None,
        registration_reference: Optional[str] = None
    ) -> Registration:
        ref = registration_reference or f"REG-{abs(hash(normalized_number)) % 1000000:06d}"
        db_reg = Registration(
            registration_number=registration_number,
            normalized_registration_number=normalized_number,
            protected_identifier=protected_id,
            status=status,
            vehicle_class=vehicle_class,
            fuel_type=fuel_type,
            issuing_rto=issuing_rto,
            registration_date=registration_date,
            fitness_expiry=fitness_expiry,
            owner_category=owner_category,
            registration_reference=ref
        )
        self.db.add(db_reg)
        self.db.commit()
        self.db.refresh(db_reg)
        return db_reg

    def update_status(self, reg_id: int, new_status: str) -> Optional[Registration]:
        reg = self.get_by_id(reg_id)
        if not reg:
            return None
        reg.status = new_status
        self.db.commit()
        self.db.refresh(reg)
        return reg
