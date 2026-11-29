# Judge QA: VeraPlate Technical FAQ

## General Project
**1. What is the primary goal of VeraPlate?**
To provide a way to verify if a vehicle is legally registered and in good standing without exposing the raw registration number to the entire verification pipeline, using blockchain for an immutable registry.

**2. Why is this project novel compared to a standard database lookup?**
It introduces a privacy layer where the registry is based on cryptographic commitments (hashes) rather than plain text, and uses a decentralized consensus (multi-sig) for status updates to prevent single-point-of-failure or unauthorized record tampering.

## Technical Implementation
**3. Why is OCR used instead of just manual entry?**
To minimize human error during enforcement checks and to speed up the verification process in real-world scenarios (e.g., checkpoints).

**4. How does the "Privacy-Preserving" part actually work?**
The system uses a salted SHA-256 hash of the plate number. The blockchain only stores this hash. When verifying, the backend hashes the input plate and asks the blockchain: "Does this hash exist and what is its status?" The raw plate never leaves the backend.

**5. What happens if a plate is not found in the registry?**
The blockchain returns a status of `0` (`UNKNOWN`). The frontend maps this to "Unregistered / Unmatched Identifier," advising caution as it may be a counterfeit or newly issued plate.

**6. Why use a local Hardhat network instead of a public testnet?**
For the purpose of this academic prototype, Hardhat provides a controlled, zero-cost environment with instant block times, making the demo reliable and fast without requiring external gas funds.

**7. What is the "2-of-3" multi-sig workflow?**
Sensitive actions (like revoking a registration) cannot be done by one person. Two out of three authorized RTO officers must digitally sign the transaction for it to be executed on-chain.

## Error Handling & Edge Cases
**8. How do you handle low-quality OCR images?**
The system detects low confidence scores or "blurry" flags. If the confidence is too low, the UI prompts the user to either retake the photo or use Manual Entry.

**9. What is the difference between "Suspended" and "Revoked" status?**
- **Suspended**: Temporary (e.g., expired fitness certificate, pending fine).
- **Revoked**: Permanent (e.g., vehicle stolen, legally scrapped, or fraudulent).

**10. What happens if the backend is offline?**
The frontend includes a connectivity check. If the API is unreachable, it displays a "Service Unavailable" error rather than silently failing or showing empty data.

## Demo vs. Production
**11. How would this be deployed in a real-world production environment?**
The local Hardhat node would be replaced by a Consortium Blockchain (e.g., Hyperledger Fabric) or a Public L2. The backend would be hosted on secure cloud infrastructure with managed secrets for the salt.

**12. Are the blockchain transaction hashes in the demo real?**
In the current prototype, the transaction hashes displayed in the result card are simulated to show where actual on-chain proofs would appear in a live deployment.

**13. How do you ensure the salt for the hashing remains secure?**
In production, the salt would be stored in a Hardware Security Module (HSM) or a secure Vault, accessible only to the authorized backend service.

**14. Why is the frontend timeout set to 30 seconds?**
OCR processing, especially with larger images or slower CPUs, can take several seconds. 30 seconds ensures the request doesn't abort while the `easyocr` model is still processing.

**15. What is the complexity of the registration lookup?**
The lookup is $O(1)$ on the blockchain (a simple mapping lookup by hash), making it extremely efficient regardless of the number of registered vehicles.
