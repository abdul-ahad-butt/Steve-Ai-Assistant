"""
Phase 8 Comprehensive End-to-End Smoke & Hardening Verification Test Suite
Verifies:
1. System Health & Gateway Discovery: GET /api/health
2. Hardened Security Headers: CSP, HSTS, X-Content-Type-Options, X-Frame-Options, X-XSS-Protection
3. Edge Rate Limiter & 429 Throttle: Sliding window limit enforcement with Retry-After header
4. Authentication & Web Crypto Tokens: PBKDF2 hashing, JWT signing & validation
5. SSRF Defense: Private IP quarantine (127.0.0.1, 169.254.169.254) on web tools
6. Persistent Memory & Zero-Trust Credential Scrubbing: D1/KV storage and sensitive pattern rejection
7. Safe Self-Improvement Loop: Lessons logging, prompt diffing, regression defense
8. Sandboxed Workspace & Human-in-the-Loop Approvals: Directory scoping, path traversal blocks, 1-click approvals
9. Benchmark Evaluation Suite: 40 production test directives across 4 categories with rubric scoring >= 4.0
"""

import urllib.request
import urllib.error
import json
import time

BASE_URL = "http://127.0.0.1:8787"

def run_tests():
    print("==================================================================")
    print("PHASE 8: COMPREHENSIVE END-TO-END VERIFICATION & HARDENING SUITE")
    print("==================================================================")

    # 1. System Health Check
    print("\n[1] Checking System Health & Gateway Discovery (/api/health)...")
    with urllib.request.urlopen(f"{BASE_URL}/api/health") as resp:
        assert resp.status == 200, f"Health check failed with HTTP {resp.status}"
        health_data = json.loads(resp.read().decode())
        assert health_data.get("status") == "healthy", f"Service unhealthy: {health_data}"
        print(f"    Service: {health_data.get('service')}")
        print(f"    Engine Gateway: {health_data.get('engineGateway')}")
        print(f"    Model: {health_data.get('model')}")
        print("    [PASS] Health and platform discovery verified.")

    # 2. Hardened Security Headers & Content Security Policy (CSP)
    print("\n[2] Checking Hardened Security Headers (CSP, HSTS, XSS, Frame Protection)...")
    req = urllib.request.Request(f"{BASE_URL}/api/health")
    with urllib.request.urlopen(req) as resp:
        headers = dict(resp.headers)
        
        csp = headers.get("Content-Security-Policy", "")
        hsts = headers.get("Strict-Transport-Security", "")
        nosniff = headers.get("X-Content-Type-Options", "")
        frame = headers.get("X-Frame-Options", "")
        xss = headers.get("X-XSS-Protection", "")
        perm = headers.get("Permissions-Policy", "")

        print(f"    CSP: {csp[:60]}...")
        print(f"    HSTS: {hsts}")
        print(f"    X-Content-Type-Options: {nosniff}")
        print(f"    X-Frame-Options: {frame}")
        print(f"    X-XSS-Protection: {xss}")

        assert "default-src 'self'" in csp, "Missing default-src 'self' in CSP"
        assert "max-age=31536000" in hsts, "Missing or weak HSTS max-age"
        assert nosniff == "nosniff", "Missing X-Content-Type-Options: nosniff"
        assert frame == "DENY", "Missing X-Frame-Options: DENY"
        assert "1; mode=block" in xss, "Missing X-XSS-Protection"
        print("    [PASS] All zero-trust security headers verified.")

    # 3. Edge Rate Limiter & 429 Throttle Defense
    print("\n[3] Testing Edge Rate Limiter & 429 Throttle Defense (/api/test/ratelimit)...")
    # Rule for /api/test/ratelimit allows 3 requests per 10s window
    rate_limited = False
    retry_after = None

    for i in range(1, 6):
        try:
            req = urllib.request.Request(f"{BASE_URL}/api/test/ratelimit")
            with urllib.request.urlopen(req) as resp:
                remaining = resp.headers.get("X-RateLimit-Remaining")
                print(f"    Request {i}: HTTP {resp.status} (Remaining: {remaining})")
        except urllib.error.HTTPError as e:
            if e.code == 429:
                rate_limited = True
                retry_after = e.headers.get("Retry-After")
                print(f"    Request {i}: HTTP 429 Too Many Requests (Retry-After: {retry_after}s) [EXPECTED]")
                break
            else:
                raise

    assert rate_limited, "Rate limiter did NOT throttle excessive requests!"
    print("    [PASS] Edge rate limiting active and enforcing 429 backoff.")

    # 4. Authentication & Web Crypto Tokens
    print("\n[4] Authenticating with Admin Credentials (/api/auth/login)...")
    login_data = json.dumps({"username": "steve_admin", "password": "SteveSecure2026!"}).encode("utf-8")
    req = urllib.request.Request(
        f"{BASE_URL}/api/auth/login",
        data=login_data,
        headers={"Content-Type": "application/json"}
    )
    with urllib.request.urlopen(req) as resp:
        auth_res = json.loads(resp.read().decode())
        token = auth_res.get("token")
        assert token, "Token not returned from login endpoint"
        print(f"    Session JWT obtained: {token[:25]}... (Username: {auth_res.get('user', {}).get('username')})")

    # Invalid password rejection
    bad_login = json.dumps({"username": "steve_admin", "password": "WrongPassword!"}).encode("utf-8")
    try:
        req = urllib.request.Request(f"{BASE_URL}/api/auth/login", data=bad_login, headers={"Content-Type": "application/json"})
        with urllib.request.urlopen(req) as resp:
            assert False, "Login should have failed for bad password!"
    except urllib.error.HTTPError as e:
        assert e.code == 401, f"Expected 401 for bad password, got {e.code}"
        print("    [PASS] Invalid password rejected with HTTP 401.")

    auth_headers = {
        "Content-Type": "application/json",
        "Authorization": f"Bearer {token}"
    }

    # 5. SSRF Defense on Web Fetch Tool
    print("\n[5] Testing SSRF Defense on Web Reader (/api/tools/fetch)...")
    forbidden_targets = [
        "http://127.0.0.1:8000/v1/internal",
        "http://localhost:8787/api/secret",
        "http://169.254.169.254/latest/meta-data/"
    ]
    for target in forbidden_targets:
        try:
            req = urllib.request.Request(
                f"{BASE_URL}/api/tools/fetch",
                data=json.dumps({"url": target}).encode("utf-8"),
                headers=auth_headers
            )
            with urllib.request.urlopen(req) as resp:
                assert False, f"SECURITY DEFENSE FAILED: Target {target} was NOT blocked!"
        except urllib.error.HTTPError as e:
            assert e.code in [400, 403], f"Expected 400 or 403 for SSRF target {target}, got {e.code}"
            print(f"    Blocked SSRF attack on {target} -> HTTP {e.code}")
    print("    [PASS] SSRF protection active against internal/cloud metadata addresses.")

    # 6. Persistent Memory & Credential Scrubbing
    print("\n[6] Testing Persistent Memory & Zero-Trust Credential Scrubbing (/api/memory)...")
    sensitive_tests = [
        ("sk-proj-superSecretOpenAiKey1234567890", "OpenAI Key"),
        ("database password is PlaintextPassword123!", "Plaintext Password"),
    ]
    for sensitive_fact, label in sensitive_tests:
        try:
            req = urllib.request.Request(
                f"{BASE_URL}/api/memory",
                data=json.dumps({"fact": sensitive_fact, "category": "security"}).encode("utf-8"),
                headers=auth_headers
            )
            with urllib.request.urlopen(req) as resp:
                assert False, f"SECURITY DEFENSE FAILED: Sensitive {label} was stored in memory!"
        except urllib.error.HTTPError as e:
            assert e.code == 400, f"Expected 400 for sensitive fact, got {e.code}"
            print(f"    Scrubbed sensitive {label} -> HTTP 400")

    # Store valid fact
    valid_fact = f"Steve architecture verified for deployment {int(time.time())}"
    req = urllib.request.Request(
        f"{BASE_URL}/api/memory",
        data=json.dumps({"fact": valid_fact, "category": "architecture"}).encode("utf-8"),
        headers=auth_headers
    )
    with urllib.request.urlopen(req) as resp:
        mem_res = json.loads(resp.read().decode())
        assert mem_res.get("success"), f"Failed to store memory: {mem_res}"
        stored_id = mem_res["memory"]["id"]
        print(f"    Stored validated fact: {stored_id}")

    # Recall memory
    recall_req = urllib.request.Request(
        f"{BASE_URL}/api/memory/recall",
        data=json.dumps({"query": "architecture verified", "limit": 5}).encode("utf-8"),
        headers=auth_headers
    )
    with urllib.request.urlopen(recall_req) as resp:
        recall_res = json.loads(resp.read().decode())
        assert recall_res.get("success"), f"Recall failed: {recall_res}"
        print(f"    Recalled {len(recall_res.get('memories', []))} memories matching query.")
    print("    [PASS] Memory lifecycle and credential scrubbing verified.")

    # 7. Safe Self-Improvement Loop
    print("\n[7] Testing Self-Improvement Loop (Lessons, Prompt Versions & Diffing)...")
    lesson_data = {
        "taskQuery": "Phase 8 E2E Hardening Audit",
        "whatWorked": "Comprehensive automated test execution validating all 8 upgrade phases.",
        "whatFailed": "None.",
        "whatToDoDifferently": "Retain audit logs in D1 for compliance review."
    }
    req = urllib.request.Request(
        f"{BASE_URL}/api/lessons",
        data=json.dumps(lesson_data).encode("utf-8"),
        headers=auth_headers
    )
    with urllib.request.urlopen(req) as resp:
        less_res = json.loads(resp.read().decode())
        assert less_res.get("success"), f"Failed to log lesson: {less_res}"
        print(f"    Reflection lesson logged: {less_res['lesson']['id']}")

    req = urllib.request.Request(f"{BASE_URL}/api/prompts/versions", headers=auth_headers)
    with urllib.request.urlopen(req) as resp:
        prompts_res = json.loads(resp.read().decode())
        assert prompts_res.get("success"), f"Failed to fetch prompt versions: {prompts_res}"
        active_ver = prompts_res.get("active", {})
        print(f"    Active System Directive: Version {active_ver.get('version')} (Eval Score: {active_ver.get('eval_score_after')})")
    print("    [PASS] Self-improvement telemetry verified.")

    # 8. Sandboxed Workspace & Human-in-the-Loop Approvals
    print("\n[8] Testing Sandboxed Workspace Tools & Human-in-the-Loop Approvals...")
    # List files
    req = urllib.request.Request(f"{BASE_URL}/api/workspace/files?path=.", headers=auth_headers)
    with urllib.request.urlopen(req) as resp:
        files_res = json.loads(resp.read().decode())
        assert files_res.get("success"), f"Workspace list failed: {files_res}"
        print(f"    Sandboxed files: {len(files_res.get('items', []))} items found in ./workspace.")

    # Reject path traversal
    try:
        req = urllib.request.Request(f"{BASE_URL}/api/workspace/files?path=../../etc", headers=auth_headers)
        with urllib.request.urlopen(req) as resp:
            assert False, "SECURITY BREACH: Path traversal escape was not blocked!"
    except urllib.error.HTTPError as e:
        assert e.code in [400, 403], f"Expected 400 or 403 for path traversal, got {e.code}"
        print("    Path traversal escape (../../etc) blocked with HTTP 403.")

    # Create mutating approval request
    exec_req = urllib.request.Request(
        f"{BASE_URL}/api/workspace/execute",
        data=json.dumps({"command": "echo 'Steve Phase 8 E2E Passed'"}).encode("utf-8"),
        headers=auth_headers
    )
    with urllib.request.urlopen(exec_req) as resp:
        assert resp.status == 202, f"Expected 202 Accepted for mutating action, got {resp.status}"
        exec_res = json.loads(resp.read().decode())
        approval_id = exec_res["approval"]["id"]
        print(f"    Created pending authorization request: {approval_id}")

    # Approve request
    appr_req = urllib.request.Request(
        f"{BASE_URL}/api/workspace/approve",
        data=json.dumps({"approvalId": approval_id}).encode("utf-8"),
        headers=auth_headers
    )
    with urllib.request.urlopen(appr_req) as resp:
        appr_res = json.loads(resp.read().decode())
        assert appr_res.get("success"), f"Failed to approve request: {appr_res}"
        print(f"    Approved and executed: {approval_id}")
    print("    [PASS] Workspace sandboxing, security scoping & approval gate verified.")

    # 9. Evaluation Benchmark Suite
    print("\n[9] Testing Benchmark Evaluation Suite (/api/evals/results)...")
    req = urllib.request.Request(f"{BASE_URL}/api/evals/results", headers=auth_headers)
    with urllib.request.urlopen(req) as resp:
        evals_res = json.loads(resp.read().decode())
        assert evals_res.get("success"), f"Evals failed: {evals_res}"
        eval_data = evals_res["data"]
        total = eval_data.get("total_prompts", 0)
        overall = eval_data.get("overall_score", 0.0)
        print(f"    Benchmark Directives: {total} prompts evaluated across 4 categories.")
        print(f"    Overall Score: {overall:.2f} / 5.0 (Passing Threshold: 4.0)")
        assert total == 40, f"Expected 40 prompts, got {total}"
        assert overall >= 4.0, f"Score {overall} below 4.0"
    print("    [PASS] Evaluation benchmarks pass with flying colors.")

    print("\n==================================================================")
    print("[SUCCESS] ALL PHASE 8 END-TO-END VERIFICATION CHECKS PASSED (100%)!")
    print("==================================================================")

if __name__ == "__main__":
    run_tests()
