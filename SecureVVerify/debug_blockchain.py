import os
import json
from web3 import Web3

def debug():
    rpc_url = "http://127.0.0.1:8545"
    registry_address = "0xa85233C63b9Ee964Add6F2cffe00Fd84eb32338f"
    governance_address = "0x4A679253410272dd5232B3Ff7cF5dbB88f295319"
    
    print(f"Testing RPC: {rpc_url}")
    try:
        w3 = Web3(Web3.HTTPProvider(rpc_url))
        if w3.is_connected():
            print("RPC Connected")
        else:
            print("RPC Not Connected")
            return
    except Exception as e:
        print(f"RPC Connection Error: {e}")
        return

    print(f"Testing Registry Address: {registry_address}")
    try:
        code = w3.eth.get_code(registry_address)
        if code != b'' and code != '0x':
            print("Registry Contract Code Found")
        else:
            print("No Registry Contract Code Found at this address")
    except Exception as e:
        print(f"Error checking Registry code: {e}")

    print(f"Testing Governance Address: {governance_address}")
    try:
        code = w3.eth.get_code(governance_address)
        if code != b'' and code != '0x':
            print("Governance Contract Code Found")
        else:
            print("No Governance Contract Code Found at this address")
    except Exception as e:
        print(f"Error checking Governance code: {e}")

    # Check ABI loading
    print("\nTesting ABI loading...")
    for contract in ["RegistrationRegistry", "Governance"]:
        # Adjust path to match actual folder structure
        path = f"C:/Users/WCT/Desktop/InvalidVehicle/contracts/artifacts/contracts/{contract}.sol/{contract}.json"
        try:
            with open(path, 'r') as f:
                data = json.load(f)
                print(f"Loaded ABI for {contract} from {path}")
        except Exception as e:
            print(f"Failed to load ABI for {contract}: {e}")

if __name__ == "__main__":
    debug()
