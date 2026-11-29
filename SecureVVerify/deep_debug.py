import os
from backend.services.blockchain_adapter import BlockchainAdapter, PrivacyModule
from backend.services.verification_service import load_abi, get_blockchain_adapter, get_privacy_module

def test_flow():
    print("--- Testing Full Flow ---")
    try:
        # Use the same dependency functions as the backend
        adapter = get_blockchain_adapter()
        privacy = get_privacy_module()
        
        plate = "ABC-1234"
        print(f"Input Plate: {plate}")
        
        protected_id = privacy.generate_protected_identifier(plate)
        print(f"Protected ID: {protected_id.hex()}")
        
        status_code = adapter.get_vehicle_status(protected_id)
        print(f"Blockchain Status Code: {status_code}")
        
    except Exception as e:
        print(f"EXCEPTION CAUGHT: {type(e).__name__} | {str(e)}")
        import traceback
        traceback.print_exc()

if __name__ == "__main__":
    test_flow()
