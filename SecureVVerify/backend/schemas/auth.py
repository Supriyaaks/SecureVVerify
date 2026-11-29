from pydantic import BaseModel, Field
from typing import Optional

class TokenRequest(BaseModel):
    username: str = Field(..., description="Officer identifier or username")
    password: str = Field(..., description="Officer secret password")

class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    role: str
    username: str
    expires_in: int
