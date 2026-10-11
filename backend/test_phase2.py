import urllib.request
import json
import time

def run_tests():
    print("==================================================")
    print("PHASE 2: INTERNET ACCESS (SEARCH + FETCH + SSRF)")
    print("==================================================")

    # 1. Acquire JWT
    print("\n[1] Authenticating to Edge Worker (:8787)...")
    login_data = json.dumps({"username": "steve_admin", "password": "SteveSecure2026!"}).encode("utf-8")
    req = urllib.request.Request("http://127.0.0.1:8787/api/auth/login", data=login_data, headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(req) as resp:
        token = json.loads(resp.read().decode())["token"]
    print("    Token obtained successfully.")

    headers = {
        "Content-Type": "application/json",
        "Authorization": f"Bearer {token}"
    }

    # 2. Test SSRF Protection on /api/tools/fetch
    print("\n[2] Testing SSRF Defense on /api/tools/fetch...")
    ssrf_targets = [
        ("http://127.0.0.1:8000/health", "Loopback IPv4"),
        ("http://localhost:8787/api/health", "Localhost hostname"),
        ("file:///etc/passwd", "Non-HTTP file scheme"),
        ("http://169.254.169.254/latest/meta-data/", "AWS Cloud Metadata IP"),
        ("http://192.168.1.1/admin", "Private RFC1918 192.168.x"),
        ("http://10.0.0.1/status", "Private RFC1918 10.x"),
        ("http://[::1]/", "IPv6 Loopback"),
    ]

    for target_url, description in ssrf_targets:
        fetch_body = json.dumps({"url": target_url}).encode("utf-8")
        req = urllib.request.Request("http://127.0.0.1:8787/api/tools/fetch", data=fetch_body, headers=headers)
        try:
            with urllib.request.urlopen(req) as resp:
                print(f"    FAIL: {description} ({target_url}) was not blocked! HTTP {resp.status}")
                assert False, f"SSRF vulnerability: {target_url} was allowed!"
        except urllib.error.HTTPError as e:
            err_body = e.read().decode("utf-8")
            assert e.code in [403, 500], f"Expected 403 or 500, got {e.code}"
            print(f"    BLOCKED ({e.code}): {description} -> {err_body[:90]}")

    # 3. Test Legitimate URL Fetch with <untrusted_web_content> tags
    print("\n[3] Testing Legitimate URL Fetch (https://example.com)...")
    fetch_body = json.dumps({"url": "https://example.com"}).encode("utf-8")
    req = urllib.request.Request("http://127.0.0.1:8787/api/tools/fetch", data=fetch_body, headers=headers)
    with urllib.request.urlopen(req) as resp:
        data = json.loads(resp.read().decode("utf-8"))

    print(f"    Success: {data.get('success')}")
    print(f"    Page Title: '{data.get('title')}'")
    print(f"    Resolved URL: {data.get('url')}")
    print(f"    Content Length: {data.get('chars')} chars")
    content = data.get("content", "")
    assert "<untrusted_web_content>" in content, "Missing <untrusted_web_content> tag!"
    assert "</untrusted_web_content>" in content, "Missing </untrusted_web_content> tag!"
    print(f"    Tag Defense Verified: Content properly encapsulated in <untrusted_web_content> tags.")
    print(f"    Preview: {content[:150]}...")

    # 4. Test Search Endpoint /api/tools/search
    print("\n[4] Testing /api/tools/search Endpoint...")
    search_body = json.dumps({"query": "Cloudflare Workers documentation", "count": 3}).encode("utf-8")
    req = urllib.request.Request("http://127.0.0.1:8787/api/tools/search", data=search_body, headers=headers)
    try:
        with urllib.request.urlopen(req) as resp:
            search_res = json.loads(resp.read().decode("utf-8"))
            print(f"    Provider: {search_res.get('provider')}")
            print(f"    Results Count: {len(search_res.get('results', []))}")
    except urllib.error.HTTPError as e:
        err_text = e.read().decode("utf-8")
        print(f"    Status {e.code}: {err_text}")
        # As per rule 3: If API key is not configured, report the exact missing configuration
        assert "credentials not configured" in err_text or "API key" in err_text or e.code == 200

    print("\n ALL PHASE 2 TESTS PASSED!")

if __name__ == "__main__":
    run_tests()
