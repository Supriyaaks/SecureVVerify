import os
from pathlib import Path
from typing import Generator
from sqlalchemy import create_engine, text
from sqlalchemy.orm import sessionmaker, declarative_base, Session
from sqlalchemy.exc import OperationalError

# 1. Resolve project-relative SQLite database file path
BACKEND_DIR = Path(__file__).resolve().parent.parent
DEFAULT_DB_PATH = BACKEND_DIR / "veraplate.db"
DEFAULT_SQLITE_URL = f"sqlite:///{DEFAULT_DB_PATH.as_posix()}"

def get_database_url() -> str:
    """
    Returns the configured database URL.
    Defaults to project-relative SQLite demo database if DATABASE_URL is not set.
    """
    return os.getenv("DATABASE_URL", DEFAULT_SQLITE_URL)

def create_db_engine(database_url: str = None):
    """
    Creates and configures an SQLAlchemy engine.
    Supports SQLite with check_same_thread=False and validates PostgreSQL connectivity
    without silently falling back to SQLite if PostgreSQL fails.
    """
    url = database_url or get_database_url()

    if url.startswith("sqlite"):
        return create_engine(
            url,
            connect_args={"check_same_thread": False},
            echo=False
        )
    elif url.startswith(("postgresql", "postgres")):
        try:
            engine = create_engine(
                url,
                pool_pre_ping=True,
                pool_size=5,
                max_overflow=10,
                echo=False
            )
            # Verify connection immediately; fail explicitly rather than silently falling back
            with engine.connect() as conn:
                conn.execute(text("SELECT 1"))
            return engine
        except (OperationalError, ModuleNotFoundError, ImportError, Exception) as exc:
            raise ConnectionError(
                f"Failed to connect to configured PostgreSQL database: {exc}. "
                "Verify that a compatible PostgreSQL DBAPI driver (such as psycopg2 or psycopg) is installed, "
                "and verify your DATABASE_URL, network connectivity, and PostgreSQL service status."
            ) from exc
    else:
        return create_engine(url, echo=False)

# Singleton application engine and session factory
DATABASE_URL = get_database_url()
engine = create_db_engine(DATABASE_URL)
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)

# Declarative Base for models
Base = declarative_base()

def get_db() -> Generator[Session, None, None]:
    """
    FastAPI dependency yielding a database session per request.
    Ensures transactions are rolled back on error and sessions are closed.
    """
    db = SessionLocal()
    try:
        yield db
    except Exception:
        db.rollback()
        raise
    finally:
        db.close()

def init_db(target_engine=None) -> None:
    """
    Safely creates all database tables defined in Base metadata if they do not exist.
    Does not drop, overwrite, or reset existing tables or data.
    """
    engine_to_use = target_engine or engine
    Base.metadata.create_all(bind=engine_to_use)
