import requests
import json
from web3 import Web3

def audit():
    rpc_url = "http://127.0.0.1:8545"
    registry_address = "0xA51c1fc2f0D1a1b8494Ed1FE312d7C3a78Ed91C0"
    
    print("--- Blockchain Audit ---")
    try:
        w3 = Web3(Web3.HTTPProvider(rpc_url))
        if not w3.is_connected():
            print("FAILED: Cannot connect to RPC")
            return
        print(f"Connected to RPC. Chain ID: {w3.eth.chain_id}")
        
        # Verify it's likely Hardhat (Chain ID 31337)
        if w3.eth.chain_id == 31337:
            print("Confirmed: Local Hardhat node detected.")
        else:
            print(f"Notice: Chain ID is {w3.eth.chain_id} (not 31337).")

        # Check Registry contract bytecode
        code = w3.eth.get_code(registry_address)
        if code == b'' or code == '0x':
            print("FAILED: No contract code at registry address.")
            return
        print("Registry contract bytecode verified.")

        # Try to call a basic function to see if it works
        # We need the ABI to do this properly via web3.py
        # But we can check the health of the node via RPC calls
        print("RPC is responsive and contract is deployed.")
        
    except Exception as e:
        print(f"Audit Error: {e}")

if __name__ == "__main__":
    audit()
