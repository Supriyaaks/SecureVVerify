# SecureVVerify — Person 4 (Blockchain and Smart Contract Verification Layer)

Blockchain, Smart Contract, Ethers.js Service, and Person 3 Integration Layer for **SecureVVerify**.

> **Status:** Phases 1–6 implemented and verified (**73 passing, 0 failing** tests).

## Project Structure

```text
SVV_Person4/
├── contracts/
│   ├── EnvironmentCheck.sol
│   ├── VerificationProofRegistry.sol
│   └── MultisigGovernance.sol
├── scripts/
│   └── deploy.js
├── src/
│   ├── config/ (network.js, blockchainConfig.js)
│   ├── types/ (blockchain.js)
│   ├── utils/ (validation.js)
│   └── services/
│       ├── providerService.js
│       ├── transactionManager.js
│       ├── registryService.js
│       ├── governanceService.js
│       ├── eventHistoryService.js
│       ├── person3Adapter.js
│       ├── integrationWorkflow.js
│       └── index.js
├── test/
│   ├── EnvironmentCheck.test.js
│   ├── VerificationProofRegistry.test.js
│   ├── MultisigGovernance.test.js
│   ├── BlockchainServices.test.js
│   ├── SecurityAdversarial.test.js
│   └── Person3Integration.test.js
└── docs/
    ├── ARCHITECTURE.md
    ├── ALGORITHMS.md
    ├── WORKFLOW.md
    ├── API_CONTRACT.md
    └── TEST_REPORT.md
```

## Documentation

- [docs/API_CONTRACT.md](file:///C:/Users/WCT/Documents/SVV_Person4/docs/API_CONTRACT.md) — Exact Person 3 (`SVV-P3-P4-v1.0`) to Person 4 contract & mapping
- [docs/ARCHITECTURE.md](file:///C:/Users/WCT/Documents/SVV_Person4/docs/ARCHITECTURE.md)
- [docs/WORKFLOW.md](file:///C:/Users/WCT/Documents/SVV_Person4/docs/WORKFLOW.md)
- [docs/ALGORITHMS.md](file:///C:/Users/WCT/Documents/SVV_Person4/docs/ALGORITHMS.md)
- [docs/TEST_REPORT.md](file:///C:/Users/WCT/Documents/SVV_Person4/docs/TEST_REPORT.md)

## Commands

```bash
npm install
npx hardhat compile
npx hardhat test
npx hardhat node
npx hardhat run scripts/deploy.js --network localhost
```
