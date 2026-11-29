"""
Cryptographic subpackage for Person 3.
Provides Hashing, Salted Commitments, Persistent Nonces, and AES-256-GCM Encryption.
"""

from svv_person3.crypto.hashing import (
    compute_sha256,
    compute_hmac_sha256,
    generate_protected_identifier,
    canonicalize_plate_for_hashing,
    constant_time_compare,
)
from svv_person3.crypto.commitment import (
    generate_commitment_salt,
    canonicalize_timestamp,
    build_canonical_commitment_preimage,
    generate_salted_commitment,
    reconstruct_and_verify_commitment,
)
from svv_person3.crypto.nonce_manager import (
    NonceManager,
    IssuedNonce,
    NonceError,
    NonceReplayError,
    UnknownNonceError,
    ReplayedNonceError,
    ExpiredNonceError,
    MalformedNonceError,
    NonceStoreError,
    NonceStoreLockError,
)
from svv_person3.crypto.encryption import (
    encrypt_audit_payload,
    decrypt_audit_payload,
    EncryptedAuditPayload,
    EncryptionError,
    MissingEncryptionKeyError,
    InvalidKeyLengthError,
    InvalidPlaintextError,
    InvalidIVError,
    InvalidTagError,
    InvalidCiphertextError,
    MalformedEncryptedPayloadError,
    PayloadAuthenticationError,
    AuditDecryptionError,
)

__all__ = [
    "compute_sha256",
    "compute_hmac_sha256",
    "generate_protected_identifier",
    "canonicalize_plate_for_hashing",
    "constant_time_compare",
    "generate_commitment_salt",
    "canonicalize_timestamp",
    "build_canonical_commitment_preimage",
    "generate_salted_commitment",
    "reconstruct_and_verify_commitment",
    "NonceManager",
    "IssuedNonce",
    "NonceError",
    "NonceReplayError",
    "UnknownNonceError",
    "ReplayedNonceError",
    "ExpiredNonceError",
    "MalformedNonceError",
    "NonceStoreError",
    "NonceStoreLockError",
    "encrypt_audit_payload",
    "decrypt_audit_payload",
    "EncryptedAuditPayload",
    "EncryptionError",
    "MissingEncryptionKeyError",
    "InvalidKeyLengthError",
    "InvalidPlaintextError",
    "InvalidIVError",
    "InvalidTagError",
    "InvalidCiphertextError",
    "MalformedEncryptedPayloadError",
    "PayloadAuthenticationError",
    "AuditDecryptionError",
]


