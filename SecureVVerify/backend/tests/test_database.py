import pytest
from sqlalchemy import create_engine, text, inspect
from sqlalchemy.orm import sessionmaker
from sqlalchemy.exc import IntegrityError
from backend.db.database import (
    Base,
    create_db_engine,
    get_database_url,
    get_db,
    init_db
)
from backend.models.registration import Registration, AuditLog, Nonce
from backend.repositories.registration_repo import RegistrationRepository

@pytest.fixture
def test_engine():
    """Provides an isolated, in-memory SQLite engine for tests."""
    engine = create_engine(
        "sqlite:///:memory:",
        connect_args={"check_same_thread": False},
        echo=False
    )
    init_db(target_engine=engine)
    yield engine
    Base.metadata.drop_all(bind=engine)
    engine.dispose()

@pytest.fixture
def test_session(test_engine):
    """Provides a transactional session on the isolated in-memory test database."""
    TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=test_engine)
    session = TestingSessionLocal()
    yield session
    session.close()

def test_sqlalchemy_imports_and_engine_initialization():
    """1. Test SQLAlchemy imports and engine initialization."""
    import sqlalchemy
    assert sqlalchemy.__version__.startswith("2.")
    url = get_database_url()
    assert "veraplate.db" in url or "sqlite" in url
    engine = create_db_engine("sqlite:///:memory:")
    assert engine is not None

def test_sqlite_connection_and_session_creation(test_engine):
    """2. Test SQLite connection and session creation."""
    with test_engine.connect() as conn:
        result = conn.execute(text("SELECT 1")).scalar()
        assert result == 1

def test_model_and_table_creation(test_engine):
    """3. Test model and table creation in an isolated test database."""
    inspector = inspect(test_engine)
    tables = inspector.get_table_names()
    assert "registrations" in tables
    assert "audit_logs" in tables
    assert "nonces" in tables

def test_successful_insert_and_read(test_session):
    """4. Test successful insert and read across models and repository."""
    repo = RegistrationRepository(test_session)
    reg = repo.create(
        registration_number="KA03AB1234",
        normalized_number="KA03AB1234",
        protected_id="e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
        status="ACTIVE",
        vehicle_class="LMV",
        fuel_type="Petrol",
        issuing_rto="KA-03 RTO Bangalore East"
    )
    assert reg.id is not None
    assert reg.status == "ACTIVE"

    # Query back
    fetched = repo.get_by_normalized_number("KA03AB1234")
    assert fetched is not None
    assert fetched.protected_identifier == "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"

    # Test AuditLog insert and read
    audit = AuditLog(
        event_type="VERIFICATION_REQUESTED",
        request_reference="REQ-001",
        actor_role="PUBLIC_VERIFIER",
        status="SUCCESS",
        details="Verification request processed"
    )
    test_session.add(audit)
    test_session.commit()
    assert audit.id is not None

    # Test Nonce insert and read
    from datetime import datetime, timedelta, timezone
    nonce = Nonce(
        request_reference="REQ-001",
        nonce_hash="hash123",
        is_used=False,
        expires_at=datetime.now(timezone.utc) + timedelta(minutes=10)
    )
    test_session.add(nonce)
    test_session.commit()
    assert nonce.id is not None
    assert nonce.is_used is False

def test_transaction_rollback_after_failed_operation(test_session):
    """5. Test transaction rollback after a failed operation."""
    repo = RegistrationRepository(test_session)
    repo.create(
        registration_number="KA03AB1234",
        normalized_number="KA03AB1234",
        protected_id="id_unique_1"
    )

    # Intentionally trigger an error by attempting to insert duplicate normalized number
    dup = Registration(
        registration_number="KA03AB1234",
        normalized_registration_number="KA03AB1234",
        protected_identifier="id_unique_2",
        registration_reference="REG-DUP"
    )
    test_session.add(dup)
    with pytest.raises(IntegrityError):
        test_session.commit()

    test_session.rollback()

    # Verify session is still valid and database was not corrupted
    count = test_session.query(Registration).count()
    assert count == 1

def test_session_cleanup():
    """6. Test session cleanup in get_db generator."""
    gen = get_db()
    db = next(gen)
    assert db is not None
    # Simulate generator teardown
    try:
        next(gen)
    except StopIteration:
        pass # Clean closure expected

def test_unique_constraints_and_required_fields(test_session):
    """7. Test unique constraints on normalized number and protected identifier."""
    r1 = Registration(
        registration_number="KA01AA1111",
        normalized_registration_number="KA01AA1111",
        protected_identifier="hash_shared",
        registration_reference="REG-1111"
    )
    test_session.add(r1)
    test_session.commit()

    r2 = Registration(
        registration_number="KA01AA2222",
        normalized_registration_number="KA01AA2222",
        protected_identifier="hash_shared", # duplicate protected_identifier
        registration_reference="REG-2222"
    )
    test_session.add(r2)
    with pytest.raises(IntegrityError):
        test_session.commit()
    test_session.rollback()

def test_postgresql_configuration_handling():
    """8. Test PostgreSQL configuration handling and clear connection error."""
    invalid_pg_url = "postgresql://nonexistent_user:wrong_pwd@127.0.0.1:5432/nonexistent_db"
    with pytest.raises(ConnectionError) as exc_info:
        create_db_engine(invalid_pg_url)
    assert "Failed to connect to configured PostgreSQL database" in str(exc_info.value)
