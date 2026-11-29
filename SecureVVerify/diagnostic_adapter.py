import hashlib
import os
from typing import Tuple, Optional
from web3 import Web3
from fastapi import HTTPException

class PrivacyModule:
    def __init__(self, salt: str = None):
        self.salt = salt or os.getenv("VERAPLATE_SECRET_SALT", "default_academic_salt_2026")

    def generate_protected_identifier(self, registration_number: str) -> bytes:
        normalized = registration_number.upper().replace(" ", "").replace("-", "")
        message = f"{normalized}:{self.salt}".encode('utf-8')
        return hashlib.sha256(message).digest()

class BlockchainAdapter:
    def __init__(self, rpc_url: str, registry_address: str, governance_address: str, abi_registry: list, abi_governance: list):
        self.w3 = Web3(Web3.HTTPProvider(rpc_url))
        self.registry_address = Web3.to_checksum_address(registry_address)
        self.governance_address = Web3.to_checksum_address(governance_address)
        self.registry_contract = self.w3.eth.contract(address=self.registry_address, abi=abi_registry)
        self.governance_contract = self.w3.eth.contract(address=self.governance_address, abi=abi_governance)

    def get_vehicle_status(self, protected_id: bytes) -> int:
        try:
            status = self.registry_contract.functions.getStatus(protected_id).call()
            return status
        except Exception as e:
            # TEMPORARILY EXPOSE ERROR FOR DIAGNOSIS
            raise HTTPException(status_code=503, detail=f"Blockchain error: {str(e)}")
