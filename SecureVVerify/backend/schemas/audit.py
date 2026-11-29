from pydantic import BaseModel, Field, ConfigDict
from typing import Optional

class AuditLogResponse(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    id: int
    eventType: str
    requestReference: Optional[str] = None
    actorRole: str
    actorId: Optional[str] = None
    status: str
    details: Optional[str] = None
    timestamp: str
