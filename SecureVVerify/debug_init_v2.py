import os
from backend.services.blockchain_adapter import BlockchainAdapter
from backend.services.verification_service import load_abi

try:
    adapter = BlockchainAdapter(
        rpc_url=os.getenv("RPC_URL", "http://127.0.0.1:8545"),
        registry_address=os.getenv("REGISTRY_ADDRESS", "0xA51c1fc2f0D1a1b8494Ed1FE312d7C3a78Ed91C0"),
        governance_address=os.getenv("GOVERNANCE_ADDRESS", "0x0DCd1Bf9A1b36cE34237eEaFef220932846BCD82"),
        abi_registry=load_abi("RegistrationRegistry.sol"),
        abi_governance=load_abi("Governance.sol")
    )
    print(f"RPC URL: {adapter.w3.provider.endpoint_uri}")
    print(f"Registry Address: {adapter.registry_address}")
    print(f"Connected: {adapter.w3.is_connected()}")
    print(f"Registry ABI loaded: {len(adapter.registry_contract.abi) > 0}")
except Exception as e:
    print(f"Init Error: {e}")
