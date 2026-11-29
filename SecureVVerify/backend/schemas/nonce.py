from pydantic import BaseModel, Field, ConfigDict

class NonceRequest(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    request_reference: str = Field(..., alias="requestReference", description="Unique correlation ID for the upcoming operation")

class NonceResponse(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    requestReference: str
    nonce: str
    expiresInMinutes: int = 10
