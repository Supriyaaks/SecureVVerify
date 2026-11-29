import re
from typing import Tuple, List, Optional, Dict, Any

VALID_STATE_CODES = {
    "AN", "AP", "AR", "AS", "BR", "CG", "CH", "DD", "DL", "DN", "GA", "GJ",
    "HP", "HR", "JH", "JK", "KA", "KL", "LA", "LD", "MH", "ML", "MN", "MP",
    "MZ", "NL", "OD", "OR", "PB", "PY", "RJ", "SK", "TN", "TR", "TS", "TG",
    "UA", "UK", "UP", "WB"
}

CHAR_TO_DIGIT = {
    'O': '0', 'D': '0', 'Q': '0',
    'I': '1', 'L': '1', 'T': '1', 'J': '1',
    'Z': '2',
    'S': '5',
    'G': '6', 'b': '6',
    'B': '8',
    'q': '9', 'g': '9'
}

DIGIT_TO_CHAR = {
    '0': 'O',
    '1': 'I',
    '2': 'Z',
    '4': 'A',
    '5': 'S',
    '6': 'G',
    '8': 'B'
}

def normalize_text(text: str) -> str:
    """
    Cleans OCR output: removes non-alphanumeric characters and converts to uppercase.
    """
    if not text:
        return ""
    normalized = re.sub(r'[^a-zA-Z0-9]', '', str(text))
    return normalized.upper()

def strip_noise_prefixes(text: str) -> str:
    """
    Strips common Indian HSRP badge prefixes (such as 'IND', 'INDIA', 'BHARAT')
    when attached to the vehicle registration number.
    """
    clean = normalize_text(text)
    if not clean:
        return ""
    for prefix in ("BHARAT", "INDIA", "IND"):
        if clean.startswith(prefix) and len(clean) > len(prefix):
            remainder = clean[len(prefix):]
            if len(remainder) >= 5:
                return remainder
    return clean

def score_and_disambiguate_plate(raw_text: str, avg_conf: float = 85.0) -> Dict[str, Any]:
    """
    Evaluates raw OCR text using position-aware Indian plate syntax constraints.
    Tests full string and plausible sub-windows to strip screw/rivet/border artifacts.
    Scores candidates and selects the globally optimal plate representation.
    """
    from backend.anpr.validation import validate_indian_plate

    clean_full = normalize_text(raw_text)
    if not clean_full:
        return {
            "candidate": "",
            "raw_text": raw_text,
            "score": -1.0,
            "is_valid": False,
            "substitutions": 0,
            "conf": 0.0,
            "uncertain": True
        }

    clean_no_hsrp = strip_noise_prefixes(clean_full)

    # Candidate windows to test
    windows_to_test = [clean_no_hsrp]
    if clean_full != clean_no_hsrp:
        windows_to_test.append(clean_full)

    # If string contains edge artifacts or screws (e.g. 11+ chars), extract 10-char, 9-char, and 8-char sub-slices
    for w in list(windows_to_test):
        if len(w) > 10:
            for i in range(len(w) - 9):
                windows_to_test.append(w[i:i+10])
            for i in range(len(w) - 8):
                windows_to_test.append(w[i:i+9])
        elif len(w) in (9, 10):
            for i in range(len(w) - 7):
                windows_to_test.append(w[i:i+8])

    best_result: Optional[Dict[str, Any]] = None
    highest_score: float = -1.0

    for text in windows_to_test:
        L = len(text)
        if L < 7 or L > 12:
            continue

        trimmed = (len(text) < len(clean_no_hsrp))

        # Check if already directly valid
        if validate_indian_plate(text):
            score = 1400.0 + avg_conf - (15.0 if trimmed else 0.0)
            if score > highest_score:
                highest_score = score
                best_result = {
                    "candidate": text,
                    "raw_text": raw_text,
                    "score": score,
                    "is_valid": True,
                    "substitutions": 0,
                    "conf": avg_conf,
                    "uncertain": (avg_conf < 60.0 or trimmed)
                }

        # Hypothesis A: Standard State Series
        # Partitions:
        # 10-char: (2, 2, 2, 4) standard, (2, 1, 3, 4)
        # 9-char: (2, 2, 1, 4), (2, 1, 2, 4), (2, 2, 2, 3)
        # 8-char: (2, 2, 0, 4), (2, 1, 1, 4), (2, 2, 1, 3)
        partitions: List[Tuple[int, int, int, int]] = []
        if L == 10:
            partitions.append((2, 2, 2, 4))
            partitions.append((2, 1, 3, 4))
        elif L == 9:
            partitions.append((2, 2, 1, 4))
            partitions.append((2, 1, 2, 4))
            partitions.append((2, 2, 2, 3))
        elif L == 8:
            partitions.append((2, 2, 0, 4))
            partitions.append((2, 1, 1, 4))
            partitions.append((2, 2, 1, 3))

        for s_len, r_len, ser_len, n_len in partitions:
            if s_len + r_len + ser_len + n_len != L:
                continue

            raw_state = text[:s_len]
            raw_rto = text[s_len:s_len+r_len]
            raw_ser = text[s_len+r_len:s_len+r_len+ser_len]
            raw_num = text[s_len+r_len+ser_len:]

            substitutions = 0

            # 1. State: 2 letters, MUST map to VALID_STATE_CODES
            state = raw_state
            if state not in VALID_STATE_CODES:
                fixed_s = "".join(DIGIT_TO_CHAR.get(c, c) for c in raw_state)
                if fixed_s in VALID_STATE_CODES:
                    state = fixed_s
                    substitutions += sum(1 for a, b in zip(raw_state, state) if a != b)
                else:
                    continue

            # 2. RTO: digits
            fixed_rto = []
            for c in raw_rto:
                if c.isdigit():
                    fixed_rto.append(c)
                elif c in CHAR_TO_DIGIT:
                    fixed_rto.append(CHAR_TO_DIGIT[c])
                    substitutions += 1
                else:
                    break
            if len(fixed_rto) != r_len:
                continue
            rto = "".join(fixed_rto)

            # 3. Series: letters
            fixed_ser = []
            for c in raw_ser:
                if c.isalpha():
                    fixed_ser.append(c)
                elif c in DIGIT_TO_CHAR:
                    fixed_ser.append(DIGIT_TO_CHAR[c])
                    substitutions += 1
                else:
                    break
            if len(fixed_ser) != ser_len:
                continue
            ser = "".join(fixed_ser)

            # 4. Number: digits
            fixed_num = []
            for c in raw_num:
                if c.isdigit():
                    fixed_num.append(c)
                elif c in CHAR_TO_DIGIT:
                    fixed_num.append(CHAR_TO_DIGIT[c])
                    substitutions += 1
                else:
                    break
            if len(fixed_num) != n_len:
                continue
            num = "".join(fixed_num)

            candidate = f"{state}{rto}{ser}{num}"
            if not validate_indian_plate(candidate):
                continue

            score = 1000.0 + avg_conf
            if state in VALID_STATE_CODES:
                score += 300.0
            if n_len == 4:
                score += 100.0
            if ser_len in (1, 2):
                score += 50.0
            score -= (substitutions * 40.0)
            if trimmed:
                score -= 15.0

            if score > highest_score:
                highest_score = score
                best_result = {
                    "candidate": candidate,
                    "raw_text": raw_text,
                    "score": score,
                    "is_valid": True,
                    "substitutions": substitutions,
                    "conf": avg_conf,
                    "uncertain": (substitutions > 1 or avg_conf < 60.0 or trimmed)
                }

        # Hypothesis B: Bharat Series (YY BH NNNN XX)
        if L in (9, 10):
            bh_ser_len = L - 8
            raw_yr = text[:2]
            raw_bh = text[2:4]
            raw_num = text[4:8]
            raw_ser = text[8:]

            sub_bh = 0
            fixed_yr = [c if c.isdigit() else CHAR_TO_DIGIT.get(c, '') for c in raw_yr]
            sub_bh += sum(1 for a, b in zip(raw_yr, fixed_yr) if a != b)

            fixed_bh = raw_bh
            if raw_bh != "BH":
                if raw_bh in ("8H", "3H", "8h", "bh"):
                    fixed_bh = "BH"
                    sub_bh += 1
                else:
                    continue

            fixed_num = [c if c.isdigit() else CHAR_TO_DIGIT.get(c, '') for c in raw_num]
            sub_bh += sum(1 for a, b in zip(raw_num, fixed_num) if a != b)

            fixed_ser = [c if c.isalpha() else DIGIT_TO_CHAR.get(c, '') for c in raw_ser]
            sub_bh += sum(1 for a, b in zip(raw_ser, fixed_ser) if a != b)

            if len(fixed_yr) == 2 and len(fixed_num) == 4 and len(fixed_ser) == bh_ser_len:
                candidate = f"{''.join(fixed_yr)}BH{''.join(fixed_num)}{''.join(fixed_ser)}"
                if validate_indian_plate(candidate):
                    score = 1200.0 + avg_conf - (sub_bh * 40.0) - (15.0 if trimmed else 0.0)
                    if score > highest_score:
                        highest_score = score
                        best_result = {
                            "candidate": candidate,
                            "raw_text": raw_text,
                            "score": score,
                            "is_valid": True,
                            "substitutions": sub_bh,
                            "conf": avg_conf,
                            "uncertain": (sub_bh > 1 or avg_conf < 60.0 or trimmed)
                        }

    if not best_result:
        return {
            "candidate": clean_full,
            "raw_text": raw_text,
            "score": max(0.0, avg_conf - abs(len(clean_full) - 10) * 10.0),
            "is_valid": False,
            "substitutions": 0,
            "conf": avg_conf,
            "uncertain": True
        }

    return best_result

def resolve_ocr_ambiguity(text: str) -> Tuple[str, bool, str]:
    """
    Disambiguates common OCR character confusion (such as 'O' vs '0', 'I' vs '1', 'D' vs '0')
    based on standard Indian vehicle registration syntax rules.

    Returns:
        (disambiguated_text, had_ambiguity, explanation)
    """
    from backend.anpr.validation import validate_indian_plate

    clean = normalize_text(text)
    if not clean:
        return "", False, ""

    if validate_indian_plate(clean):
        return clean, False, ""

    eval_res = score_and_disambiguate_plate(clean)
    if eval_res["is_valid"] and eval_res["candidate"] != clean:
        return eval_res["candidate"], True, f"Disambiguated OCR characters to match standard format: {clean} -> {eval_res['candidate']}"

    return clean, False, ""
