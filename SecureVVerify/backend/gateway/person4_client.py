"""
Server-to-server HTTP client for the SVV_Person4 Node.js blockchain bridge (:8004).

Never transmits raw registration numbers or exposes PERSON4_API_KEY / signer secrets.
Uses bounded timeouts and degrades gracefully on bridge/RPC failures.
"""

from typing import Any, Dict, Optional
import httpx

from backend.gateway.config import GatewaySettings
from backend.gateway.security import sanitize_failure_message


class Person4BridgeError(Exception):
    def __init__(self, status_code: int, error_code: str, detail: str):
        super().__init__(detail)
        self.status_code = status_code
        self.error_code = error_code
        self.detail = detail


def redact_person3_output_for_bridge(p3_payload: Dict[str, Any]) -> Dict[str, Any]:
    """Strip raw registration_number before crossing the Gateway -> Person 4 boundary."""
    p2 = dict(p3_payload.get("person2_response") or {})
    p2["registration_number"] = "[REDACTED]"
    return {
        "contract_version": p3_payload.get("contract_version"),
        "person2_response": p2,
        "masked_plate": p3_payload.get("masked_plate"),
        "proof_metadata": dict(p3_payload.get("proof_metadata") or {}),
        "blockchain_record": dict(p3_payload.get("blockchain_record") or {}),
    }


def is_person3_output_eligible(p3_payload: Dict[str, Any]) -> bool:
    p2 = p3_payload.get("person2_response") or {}
    pm = p3_payload.get("proof_metadata") or {}
    if p3_payload.get("contract_version") != "SVV-P3-P4-v1.0":
        return False
    if p2.get("classification") != "VALID_VEHICLE" or p2.get("verification_status") != "VALID":
        return False
    pid = pm.get("protected_identifier") or {}
    comm = pm.get("commitment") or {}
    nonce = pm.get("nonce") or {}
    return bool(
        isinstance(pid, dict)
        and pid.get("protected_identifier")
        and isinstance(comm, dict)
        and comm.get("commitment_hash")
        and isinstance(nonce, dict)
        and nonce.get("session_nonce")
        and nonce.get("is_consumed") is True
    )


async def call_person4_bridge(
    method: str,
    path: str,
    http_client: httpx.AsyncClient,
    settings: GatewaySettings,
    json_body: Optional[Dict[str, Any]] = None,
    params: Optional[Dict[str, str]] = None,
    require_auth_key: bool = True,
) -> Dict[str, Any]:
    if not settings.person4_enabled:
        raise Person4BridgeError(503, "PERSON4_DISABLED", "Person 4 blockchain integration is disabled.")

    headers: Dict[str, str] = {"Accept": "application/json"}
    if require_auth_key:
        if not settings.person4_api_key:
            raise Person4BridgeError(
                503,
                "INVALID_CONFIG",
                "Server-side PERSON4_API_KEY is not configured.",
            )
        headers["X-Bridge-API-Key"] = settings.person4_api_key

    url = f"{settings.person4_base_url}{path}"
    try:
        resp = await http_client.request(
            method=method.upper(),
            url=url,
            headers=headers,
            json=json_body,
            params=params,
            timeout=settings.person4_timeout_seconds,
        )
    except httpx.TimeoutException as exc:
        raise Person4BridgeError(
            504,
            "TIMEOUT",
            "Person 4 blockchain bridge request timed out.",
        ) from exc
    except httpx.RequestError as exc:
        raise Person4BridgeError(
            502,
            "RPC_ERROR",
            "Unable to reach Person 4 blockchain bridge.",
        ) from exc

    try:
        data = resp.json()
    except Exception:
        data = {}

    if resp.status_code >= 400:
        err_code = str(data.get("error_code") or "BLOCKCHAIN_BRIDGE_ERROR")
        raw_msg = str(data.get("message") or data.get("detail") or f"Bridge returned HTTP {resp.status_code}")
        safe_msg = sanitize_failure_message(raw_msg, fallback=f"Bridge returned HTTP {resp.status_code}")
        raise Person4BridgeError(resp.status_code, err_code, safe_msg)

    if not isinstance(data, dict):
        raise Person4BridgeError(502, "INVALID_RESPONSE", "Bridge returned non-object JSON payload.")
    return data
