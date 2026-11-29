import hashlib
import os
import re
from typing import Tuple, Optional, Any, Dict
from web3 import Web3
from fastapi import HTTPException

class BlockchainError(Exception):
    """Base exception for blockchain interaction failures."""
    def __init__(self, message: str, tx_hash: Optional[str] = None):
        super().__init__(message)
        self.tx_hash = tx_hash

class BlockchainRpcError(BlockchainError):
    """Raised when broadcasting a transaction fails at the RPC / node level."""
    pass

class BlockchainTimeoutError(BlockchainError):
    """Raised when a transaction was broadcast, but receipt wait timed out."""
    pass

class BlockchainRevertError(BlockchainError):
    """Raised when a transaction was mined but execution reverted (status == 0)."""
    pass

class PrivacyModule:
    """
    Handles the generation of protected identifiers to preserve vehicle privacy.
    """
    def __init__(self, salt: str = None):
        # In production, this salt would be stored in a secure vault
        self.salt = salt or os.getenv("VERAPLATE_SECRET_SALT", "default_academic_salt_2026")

    def generate_protected_identifier(self, registration_number: str) -> bytes:
        """
        Creates a salted commitment hash of the registration number.
        Strips all non-alphanumeric characters and converts to uppercase for uniform derivation.
        """
        normalized = re.sub(r'[^a-zA-Z0-9]', '', registration_number).upper()
        message = f"{normalized}:{self.salt}".encode('utf-8')
        return hashlib.sha256(message).digest()

class BlockchainAdapter:
    """
    Adapter to connect the FastAPI backend to the EVM-compatible blockchain.
    Enforces verified transaction receipt confirmation (receipt.status == 1)
    and distinct handling of timeouts, reverts, and RPC errors.
    """
    def __init__(
        self,
        rpc_url: str,
        registry_address: str,
        governance_address: str,
        abi_registry: list,
        abi_governance: list,
        default_timeout: int = 15
    ):
        self.rpc_url = rpc_url
        self.w3 = Web3(Web3.HTTPProvider(rpc_url))
        self.registry_address = Web3.to_checksum_address(registry_address)
        self.governance_address = Web3.to_checksum_address(governance_address)
        self.default_timeout = int(os.getenv("BLOCKCHAIN_TX_TIMEOUT", str(default_timeout)))

        self.registry_contract = self.w3.eth.contract(address=self.registry_address, abi=abi_registry)
        self.governance_contract = self.w3.eth.contract(address=self.governance_address, abi=abi_governance)

    def is_connected(self) -> bool:
        """Checks if the Web3 provider is connected to an active node."""
        try:
            return bool(self.w3.is_connected())
        except Exception:
            return False

    def get_vehicle_status(self, protected_id: bytes) -> int:
        """
        Queries the RegistrationRegistry for the current status of a vehicle.
        """
        try:
            status = self.registry_contract.functions.getStatus(protected_id).call()
            return status
        except Exception as e:
            raise HTTPException(status_code=503, detail=f"Blockchain error: {str(e)}")

    def _broadcast_and_wait_receipt(self, signed_txn: Any, timeout: Optional[int] = None) -> str:
        """
        Broadcasts raw transaction and awaits receipt confirmation.
        Verifies receipt.status == 1 before declaring confirmed success.
        Raises:
            BlockchainRpcError: if broadcast or node call fails
            BlockchainTimeoutError: if broadcast succeeded but receipt wait timed out
            BlockchainRevertError: if transaction was mined but reverted on-chain (status == 0)
        """
        effective_timeout = timeout or self.default_timeout

        try:
            raw_tx = getattr(signed_txn, "raw_transaction", None) or getattr(signed_txn, "rawTransaction", None) or signed_txn
            tx_raw = self.w3.eth.send_raw_transaction(raw_tx)
            tx_hash = tx_raw.hex() if hasattr(tx_raw, "hex") else str(tx_raw)
            if not tx_hash.startswith("0x"):
                tx_hash = f"0x{tx_hash}"
        except Exception as e:
            raise BlockchainRpcError(f"RPC transaction broadcast failed: {str(e)}")

        try:
            from web3.exceptions import TimeExhausted
            receipt = self.w3.eth.wait_for_transaction_receipt(tx_raw, timeout=effective_timeout)
        except TimeExhausted:
            raise BlockchainTimeoutError(
                f"Transaction broadcast with hash {tx_hash}, but receipt timed out after {effective_timeout}s.",
                tx_hash=tx_hash
            )
        except Exception as e:
            err_str = str(e).lower()
            if "time" in err_str or "timeout" in err_str:
                raise BlockchainTimeoutError(
                    f"Transaction broadcast with hash {tx_hash}, but receipt timed out: {str(e)}",
                    tx_hash=tx_hash
                )
            raise BlockchainRpcError(
                f"Receipt retrieval failed for broadcast transaction ({tx_hash}): {str(e)}",
                tx_hash=tx_hash
            )

        if not receipt or receipt.get("status") != 1:
            raise BlockchainRevertError(
                f"Transaction {tx_hash} mined but reverted on-chain (receipt status != 1).",
                tx_hash=tx_hash
            )

        return tx_hash

    def propose_status_change(
        self,
        private_key: str,
        protected_id: bytes,
        new_status: int,
        timeout: Optional[int] = None
    ) -> str:
        """
        Submits a proposal to change a vehicle's status via the Governance contract.
        Requires APPROVER_ROLE. Confirms receipt status == 1.
        """
        account = self.w3.eth.account.from_key(private_key)
        nonce = self.w3.eth.get_transaction_count(account.address)

        txn = self.governance_contract.functions.proposeChange(
            protected_id,
            new_status
        ).build_transaction({
            'from': account.address,
            'nonce': nonce,
            'gas': 200000,
            'gasPrice': self.w3.to_wei('20', 'gwei')
        })

        signed_txn = self.w3.eth.account.sign_transaction(txn, private_key)
        return self._broadcast_and_wait_receipt(signed_txn, timeout=timeout)

    def register_vehicle(
        self,
        private_key: str,
        protected_id: bytes,
        status: int = 1,
        timeout: Optional[int] = None
    ) -> str:
        """
        Registers a vehicle directly on-chain via RegistrationRegistry contract.
        Requires DEFAULT_ADMIN_ROLE on the calling account. Confirms receipt status == 1.
        """
        account = self.w3.eth.account.from_key(private_key)
        nonce = self.w3.eth.get_transaction_count(account.address)

        txn = self.registry_contract.functions.registerVehicle(
            protected_id,
            status
        ).build_transaction({
            'from': account.address,
            'nonce': nonce,
            'gas': 250000,
            'gasPrice': self.w3.to_wei('20', 'gwei')
        })

        signed_txn = self.w3.eth.account.sign_transaction(txn, private_key)
        return self._broadcast_and_wait_receipt(signed_txn, timeout=timeout)

    def cast_approval_vote(
        self,
        private_key: str,
        proposal_id: int,
        timeout: Optional[int] = None
    ) -> str:
        """
        Casts a vote for a proposal on Governance contract.
        Requires APPROVER_ROLE. Confirms receipt status == 1.
        """
        account = self.w3.eth.account.from_key(private_key)
        nonce = self.w3.eth.get_transaction_count(account.address)

        txn = self.governance_contract.functions.castVote(proposal_id).build_transaction({
            'from': account.address,
            'nonce': nonce,
            'gas': 100000,
            'gasPrice': self.w3.to_wei('20', 'gwei')
        })

        signed_txn = self.w3.eth.account.sign_transaction(txn, private_key)
        return self._broadcast_and_wait_receipt(signed_txn, timeout=timeout)

    def execute_proposal(
        self,
        private_key: str,
        proposal_id: int,
        timeout: Optional[int] = None
    ) -> str:
        """
        Executes an approved proposal on Governance contract once 2-of-3 threshold is reached.
        Requires APPROVER_ROLE. Confirms receipt status == 1.
        Includes idempotency guard: detects if already executed on-chain to handle safe retries.
        """
        # Idempotency check: inspect proposal state on-chain
        try:
            prop_data = self.governance_contract.functions.proposals(proposal_id).call()
            # Struct: (bytes32 protectedIdentifier, uint8 newStatus, uint256 voteCount, bool executed)
            if len(prop_data) >= 4 and prop_data[3] is True:
                return "ALREADY_EXECUTED_ON_CHAIN"
        except Exception:
            pass

        account = self.w3.eth.account.from_key(private_key)
        nonce = self.w3.eth.get_transaction_count(account.address)

        txn = self.governance_contract.functions.executeProposal(proposal_id).build_transaction({
            'from': account.address,
            'nonce': nonce,
            'gas': 250000,
            'gasPrice': self.w3.to_wei('20', 'gwei')
        })

        signed_txn = self.w3.eth.account.sign_transaction(txn, private_key)
        return self._broadcast_and_wait_receipt(signed_txn, timeout=timeout)

    def get_proposal_count(self) -> int:
        """Returns total proposals created on-chain."""
        try:
            return self.governance_contract.functions.proposalCount().call()
        except Exception as e:
            raise HTTPException(status_code=503, detail=f"Failed to query proposal count: {str(e)}")

    def get_vote_count(self, proposal_id: int) -> int:
        """Returns number of votes cast for a proposal."""
        try:
            return self.governance_contract.functions.getVoteCount(proposal_id).call()
        except Exception as e:
            raise HTTPException(status_code=503, detail=f"Failed to query vote count: {str(e)}")
