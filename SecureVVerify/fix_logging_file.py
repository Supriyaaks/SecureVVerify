import os
from backend.services.blockchain_adapter import BlockchainAdapter
from backend.services.verification_service import load_abi

# Let's test the logic in a script first to see if it fails here.
def test():
    adapter = BlockchainAdapter(
        rpc_url="http://127.0.0.1:8545",
        registry_address="0xA51c1fc2f0D1a1b8494Ed1FE312d7C3a78Ed91C0",
        governance_address="0x0DCd1Bf9A1b36cE34237eEaFef220932846BCD82",
        abi_registry=load_abi("RegistrationRegistry.sol"),
        abi_governance=load_abi("Governance.sol")
    )
    protected_id = bytes.fromhex("43c725e878808ce633b0a01f66e3c5b973dfb80c3346c3d9a52bca090321b3ba")
    try:
        status = adapter.get_vehicle_status(protected_id)
        print(f"Status: {status}")
    except Exception as e:
        print(f"Caught: {e}")

test()
