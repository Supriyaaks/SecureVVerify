"""
Central Configuration & Environment Loader for VeraPlate Backend
Pure-standard-library implementation ensuring seamless .env file discovery
without requiring external third-party dependencies.
"""

import os
from pathlib import Path
from typing import Optional


def load_dotenv_safe() -> Optional[Path]:
    """
    Discovers and loads .env from the project root or backend directory.
    Never overwrites variables already set in the live environment.
    """
    base_dir = Path(__file__).resolve().parents[2]
    backend_dir = base_dir / "backend"

    candidate_paths = [
        backend_dir / ".env",
        base_dir / ".env",
        Path.cwd() / ".env"
    ]

    for p in candidate_paths:
        if p.is_file():
            try:
                with open(p, "r", encoding="utf-8") as f:
                    for line in f:
                        line = line.strip()
                        if line and not line.startswith("#") and "=" in line:
                            key, val = line.split("=", 1)
                            key = key.strip()
                            val = val.strip()
                            # Strip surrounding quotes
                            if (val.startswith('"') and val.endswith('"')) or (val.startswith("'") and val.endswith("'")):
                                val = val[1:-1]
                            if key and key not in os.environ:
                                os.environ[key] = val
                return p
            except Exception:
                pass
    return None


# Execute loading immediately upon module import
loaded_env_path = load_dotenv_safe()
