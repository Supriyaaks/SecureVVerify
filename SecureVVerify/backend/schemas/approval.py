from pydantic import BaseModel, Field, ConfigDict
from typing import Optional, List

class ProposalCreate(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    registration_number: str = Field(..., alias="registrationNumber", description="Plate number being modified")
    action_type: str = Field(..., alias="actionType", description="STATUS_REVOCATION, STATUS_SUSPENSION, etc.")
    proposed_status: str = Field(..., alias="proposedStatus", description="Target status: REVOKED, SUSPENDED, ACTIVE")
    justification: str = Field(..., description="Reason for the proposed change")
    nonce: str = Field(..., description="Mandatory fresh single-use nonce token for replay protection")

class ApprovalVoteRequest(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    decision: str = Field("APPROVE", pattern="^(APPROVE|REJECT)$", description="Officer decision: APPROVE or REJECT")
    nonce: str = Field(..., description="Mandatory fresh single-use nonce token for replay protection")
    private_key: Optional[str] = Field(None, alias="privateKey", description="Optional approver private key for on-chain signing")

class RevocationRequest(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    nonce: str = Field(..., description="Mandatory fresh single-use nonce token for replay protection")
    justification: Optional[str] = Field("Administrative revocation initiated by RTO enforcement desk.")

class PendingApprovalResponse(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    id: str
    actionType: str
    registrationNumber: str
    proposedBy: str
    proposerRole: str
    proposedAt: str
    currentStatus: str
    proposedStatus: str
    justification: str
    requiredApprovals: int = 2
    totalApprovers: int = 3
    currentApprovals: List[str] = []
    rejections: List[str] = []
    status: str # PENDING, APPROVED, REJECTED, EXECUTED
    onChainProposalId: Optional[int] = None
    isExecuted: bool = False
    txHash: Optional[str] = None
