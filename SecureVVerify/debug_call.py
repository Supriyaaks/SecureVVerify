from web3 import Web3
import os
import hashlib

def test_blockchain():
    rpc_url = "http://127.0.0.1:8545"
    registry_address = "0xA51c1fc2f0D1a1b8494Ed1FE312d7C3a78Ed91C0"
    
    # Mimic the backend's ABI loading
    import json
    with open("C:/Users/WCT/Desktop/InvalidVehicle/contracts/artifacts/contracts/RegistrationRegistry.sol/RegistrationRegistry.json", 'r') as f:
        abi = json.load(f)['abi']
        
    w3 = Web3(Web3.HTTPProvider(rpc_url))
    contract = w3.eth.contract(address=Web3.to_checksum_address(registry_address), abi=abi)
    
    # Mimic the privacy module
    salt = "default_academic_salt_2026"
    plate = "ABC-1234"
    normalized = plate.upper().replace(" ", "").replace("-", "")
    message = f"{normalized}:{salt}".encode('utf-8')
    protected_id = hashlib.sha256(message).digest()
    
    print(f"Testing with protected_id: {protected_id.hex()}")
    try:
        status = contract.functions.getStatus(protected_id).call()
        print(f"Status: {status}")
    except Exception as e:
        print(f"EXCEPTION: {type(e).__name__} | {str(e)}")

if __name__ == "__main__":
    test_blockchain()
