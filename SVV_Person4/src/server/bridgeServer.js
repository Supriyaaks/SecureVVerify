const crypto = require("node:crypto");
const http = require("node:http");
const { ethers } = require("ethers");
const {
  createBlockchainServices,
  IntegrationWorkflowService,
  tryDecodeCustomError,
} = require("../services");
const { createSignerFromPrivateKey } = require("../services/providerService");
const { INTEGRATION_STATUSES, ERROR_CODES, BlockchainServiceError } = require("../types/blockchain");
const {
  assertValidAddress,
  assertValidBytes32,
  assertValidProposalId,
  assertNonEmptyString,
} = require("../utils/validation");

const DEFAULT_HOST = "127.0.0.1";
const DEFAULT_PORT = 8004;
const MAX_BODY_BYTES = 1024 * 1024; // 1 MB bounded JSON payload

const FORBIDDEN_INPUT_KEYS = new Set([
  "registration_number",
  "registrationNumber",
  "plate_number",
  "plateNumber",
  "private_key",
  "privateKey",
  "signer",
  "rpc_url",
  "rpcUrl",
]);

function constantTimeKeyMatch(provided, expected) {
  if (typeof provided !== "string" || typeof expected !== "string") {
    return false;
  }
  if (!provided || !expected) {
    return false;
  }
  const providedDigest = crypto.createHash("sha256").update(provided, "utf8").digest();
  const expectedDigest = crypto.createHash("sha256").update(expected, "utf8").digest();
  return crypto.timingSafeEqual(providedDigest, expectedDigest);
}

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(body, "utf8"),
    "Cache-Control": "no-store",
  });
  res.end(body);
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;

    req.on("data", (chunk) => {
      total += chunk.length;
      if (total > MAX_BODY_BYTES) {
        reject(new BlockchainServiceError(ERROR_CODES.INVALID_INPUT, "Request body exceeds maximum size"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });

    req.on("end", () => {
      const raw = Buffer.concat(chunks).toString("utf8").trim();
      if (!raw) {
        resolve({});
        return;
      }
      try {
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
          reject(new BlockchainServiceError(ERROR_CODES.INVALID_INPUT, "Request body must be a JSON object"));
          return;
        }
        for (const key of Object.keys(parsed)) {
          if (FORBIDDEN_INPUT_KEYS.has(key)) {
            reject(
              new BlockchainServiceError(
                ERROR_CODES.INVALID_INPUT,
                `Forbidden bridge input field: ${key}`
              )
            );
            return;
          }
        }
        resolve(parsed);
      } catch {
        reject(new BlockchainServiceError(ERROR_CODES.INVALID_INPUT, "Malformed JSON request body"));
      }
    });

    req.on("error", () => {
      reject(new BlockchainServiceError(ERROR_CODES.UNKNOWN_ERROR, "Failed to read request body"));
    });
  });
}

function sanitizePerson3OutputForBridge(rawPayload) {
  if (!rawPayload || typeof rawPayload !== "object" || Array.isArray(rawPayload)) {
    throw new BlockchainServiceError(
      ERROR_CODES.PERSON3_INVALID_RESPONSE,
      "person3_output must be a JSON object"
    );
  }
  const p2 = rawPayload.person2_response;
  if (!p2 || typeof p2 !== "object" || Array.isArray(p2)) {
    throw new BlockchainServiceError(
      ERROR_CODES.PERSON3_INVALID_RESPONSE,
      "person3_output.person2_response is required"
    );
  }
  const regVal = typeof p2.registration_number === "string" ? p2.registration_number.trim() : "";
  if (regVal !== "" && regVal !== "[REDACTED]") {
    throw new BlockchainServiceError(
      ERROR_CODES.INVALID_INPUT,
      "Bridge refuses unredacted registration_number; Gateway must redact plate before sending"
    );
  }

  return {
    ...rawPayload,
    person2_response: {
      ...p2,
      registration_number: "[REDACTED]",
    },
  };
}

/**
 * Verifies that all three configured approver signers are pairwise distinct
 * and match the live MultisigGovernance on-chain approver slots 1-to-1.
 */
async function verifyGovernanceAlignment({
  governanceService,
  approverSlotSigners,
  expectedEnvAddresses = {},
  registryAddress,
  governanceAddress,
}) {
  const slotBindings = {};
  const seenAddresses = new Set();

  // Resolve all 3 slot signer addresses and fetch on-chain approvers in parallel
  const slotNumbers = [1, 2, 3];
  const signers = slotNumbers.map((slot) => approverSlotSigners.get(slot));
  const missingIdx = signers.findIndex((s) => !s);
  if (missingIdx !== -1) {
    return {
      valid: false,
      reason: `Approver signer for slot ${slotNumbers[missingIdx]} is not configured on Person 4 bridge`,
      required_approvals: 2,
      registry_address: registryAddress || null,
      governance_address: governanceAddress || null,
      chain_approvers: [],
      slot_bindings: slotBindings,
    };
  }

  let resolvedAddresses;
  let rawChainApprovers;
  try {
    [resolvedAddresses, rawChainApprovers] = await Promise.all([
      Promise.all(signers.map((s) => s.getAddress())),
      governanceService.getApprovers(),
    ]);
  } catch (err) {
    return {
      valid: false,
      reason: `Unable to query on-chain MultisigGovernance approvers: ${err.message}`,
      required_approvals: 2,
      registry_address: registryAddress || null,
      governance_address: governanceAddress || null,
      chain_approvers: [],
      slot_bindings: slotBindings,
    };
  }

  for (let i = 0; i < slotNumbers.length; i += 1) {
    const slot = slotNumbers[i];
    const addr = assertValidAddress(resolvedAddresses[i], `approver_slot_${slot}`);
    const lower = addr.toLowerCase();
    if (seenAddresses.has(lower)) {
      return {
        valid: false,
        reason: `Duplicate approver signer address detected across configured slots`,
        required_approvals: 2,
        registry_address: registryAddress || null,
        governance_address: governanceAddress || null,
        chain_approvers: [],
        slot_bindings: slotBindings,
      };
    }
    seenAddresses.add(lower);

    const expectedAddr = expectedEnvAddresses[slot];
    if (expectedAddr) {
      const cleanExpected = assertValidAddress(expectedAddr, `APPROVER_${slot}_ADDRESS`);
      if (cleanExpected.toLowerCase() !== lower) {
        return {
          valid: false,
          reason: `Approver slot ${slot} signer address does not match APPROVER_${slot}_ADDRESS`,
          required_approvals: 2,
          registry_address: registryAddress || null,
          governance_address: governanceAddress || null,
          chain_approvers: [],
          slot_bindings: slotBindings,
        };
      }
    }

    slotBindings[String(slot)] = addr;
  }

  const chainApprovers = rawChainApprovers.map((a) => ethers.getAddress(a));

  if (chainApprovers.length !== 3) {
    return {
      valid: false,
      reason: `Expected 3 on-chain approvers, found ${chainApprovers.length}`,
      required_approvals: 2,
      registry_address: registryAddress || null,
      governance_address: governanceAddress || null,
      chain_approvers: chainApprovers,
      slot_bindings: slotBindings,
    };
  }

  for (const slot of slotNumbers) {
    const slotAddr = slotBindings[String(slot)];
    const expectedOnChain = chainApprovers[slot - 1];
    if (slotAddr.toLowerCase() !== expectedOnChain.toLowerCase()) {
      return {
        valid: false,
        reason: `Slot ${slot} wallet (${slotAddr}) does not match on-chain governance approver[${slot - 1}] (${expectedOnChain})`,
        required_approvals: 2,
        registry_address: registryAddress || null,
        governance_address: governanceAddress || null,
        chain_approvers: chainApprovers,
        slot_bindings: slotBindings,
      };
    }
  }

  const activeFlags = await Promise.all(
    slotNumbers.map((slot) => governanceService.isApprover(slotBindings[String(slot)]))
  );
  for (let i = 0; i < slotNumbers.length; i += 1) {
    if (!activeFlags[i]) {
      const slot = slotNumbers[i];
      const slotAddr = slotBindings[String(slot)];
      return {
        valid: false,
        reason: `Slot ${slot} wallet (${slotAddr}) is not an active APPROVER_ROLE on-chain`,
        required_approvals: 2,
        registry_address: registryAddress || null,
        governance_address: governanceAddress || null,
        chain_approvers: chainApprovers,
        slot_bindings: slotBindings,
      };
    }
  }

  return {
    valid: true,
    reason: null,
    required_approvals: 2,
    registry_address: registryAddress || null,
    governance_address: governanceAddress || null,
    chain_approvers: chainApprovers,
    slot_bindings: slotBindings,
  };
}

/**
 * Builds the Node.js HTTP server for Person 4 Blockchain Bridge.
 * Runtime dependencies are injected so automated tests can exercise both
 * unit-level auth failures and real Hardhat network E2E flows without mocks in production.
 */
function createBridgeServer({
  apiKey,
  getRuntimeContext,
}) {
  const server = http.createServer(async (req, res) => {
    const method = (req.method || "GET").toUpperCase();
    const parsedUrl = new URL(req.url || "/", "http://127.0.0.1");
    const pathname = parsedUrl.pathname;

    let ctx = null;

    try {
      if (method === "GET" && pathname === "/health") {
        return sendJson(res, 200, {
          status: "healthy",
          module: "Person 4 Blockchain Bridge",
        });
      }

      if (method === "GET" && pathname === "/ready") {
        try {
          ctx = await getRuntimeContext();
        } catch (err) {
          return sendJson(res, 503, {
            status: "not_ready",
            contract_aligned: false,
            reason: err.message || "Blockchain bridge runtime is not initialized",
          });
        }

        const alignment = await verifyGovernanceAlignment(ctx);
        if (!alignment.valid) {
          return sendJson(res, 503, {
            status: "not_ready",
            contract_aligned: false,
            registry_address: alignment.registry_address,
            governance_address: alignment.governance_address,
            reason: alignment.reason,
          });
        }

        return sendJson(res, 200, {
          status: "ready",
          contract_aligned: true,
          chain_id: ctx.chainId,
          registry_address: alignment.registry_address,
          governance_address: alignment.governance_address,
          required_approvals: 2,
        });
      }

      // All /api/v1/blockchain/* endpoints require valid server-to-server bridge API key
      if (!apiKey || typeof apiKey !== "string" || apiKey.trim().length < 16) {
        return sendJson(res, 503, {
          error_code: ERROR_CODES.INVALID_CONFIG,
          detail: "Person 4 bridge server API key is not configured.",
        });
      }

      const providedKey = req.headers["x-bridge-api-key"];
      if (!providedKey) {
        return sendJson(res, 401, {
          error_code: "UNAUTHORIZED",
          detail: "Missing bridge authentication credential.",
        });
      }
      if (!constantTimeKeyMatch(String(providedKey), apiKey)) {
        return sendJson(res, 403, {
          error_code: "FORBIDDEN",
          detail: "Invalid bridge authentication credential.",
        });
      }

      ctx = await getRuntimeContext();

      // GET /api/v1/blockchain/governance/approvers
      if (method === "GET" && pathname === "/api/v1/blockchain/governance/approvers") {
        const alignment = await verifyGovernanceAlignment(ctx);
        return sendJson(res, 200, alignment);
      }

      // POST /api/v1/blockchain/proposals/register
      if (method === "POST" && pathname === "/api/v1/blockchain/proposals/register") {
        const body = await readJsonBody(req);
        const sanitizedOutput = sanitizePerson3OutputForBridge(body.person3_output);

        const result = await ctx.integrationWorkflow.initiateRegistrationProposal({
          person3Output: sanitizedOutput,
          proposerSigner: ctx.proposerSigner,
        });

        const enriched = {
          ...result,
          contract_address: ctx.registryAddress || null,
          governance_address: ctx.governanceAddress || null,
        };

        if (result.blockchain_status === INTEGRATION_STATUSES.FAILED) {
          return sendJson(res, 502, enriched);
        }
        return sendJson(res, 200, enriched);
      }

      // POST /api/v1/blockchain/proposals/:proposalId/approve
      const approveMatch = pathname.match(/^\/api\/v1\/blockchain\/proposals\/([^/]+)\/approve$/);
      if (method === "POST" && approveMatch) {
        const proposalId = assertValidProposalId(decodeURIComponent(approveMatch[1]));
        const body = await readJsonBody(req);
        const operationHash = assertValidBytes32(body.operation_hash, "operation_hash");
        const slot = Number(body.approver_slot);
        if (!Number.isInteger(slot) || ![1, 2, 3].includes(slot)) {
          return sendJson(res, 422, {
            error_code: ERROR_CODES.INVALID_INPUT,
            detail: "approver_slot must be integer 1, 2, or 3",
          });
        }
        const expectedWallet = assertValidAddress(
          body.expected_wallet_address,
          "expected_wallet_address"
        );
        const gatewayUserId = assertNonEmptyString(body.gateway_user_id, "gateway_user_id");

        const alignment = await verifyGovernanceAlignment(ctx);
        if (!alignment.valid) {
          return sendJson(res, 409, {
            blockchain_status: INTEGRATION_STATUSES.FAILED,
            error_code: ERROR_CODES.INVALID_CONFIG,
            message: alignment.reason,
          });
        }

        const slotSigner = ctx.approverSlotSigners.get(slot);
        const actualAddr = ethers.getAddress(await slotSigner.getAddress());
        if (actualAddr.toLowerCase() !== expectedWallet.toLowerCase()) {
          return sendJson(res, 403, {
            blockchain_status: INTEGRATION_STATUSES.FAILED,
            error_code: ERROR_CODES.APPROVAL_REJECTED,
            message: `Authenticated Gateway approver wallet does not match slot ${slot} bridge signer.`,
          });
        }

        const alreadyApproved = await ctx.governanceService.hasApproverApproved(proposalId, actualAddr);
        if (alreadyApproved) {
          return sendJson(res, 409, {
            blockchain_status: INTEGRATION_STATUSES.FAILED,
            error_code: ERROR_CODES.APPROVAL_REJECTED,
            proposal_id: proposalId,
            operation_hash: operationHash,
            approver_slot: slot,
            approver_address: actualAddr,
            message: "Duplicate approval from the same approver wallet is rejected.",
          });
        }

        const proposalBefore = await ctx.governanceService.getProposal(proposalId);
        if (proposalBefore.operationHash.toLowerCase() !== operationHash.toLowerCase()) {
          return sendJson(res, 409, {
            blockchain_status: INTEGRATION_STATUSES.FAILED,
            error_code: ERROR_CODES.APPROVAL_REJECTED,
            message: "Provided operation_hash does not match on-chain proposal.",
          });
        }

        const resApprove = await ctx.integrationWorkflow.submitApproval({
          proposalId,
          operationHash,
          approverSigner: slotSigner,
          context: {
            verification_id: proposalBefore.verificationId,
            commitment_hash: proposalBefore.commitmentHash,
          },
        });

        const statusCode =
          resApprove.blockchain_status === INTEGRATION_STATUSES.FAILED ? 409 : 200;
        return sendJson(res, statusCode, {
          ...resApprove,
          approver_slot: slot,
          approver_address: actualAddr,
          gateway_user_id: gatewayUserId,
          contract_address: ctx.registryAddress || null,
          governance_address: ctx.governanceAddress || null,
        });
      }

      // POST /api/v1/blockchain/proposals/:proposalId/execute
      const executeMatch = pathname.match(/^\/api\/v1\/blockchain\/proposals\/([^/]+)\/execute$/);
      if (method === "POST" && executeMatch) {
        const proposalId = assertValidProposalId(decodeURIComponent(executeMatch[1]));
        const body = await readJsonBody(req);
        const operationHash = assertValidBytes32(body.operation_hash, "operation_hash");
        const verificationId = assertValidBytes32(body.verification_id, "verification_id");
        const commitmentHash = assertValidBytes32(body.commitment_hash, "commitment_hash");

        const alignment = await verifyGovernanceAlignment(ctx);
        if (!alignment.valid) {
          return sendJson(res, 409, {
            blockchain_status: INTEGRATION_STATUSES.FAILED,
            error_code: ERROR_CODES.INVALID_CONFIG,
            message: alignment.reason,
          });
        }

        const proposal = await ctx.governanceService.getProposal(proposalId);
        if (proposal.approvalCount < 2 || proposal.state !== "READY_FOR_EXECUTION") {
          return sendJson(res, 409, {
            blockchain_status:
              proposal.approvalCount > 0
                ? INTEGRATION_STATUSES.AWAITING_APPROVALS
                : INTEGRATION_STATUSES.PROPOSAL_PENDING,
            error_code: ERROR_CODES.APPROVAL_REJECTED,
            proposal_id: proposalId,
            approval_count: proposal.approvalCount,
            required_approvals: 2,
            state: proposal.state,
            transaction_confirmed: false,
            message: `Cannot execute proposal with ${proposal.approvalCount}/2 approvals (state: ${proposal.state}).`,
          });
        }

        const execRes = await ctx.integrationWorkflow.executeApprovedRegistration({
          proposalId,
          operationHash,
          verificationId,
          commitmentHash,
          executorSigner: ctx.executorSigner,
        });

        const statusCode =
          execRes.blockchain_status === INTEGRATION_STATUSES.CONFIRMED ? 200 : 409;
        return sendJson(res, statusCode, {
          ...execRes,
          contract_address: ctx.registryAddress || null,
          governance_address: ctx.governanceAddress || null,
        });
      }

      // GET /api/v1/blockchain/proposals/:proposalId
      const proposalGetMatch = pathname.match(/^\/api\/v1\/blockchain\/proposals\/([^/]+)$/);
      if (method === "GET" && proposalGetMatch) {
        const proposalId = assertValidProposalId(decodeURIComponent(proposalGetMatch[1]));
        const [proposal, chainApprovers] = await Promise.all([
          ctx.governanceService.getProposal(proposalId),
          ctx.governanceService.getApprovers(),
        ]);

        const approvalsMap = {};
        await Promise.all(
          chainApprovers.map(async (addr, idx) => {
            const approved = await ctx.governanceService.hasApproverApproved(proposalId, addr);
            approvalsMap[String(idx + 1)] = {
              address: ethers.getAddress(addr),
              approved: Boolean(approved),
            };
          })
        );

        return sendJson(res, 200, {
          proposal_id: proposal.proposalId,
          operation_hash: proposal.operationHash,
          operation_type: proposal.operationTypeLabel,
          verification_id: proposal.verificationId,
          commitment_hash: proposal.commitmentHash,
          proposer: proposal.proposer,
          state: proposal.state,
          approval_count: proposal.approvalCount,
          required_approvals: 2,
          created_at: proposal.createdAt,
          expires_at: proposal.expiresAt,
          executed: proposal.executed,
          executed_at: proposal.executedAt,
          executed_by: proposal.executedBy,
          cancelled: proposal.cancelled,
          expired: proposal.expired,
          approvers_by_slot: approvalsMap,
          registry_address: ctx.registryAddress || null,
          governance_address: ctx.governanceAddress || null,
        });
      }

      // GET /api/v1/blockchain/proofs/:verificationId
      const proofGetMatch = pathname.match(/^\/api\/v1\/blockchain\/proofs\/([^/]+)$/);
      if (method === "GET" && proofGetMatch) {
        const verificationId = assertValidBytes32(decodeURIComponent(proofGetMatch[1]), "verificationId");
        const exists = await ctx.registryService.proofExists(verificationId);
        if (!exists) {
          return sendJson(res, 200, {
            exists: false,
            verification_id: verificationId,
            registry_address: ctx.registryAddress || null,
          });
        }

        const record = await ctx.registryService.getProof(verificationId);
        const commitmentParam = parsedUrl.searchParams.get("commitment");
        let commitmentCheck = null;
        if (commitmentParam) {
          const validComm = assertValidBytes32(commitmentParam, "commitment");
          commitmentCheck = await ctx.registryService.checkCommitment(verificationId, validComm);
        }

        return sendJson(res, 200, {
          exists: true,
          verification_id: record.verificationId,
          commitment_hash: record.commitmentHash,
          submitted_by: record.submittedBy,
          registered_at: record.registeredAt,
          revoked: record.revoked,
          revoked_at: record.revokedAt,
          revoked_by: record.revokedBy,
          revocation_reason_code: record.revocationReasonCode,
          commitment_check: commitmentCheck,
          registry_address: ctx.registryAddress || null,
        });
      }

      return sendJson(res, 404, {
        error_code: "NOT_FOUND",
        detail: `Route ${method} ${pathname} not found`,
      });
    } catch (err) {
      const decoded = tryDecodeCustomError(err, [
        ...(ctx?.governanceService?.readContract?.interface ? [ctx.governanceService.readContract.interface] : []),
        ...(ctx?.registryService?.readContract?.interface ? [ctx.registryService.readContract.interface] : []),
      ]);
      if (decoded && decoded.name === "ProposalNotFound") {
        return sendJson(res, 404, {
          error_code: "PROPOSAL_NOT_FOUND",
          detail: "Blockchain governance proposal not found.",
        });
      }
      if (err instanceof BlockchainServiceError) {
        const statusCode =
          err.code === ERROR_CODES.INVALID_INPUT || err.code === ERROR_CODES.PERSON3_INVALID_RESPONSE
            ? 422
            : err.code === ERROR_CODES.INVALID_CONFIG
              ? 503
              : 400;
        return sendJson(res, statusCode, {
          error_code: err.code,
          detail: err.message,
        });
      }
      return sendJson(res, 500, {
        error_code: ERROR_CODES.UNKNOWN_ERROR,
        detail: err?.message || "Internal blockchain bridge error",
      });
    }
  });

  return server;
}

async function buildEnvRuntimeContext() {
  const services = await createBlockchainServices({}, process.env);
  const { config, provider, transactionManager, registryService, governanceService } = services;

  const proposerKey = process.env.PROPOSER_PRIVATE_KEY || process.env.DEPLOYER_PRIVATE_KEY;
  if (!proposerKey) {
    throw new BlockchainServiceError(
      ERROR_CODES.INVALID_CONFIG,
      "PROPOSER_PRIVATE_KEY or DEPLOYER_PRIVATE_KEY must be configured"
    );
  }
  const proposerSigner = createSignerFromPrivateKey(proposerKey, provider);
  const executorKey = process.env.EXECUTOR_PRIVATE_KEY || proposerKey;
  const executorSigner = createSignerFromPrivateKey(executorKey, provider);

  const approverSlotSigners = new Map();
  for (const slot of [1, 2, 3]) {
    const key = process.env[`APPROVER_${slot}_PRIVATE_KEY`];
    if (key && key.trim().length > 0) {
      approverSlotSigners.set(slot, createSignerFromPrivateKey(key, provider));
    }
  }

  const integrationWorkflow = new IntegrationWorkflowService({
    registryService,
    governanceService,
    transactionManager,
  });

  return {
    chainId: config.chainId,
    registryAddress: config.registryAddress,
    governanceAddress: config.governanceAddress,
    registryService,
    governanceService,
    integrationWorkflow,
    proposerSigner,
    executorSigner,
    approverSlotSigners,
    expectedEnvAddresses: {
      1: process.env.APPROVER_1_ADDRESS,
      2: process.env.APPROVER_2_ADDRESS,
      3: process.env.APPROVER_3_ADDRESS,
    },
  };
}

function startBridgeFromEnv() {
  const requestedHost = (process.env.PERSON4_BRIDGE_HOST || DEFAULT_HOST).trim();
  if (requestedHost !== "127.0.0.1" && requestedHost !== "localhost") {
    throw new Error("Person 4 bridge must bind strictly to 127.0.0.1");
  }
  const port = Number(process.env.PERSON4_BRIDGE_PORT || DEFAULT_PORT);
  const apiKey = (process.env.PERSON4_API_KEY || "").trim();

  let cachedCtxPromise = null;
  const getRuntimeContext = () => {
    if (!cachedCtxPromise) {
      cachedCtxPromise = buildEnvRuntimeContext().catch((err) => {
        cachedCtxPromise = null;
        throw err;
      });
    }
    return cachedCtxPromise;
  };

  const server = createBridgeServer({ apiKey, getRuntimeContext });
  server.listen(port, DEFAULT_HOST, () => {
    console.log(`[Person4 Bridge] Listening strictly on http://${DEFAULT_HOST}:${port}`);
  });
  return server;
}

if (require.main === module) {
  startBridgeFromEnv();
}

module.exports = {
  createBridgeServer,
  verifyGovernanceAlignment,
  sanitizePerson3OutputForBridge,
  constantTimeKeyMatch,
  startBridgeFromEnv,
};
