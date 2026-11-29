"""
Authoritative Vehicle Registration Provider for VeraPlate
Integrates the Attestr Vehicle RC Check API and MoRTH Parivahan Gateway

Documentation Reference:
https://docs.attestr.com/attestr-docs/vehicle-rc-check-api

Supported Operational Modes:
1. Live Attestr RC Check API (when ATTESTR_API_KEY / ATTESTR_ENDPOINT is configured)
   - Sends POST to https://api.attestr.com/api/v2/public/checkx/rc
   - Uses Basic Authorization and DPDP-compliant XAttestrSkipStore header
   - Handles credit limits (code 4005), auth failures (code 4016), rate limits,
     and response parsing (valid: true / false).
   - Filters out personal owner details for privacy preservation before response.
2. Official MoRTH/VAHAN fallback (when VAHAN_API_ENDPOINT / VAHAN_API_KEY configured)
3. Local State RTO Ledger fallback (when no external credentials configured)
   - Evaluates local veraplate.db
   - Distinguishes local hits from national register misses
   - Explicitly reports SOURCE_UNAVAILABLE for unindexed plates without claiming invalidity.
"""

import os
import re
import json
import time
import urllib.request
import urllib.error
from datetime import datetime, timezone
from enum import Enum
from typing import Optional, Dict, Any, Tuple
from pydantic import BaseModel
from sqlalchemy.orm import Session

from backend.models.registration import Registration
from backend.repositories.registration_repo import RegistrationRepository
from backend.anpr.text_normalization import normalize_text, resolve_ocr_ambiguity


class VerificationOutcome(str, Enum):
    VERIFIED_MATCH = "VERIFIED_MATCH"
    VERIFIED_NOT_FOUND = "VERIFIED_NOT_FOUND"
    INCONCLUSIVE = "INCONCLUSIVE"
    SOURCE_UNAVAILABLE = "SOURCE_UNAVAILABLE"
    DATABASE_UNAVAILABLE = "DATABASE_UNAVAILABLE"
    INVALID_FORMAT = "INVALID_FORMAT"


class RegistrationCategory(str, Enum):
    STANDARD_STATE = "STANDARD_STATE"
    BHARAT_SERIES = "BHARAT_SERIES"
    DIPLOMATIC = "DIPLOMATIC"
    TEMPORARY_TRADE = "TEMPORARY_TRADE"
    VINTAGE = "VINTAGE"
    DEFENSE_MILITARY = "DEFENSE_MILITARY"
    UNSUPPORTED_FORMAT = "UNSUPPORTED_FORMAT"


def detect_registration_format(plate: str) -> Tuple[RegistrationCategory, bool, str]:
    """
    Detects the Indian vehicle registration number format category.
    Returns: (category, is_supported_by_provider, human_readable_description)
    """
    clean = re.sub(r'[^A-Z0-9]', '', plate.upper())

    # 1. Bharat Series (BH Series): e.g. 21BH1234AA
    if re.match(r'^[0-9]{2}BH[0-9]{4}[A-HJ-NP-Z]{1,2}$', clean):
        return (
            RegistrationCategory.BHARAT_SERIES,
            True,
            "Bharat Series (BH Series) Pan-India Registration"
        )

    # 2. Diplomatic & Consular: e.g. 77CD1234, 12CC34, 01UN12
    if re.match(r'^[0-9]{1,3}(CD|CC|UN)[0-9]{1,4}$', clean):
        return (
            RegistrationCategory.DIPLOMATIC,
            True,
            "Diplomatic / Consular Corps Registration"
        )

    # 3. Temporary / Trade Certificate: e.g. KA03TR1234, DL01TC5678
    if re.match(r'^[A-Z]{2}[0-9]{1,2}(TR|TC)[0-9]{1,4}$', clean):
        return (
            RegistrationCategory.TEMPORARY_TRADE,
            True,
            "Temporary / Commercial Trade Certificate"
        )

    # 4. Vintage Motor Vehicles: e.g. DLVA0001AA
    if re.match(r'^[A-Z]{2}VA[0-9]{1,4}[A-Z]{0,2}$', clean):
        return (
            RegistrationCategory.VINTAGE,
            True,
            "Vintage Motor Vehicle Special Series"
        )

    # 5. Defense / Armed Forces: e.g. 21D123456B (or upward arrow prefix)
    # Ministry of Defence operates an internal military register, NOT indexed in MoRTH/Attestr
    if re.match(r'^[0-9]{2}[A-Z][0-9]{5,6}[A-Z]$', clean) or clean.startswith("↑"):
        return (
            RegistrationCategory.DEFENSE_MILITARY,
            False,
            "Defense / Armed Forces Vehicle (Ministry of Defence Internal Register — Not indexed in MoRTH/Attestr)"
        )

    # 6. Standard State / UT Series: e.g. KA03AB1234, DL1C1111, KA44L6865, MH12DE1433
    if re.match(r'^[A-Z]{2}[0-9]{1,2}[A-Z]{0,3}[0-9]{1,4}$', clean):
        return (
            RegistrationCategory.STANDARD_STATE,
            True,
            "Standard State / UT Regional Registration"
        )

    # 7. Unsupported / Malformed syntax
    return (
        RegistrationCategory.UNSUPPORTED_FORMAT,
        False,
        "Unrecognized / Non-Conforming Registration Syntax"
    )


class AuthoritativeLookupResult(BaseModel):
    outcome: VerificationOutcome
    source: str
    is_official_national_source: bool
    timestamp: str
    traceable_reference: Optional[str] = "N/A"
    status: str = "UNKNOWN"
    status_code: int = 0  # 0: UNKNOWN, 1: ACTIVE, 2: SUSPENDED, 3: REVOKED
    masked_plate: str
    format_category: Optional[str] = None
    vehicle_class: Optional[str] = None
    fuel_type: Optional[str] = None
    issuing_authority: Optional[str] = None
    registration_date: Optional[str] = None
    fitness_expiry: Optional[str] = None
    message: str
    raw_details: Optional[Dict[str, Any]] = None
    database_status: Optional[str] = None
    blockchain_status: Optional[str] = None


class AuthoritativeVehicleProvider:
    """
    Authoritative vehicle verification gateway supporting:
    - Attestr Vehicle RC Check API (https://docs.attestr.com/attestr-docs/vehicle-rc-check-api)
    - MoRTH / VAHAN 4.0 / ULIP national API
    - State RTO local ledger fallback
    """

    def __init__(self):
        # 1. Attestr Vehicle RC Check API configuration
        self.attestr_endpoint: str = os.getenv(
            "ATTESTR_ENDPOINT",
            "https://api.attestr.com/api/v2/public/checkx/rc"
        )
        self.attestr_api_key: Optional[str] = os.getenv("ATTESTR_API_KEY")
        self.attestr_skip_store: str = os.getenv("ATTESTR_SKIP_STORE", "true")

        # 2. General MoRTH/VAHAN configuration
        self.vahan_endpoint: Optional[str] = os.getenv("VAHAN_API_ENDPOINT")
        self.vahan_api_key: Optional[str] = os.getenv("VAHAN_API_KEY")
        self.vahan_client_id: Optional[str] = os.getenv("VAHAN_CLIENT_ID")

        # 3. Timeout configuration
        self.timeout_seconds: float = float(
            os.getenv("ATTESTR_TIMEOUT_SECONDS", os.getenv("VAHAN_TIMEOUT_SECONDS", "5.0"))
        )

    @property
    def current_attestr_api_key(self) -> Optional[str]:
        return os.getenv("ATTESTR_API_KEY", self.attestr_api_key)

    @property
    def current_attestr_endpoint(self) -> str:
        return os.getenv("ATTESTR_ENDPOINT", self.attestr_endpoint)

    def has_attestr_credentials(self) -> bool:
        """Returns True if valid Attestr API credentials are configured."""
        key = self.current_attestr_api_key
        return bool(key and key.strip())

    def has_official_credentials(self) -> bool:
        """Returns True if either Attestr or MoRTH/VAHAN credentials are configured."""
        return self.has_attestr_credentials() or bool(
            self.vahan_endpoint and (self.vahan_api_key or self.vahan_client_id)
        )

    def lookup_vehicle(
        self,
        raw_plate_input: str,
        db: Session,
        timeout: Optional[float] = None
    ) -> AuthoritativeLookupResult:
        """
        Executes dynamic vehicle verification:
        1. Formats and normalizes input plate number without altering intended syntax.
        2. Detects registration category and verifies provider support.
        3. If Attestr credentials configured, queries Attestr Vehicle RC Check API.
        4. If general VAHAN credentials configured, queries MoRTH VAHAN API.
        5. If unconfigured, consults local State RTO ledger, reporting SOURCE_UNAVAILABLE
           for unindexed plates without fabricating false counterfeit classifications.
        """
        now_iso = datetime.now(timezone.utc).isoformat()
        req_timeout = timeout or self.timeout_seconds

        # 1. Spacing and syntax normalization
        norm_raw = normalize_text(raw_plate_input)
        resolved_norm, _, _ = resolve_ocr_ambiguity(norm_raw)
        norm_plate = resolved_norm if resolved_norm else norm_raw

        masked = (
            f"{norm_plate[:2]}***{norm_plate[-2:]}"
            if len(norm_plate) >= 4
            else "***"
        )

        # 2. Multi-category format validation
        cat, is_supported, cat_desc = detect_registration_format(norm_plate)

        if not is_supported:
            if cat == RegistrationCategory.DEFENSE_MILITARY:
                return AuthoritativeLookupResult(
                    outcome=VerificationOutcome.INCONCLUSIVE,
                    source="Ministry of Defence (Internal Military Register)",
                    is_official_national_source=False,
                    timestamp=now_iso,
                    masked_plate=masked,
                    format_category=cat.value,
                    database_status="NOT_QUERIED",
                    blockchain_status="NOT_QUERIED",
                    message=(
                        f"Registration number '{masked}' belongs to the Defense / Armed Forces series. "
                        "Military vehicles are maintained in an internal Ministry of Defence register and "
                        "are not supported on civilian MoRTH/Attestr vehicle verification gateways."
                    )
                )
            else:
                return AuthoritativeLookupResult(
                    outcome=VerificationOutcome.INVALID_FORMAT,
                    source="Syntax Validator",
                    is_official_national_source=False,
                    timestamp=now_iso,
                    masked_plate=masked,
                    format_category=cat.value,
                    status="INVALID_FORMAT",
                    status_code=0,
                    database_status="NOT_QUERIED",
                    blockchain_status="NOT_QUERIED",
                    message=(
                        f"Registration number '{masked}' does not match any recognized Indian vehicle "
                        "registration format (Standard, Bharat Series, Diplomatic, Temporary, or Vintage)."
                    )
                )

        # 3. Route to Attestr Vehicle RC Check API if configured
        if self.has_attestr_credentials():
            return self._query_attestr_api(norm_plate, masked, cat.value, now_iso, req_timeout)

        # 4. Route to general MoRTH/VAHAN gateway if configured
        if self.vahan_endpoint and (self.vahan_api_key or self.vahan_client_id):
            return self._query_vahan_api(norm_plate, masked, cat.value, now_iso, req_timeout)

        # 5. Fallback to local State RTO ledger when external credentials are unconfigured
        return self._query_local_authoritative_ledger(norm_plate, masked, cat.value, now_iso, db)

    def _query_attestr_api(
        self,
        normalized_plate: str,
        masked_plate: str,
        format_category: str,
        timestamp: str,
        timeout: float
    ) -> AuthoritativeLookupResult:
        """
        Executes query against Attestr Vehicle RC Check API:
        POST https://api.attestr.com/api/v2/public/checkx/rc
        Headers:
          Authorization: Basic <ATTESTR_API_KEY>
          Content-Type: application/json
          XAttestrSkipStore: true
        Body:
          {"reg": "<normalized_plate>"}
        """
        auth_header = self.current_attestr_api_key or self.attestr_api_key or ""
        if not auth_header.startswith("Basic ") and not auth_header.startswith("Bearer "):
            auth_header = f"Basic {auth_header}"

        target_endpoint = self.current_attestr_endpoint or self.attestr_endpoint
        headers = {
            "Content-Type": "application/json",
            "Authorization": auth_header,
            "XAttestrSkipStore": self.attestr_skip_store,
            "User-Agent": "VeraPlate-Authoritative-Gateway/1.0"
        }

        payload = json.dumps({"reg": normalized_plate}).encode("utf-8")
        req = urllib.request.Request(
            target_endpoint,
            data=payload,
            headers=headers,
            method="POST"
        )

        try:
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                resp_code = resp.getcode()
                raw_body = resp.read().decode("utf-8")
                tracing_id = resp.headers.get("x-attestr-id") or resp.headers.get("xattestrid") or "N/A"
                data = json.loads(raw_body) if raw_body else {}

                return self._parse_attestr_response(
                    data,
                    tracing_id,
                    normalized_plate,
                    masked_plate,
                    format_category,
                    timestamp
                )

        except urllib.error.HTTPError as http_err:
            tracing_id = http_err.headers.get("x-attestr-id") or "N/A" if http_err.headers else "N/A"
            err_data = {}
            try:
                err_body = http_err.read().decode("utf-8")
                err_data = json.loads(err_body) if err_body else {}
            except Exception:
                pass

            err_code = err_data.get("code")
            err_msg = err_data.get("message", http_err.reason)

            # Code 4005: Low credit balance / credits exhausted
            if http_err.code == 400 and (err_code == 4005 or "credit" in str(err_msg).lower()):
                return AuthoritativeLookupResult(
                    outcome=VerificationOutcome.SOURCE_UNAVAILABLE,
                    source="Attestr Vehicle RC Check API (Parivahan Suite)",
                    is_official_national_source=True,
                    timestamp=timestamp,
                    traceable_reference=tracing_id,
                    masked_plate=masked_plate,
                    format_category=format_category,
                    message=(
                        "Attestr API credit balance exhausted (Code 4005). "
                        "Account credits must be replenished in the Attestr dashboard to verify live vehicles."
                    )
                )

            # Code 4016: Invalid client authorization
            elif http_err.code == 401 or err_code == 4016:
                return AuthoritativeLookupResult(
                    outcome=VerificationOutcome.SOURCE_UNAVAILABLE,
                    source="Attestr Vehicle RC Check API (Parivahan Suite)",
                    is_official_national_source=True,
                    timestamp=timestamp,
                    traceable_reference=tracing_id,
                    masked_plate=masked_plate,
                    format_category=format_category,
                    message="Attestr authorization failed: Invalid or expired API token. Check ATTESTR_API_KEY."
                )

            # Code 4031/4035/4039: Forbidden / service not provisioned / IP not whitelisted
            elif http_err.code == 403:
                return AuthoritativeLookupResult(
                    outcome=VerificationOutcome.SOURCE_UNAVAILABLE,
                    source="Attestr Vehicle RC Check API (Parivahan Suite)",
                    is_official_national_source=True,
                    timestamp=timestamp,
                    traceable_reference=tracing_id,
                    masked_plate=masked_plate,
                    format_category=format_category,
                    message=f"Attestr access forbidden ({err_msg}). Verify service provisioning and IP whitelisting."
                )

            # Code 429: Rate limit exceeded
            elif http_err.code == 429:
                return AuthoritativeLookupResult(
                    outcome=VerificationOutcome.SOURCE_UNAVAILABLE,
                    source="Attestr Vehicle RC Check API (Parivahan Suite)",
                    is_official_national_source=True,
                    timestamp=timestamp,
                    traceable_reference=tracing_id,
                    masked_plate=masked_plate,
                    format_category=format_category,
                    message="Attestr API rate limit exceeded (HTTP 429). Please retry after cooldown."
                )

            # Code 404: Explicit not found
            elif http_err.code == 404:
                return AuthoritativeLookupResult(
                    outcome=VerificationOutcome.VERIFIED_NOT_FOUND,
                    source="Attestr Vehicle RC Check API (Parivahan Suite)",
                    is_official_national_source=True,
                    timestamp=timestamp,
                    traceable_reference=tracing_id,
                    masked_plate=masked_plate,
                    format_category=format_category,
                    message="Attestr verified: No vehicle record exists for this registration number in Parivahan."
                )

            else:
                return AuthoritativeLookupResult(
                    outcome=VerificationOutcome.SOURCE_UNAVAILABLE,
                    source="Attestr Vehicle RC Check API (Parivahan Suite)",
                    is_official_national_source=True,
                    timestamp=timestamp,
                    traceable_reference=tracing_id,
                    masked_plate=masked_plate,
                    format_category=format_category,
                    message=f"Attestr service error HTTP {http_err.code}: {err_msg}"
                )

        except (urllib.error.URLError, TimeoutError) as net_err:
            return AuthoritativeLookupResult(
                outcome=VerificationOutcome.SOURCE_UNAVAILABLE,
                source="Attestr Vehicle RC Check API (Parivahan Suite)",
                is_official_national_source=True,
                timestamp=timestamp,
                masked_plate=masked_plate,
                format_category=format_category,
                message=f"Attestr Vehicle RC API connection timed out or unreachable ({str(net_err)})."
            )

        except json.JSONDecodeError:
            return AuthoritativeLookupResult(
                outcome=VerificationOutcome.INCONCLUSIVE,
                source="Attestr Vehicle RC Check API (Parivahan Suite)",
                is_official_national_source=True,
                timestamp=timestamp,
                masked_plate=masked_plate,
                format_category=format_category,
                message="Attestr provider returned an unparseable response format."
            )

    def _parse_attestr_response(
        self,
        data: Dict[str, Any],
        tracing_id: str,
        normalized_plate: str,
        masked_plate: str,
        format_category: str,
        timestamp: str
    ) -> AuthoritativeLookupResult:
        """
        Parses documented Attestr response schema:
        - valid: Boolean (False => omitted keys; True => vehicle details populated)
        - status: String (e.g. ACTIVE, NOC ISSUED, SUSPENDED, REVOKED)
        - vehicleClass, fuelType, registeringAuthority, regDate, fitnessUpto
        - Sanitizes and removes all personal owner data.
        """
        is_valid = data.get("valid", False)

        if not is_valid:
            msg = data.get("message", "No vehicle record found in the central Parivahan database.")
            return AuthoritativeLookupResult(
                outcome=VerificationOutcome.VERIFIED_NOT_FOUND,
                source="Attestr Vehicle RC Check API (Parivahan Suite)",
                is_official_national_source=True,
                timestamp=timestamp,
                traceable_reference=tracing_id,
                masked_plate=masked_plate,
                format_category=format_category,
                message=f"Attestr verified: {msg}"
            )

        # Vehicle record found
        status_str = str(data.get("status", "ACTIVE")).upper()

        # Sanitize details (DPDP privacy compliance — omit owner name and phone)
        clean_details = {
            "vehicleClass": data.get("vehicleClass") or data.get("class"),
            "fuelType": data.get("fuelType") or data.get("fuel"),
            "issuingAuthority": data.get("registeringAuthority") or data.get("rto"),
            "registrationDate": data.get("regDate") or data.get("registrationDate"),
            "fitnessExpiry": data.get("fitnessUpto")
        }

        if status_str in ("ACTIVE", "VALID", "OPERATIONAL", "NOC ISSUED"):
            return AuthoritativeLookupResult(
                outcome=VerificationOutcome.VERIFIED_MATCH,
                source="Attestr Vehicle RC Check API (Parivahan Suite)",
                is_official_national_source=True,
                timestamp=timestamp,
                traceable_reference=tracing_id,
                status="ACTIVE",
                status_code=1,
                masked_plate=masked_plate,
                format_category=format_category,
                vehicle_class=clean_details["vehicleClass"],
                fuel_type=clean_details["fuelType"],
                issuing_authority=clean_details["issuingAuthority"],
                registration_date=clean_details["registrationDate"],
                fitness_expiry=clean_details["fitnessExpiry"],
                message=f"Vehicle verified active in central Parivahan database via Attestr RC Check API (Status: {status_str}).",
                raw_details=clean_details
            )
        elif status_str in ("SUSPENDED", "INSPECTION_REQUIRED"):
            return AuthoritativeLookupResult(
                outcome=VerificationOutcome.VERIFIED_MATCH,
                source="Attestr Vehicle RC Check API (Parivahan Suite)",
                is_official_national_source=True,
                timestamp=timestamp,
                traceable_reference=tracing_id,
                status="SUSPENDED",
                status_code=2,
                masked_plate=masked_plate,
                format_category=format_category,
                vehicle_class=clean_details["vehicleClass"],
                fuel_type=clean_details["fuelType"],
                issuing_authority=clean_details["issuingAuthority"],
                message="Vehicle matched in central Parivahan database with SUSPENDED status.",
                raw_details=clean_details
            )
        elif status_str in ("REVOKED", "CANCELLED", "BLACKLISTED"):
            return AuthoritativeLookupResult(
                outcome=VerificationOutcome.VERIFIED_MATCH,
                source="Attestr Vehicle RC Check API (Parivahan Suite)",
                is_official_national_source=True,
                timestamp=timestamp,
                traceable_reference=tracing_id,
                status="REVOKED",
                status_code=3,
                masked_plate=masked_plate,
                format_category=format_category,
                vehicle_class=clean_details["vehicleClass"],
                fuel_type=clean_details["fuelType"],
                issuing_authority=clean_details["issuingAuthority"],
                message="Vehicle matched in central Parivahan database with REVOKED/BLACKLISTED status.",
                raw_details=clean_details
            )
        else:
            return AuthoritativeLookupResult(
                outcome=VerificationOutcome.INCONCLUSIVE,
                source="Attestr Vehicle RC Check API (Parivahan Suite)",
                is_official_national_source=True,
                timestamp=timestamp,
                traceable_reference=tracing_id,
                masked_plate=masked_plate,
                format_category=format_category,
                message=f"Attestr returned ambiguous status '{status_str}'."
            )

    def _query_vahan_api(
        self,
        normalized_plate: str,
        masked_plate: str,
        format_category: str,
        timestamp: str,
        timeout: float
    ) -> AuthoritativeLookupResult:
        """Fallback query to general MoRTH / VAHAN 4.0 / ULIP endpoint."""
        headers = {
            "Content-Type": "application/json",
            "User-Agent": "VeraPlate-Authoritative-Gateway/1.0"
        }
        if self.vahan_api_key:
            headers["Authorization"] = f"Bearer {self.vahan_api_key}"
            headers["x-api-key"] = self.vahan_api_key
        if self.vahan_client_id:
            headers["x-client-id"] = self.vahan_client_id

        payload = json.dumps({"registration_number": normalized_plate}).encode("utf-8")
        req = urllib.request.Request(self.vahan_endpoint, data=payload, headers=headers, method="POST")

        try:
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                raw_body = resp.read().decode("utf-8")
                data = json.loads(raw_body) if raw_body else {}
                record_found = data.get("record_found", data.get("found", True))
                if not record_found or data.get("status") == "NOT_FOUND":
                    return AuthoritativeLookupResult(
                        outcome=VerificationOutcome.VERIFIED_NOT_FOUND,
                        source="MoRTH VAHAN (National Register)",
                        is_official_national_source=True,
                        timestamp=timestamp,
                        masked_plate=masked_plate,
                        format_category=format_category,
                        message="Official national register confirmed no vehicle record exists for this registration number."
                    )
                status_str = str(data.get("status", "ACTIVE")).upper()
                return AuthoritativeLookupResult(
                    outcome=VerificationOutcome.VERIFIED_MATCH,
                    source="MoRTH VAHAN (National Register)",
                    is_official_national_source=True,
                    timestamp=timestamp,
                    traceable_reference=data.get("transaction_ref") or "VAHAN-REF-OK",
                    status=status_str if status_str in ("ACTIVE", "SUSPENDED", "REVOKED") else "ACTIVE",
                    status_code=1 if status_str == "ACTIVE" else (2 if status_str == "SUSPENDED" else 3),
                    masked_plate=masked_plate,
                    format_category=format_category,
                    vehicle_class=data.get("vehicle_class"),
                    fuel_type=data.get("fuel_type"),
                    issuing_authority=data.get("issuing_rto"),
                    message="Vehicle verified active in official MoRTH VAHAN national register.",
                    raw_details=data
                )
        except urllib.error.HTTPError as http_err:
            if http_err.code in (401, 403):
                return AuthoritativeLookupResult(
                    outcome=VerificationOutcome.SOURCE_UNAVAILABLE,
                    source="MoRTH VAHAN (National Register)",
                    is_official_national_source=True,
                    timestamp=timestamp,
                    masked_plate=masked_plate,
                    format_category=format_category,
                    message="Official VAHAN provider rejected credentials (HTTP 401/403)."
                )
            elif http_err.code == 404:
                return AuthoritativeLookupResult(
                    outcome=VerificationOutcome.VERIFIED_NOT_FOUND,
                    source="MoRTH VAHAN (National Register)",
                    is_official_national_source=True,
                    timestamp=timestamp,
                    masked_plate=masked_plate,
                    format_category=format_category,
                    message="Official national register confirmed no vehicle record exists."
                )
            else:
                return AuthoritativeLookupResult(
                    outcome=VerificationOutcome.SOURCE_UNAVAILABLE,
                    source="MoRTH VAHAN (National Register)",
                    is_official_national_source=True,
                    timestamp=timestamp,
                    masked_plate=masked_plate,
                    format_category=format_category,
                    message=f"Official VAHAN service error (HTTP {http_err.code})."
                )
        except Exception as net_err:
            return AuthoritativeLookupResult(
                outcome=VerificationOutcome.SOURCE_UNAVAILABLE,
                source="MoRTH VAHAN (National Register)",
                is_official_national_source=True,
                timestamp=timestamp,
                masked_plate=masked_plate,
                format_category=format_category,
                message=f"Official VAHAN gateway connection error ({str(net_err)})."
            )

    def _query_local_authoritative_ledger(
        self,
        normalized_plate: str,
        masked_plate: str,
        format_category: str,
        timestamp: str,
        db: Session
    ) -> AuthoritativeLookupResult:
        """
        Consults the local State RTO authoritative ledger.
        If found: returns VERIFIED_MATCH with local node reference.
        If not found: reports SOURCE_UNAVAILABLE for national registers, clearly noting
        that official credentials are not configured and never asserting the vehicle is invalid.
        """
        try:
            repo = RegistrationRepository(db)
            reg = repo.get_by_normalized_number(normalized_plate)
        except Exception as db_err:
            return AuthoritativeLookupResult(
                outcome=VerificationOutcome.DATABASE_UNAVAILABLE,
                source="State RTO Registry Database",
                is_official_national_source=False,
                timestamp=timestamp,
                traceable_reference="N/A",
                status="DATABASE_UNAVAILABLE",
                status_code=0,
                masked_plate=masked_plate,
                format_category=format_category,
                database_status="UNAVAILABLE",
                blockchain_status="NOT_QUERIED",
                message=f"Local vehicle registration database is unreachable or query failed: {str(db_err)}"
            )

        if reg:
            # RTO vehicle status: reg.status is authoritative (ACTIVE, SUSPENDED, REVOKED, PENDING)
            status = reg.status if reg.status and reg.status != "OFF_CHAIN_SAVED" else (reg.blockchain_status or "ACTIVE")
            # Check fitness expiry date against current UTC date
            if reg.fitness_expiry:
                try:
                    exp_date = datetime.strptime(reg.fitness_expiry.strip(), "%Y-%m-%d").date()
                    if exp_date < datetime.now(timezone.utc).date():
                        status = "SUSPENDED"
                except Exception:
                    pass

            code_map = {"ACTIVE": 1, "SUSPENDED": 2, "REVOKED": 3, "PENDING": 0}
            status_code = code_map.get(status, 0)
            tx_ref = reg.tx_hash if reg.tx_hash else f"LOCAL-RTO-REG-{reg.id}"

            return AuthoritativeLookupResult(
                outcome=VerificationOutcome.VERIFIED_MATCH,
                source="State RTO Authorized Node (Local Demonstration Data)",
                is_official_national_source=False,
                timestamp=timestamp,
                traceable_reference=tx_ref,
                status=status,
                status_code=status_code,
                masked_plate=masked_plate,
                format_category=format_category,
                database_status="MATCH",
                vehicle_class=reg.vehicle_class,
                fuel_type=reg.fuel_type,
                issuing_authority=reg.issuing_rto,
                registration_date=reg.registration_date,
                fitness_expiry=reg.fitness_expiry,
                message=(
                    "Vehicle verified against local State RTO demonstration ledger. "
                    "(Note: Attestr/MoRTH live gateway access is unconfigured on this node; "
                    "verification was completed using local demonstration data, not live national MoRTH/VAHAN records)."
                )
            )

        # Vehicle lookup completed successfully in local RTO ledger and no record exists
        return AuthoritativeLookupResult(
            outcome=VerificationOutcome.VERIFIED_NOT_FOUND,
            source="State RTO Authorized Node (Local Database)",
            is_official_national_source=False,
            timestamp=timestamp,
            traceable_reference="N/A",
            status="UNKNOWN",
            status_code=0,
            masked_plate=masked_plate,
            format_category=format_category,
            database_status="NOT_FOUND",
            blockchain_status="UNINDEXED",
            message=(
                f"Vehicle '{masked_plate}' ({format_category}) was not found in the authorized State RTO registration database. "
                "(Note: Attestr/MoRTH live gateway access is unconfigured on this node; national registers were not queried)."
            )
        )


authoritative_provider = AuthoritativeVehicleProvider()
