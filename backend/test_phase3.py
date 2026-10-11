import urllib.request
import urllib.error
import json
import time

def run_tests():
    print("==================================================")
    print("PHASE 3: PERSISTENT MEMORY (D1/KV + SENSITIVE FILTER + TOOLS)")
    print("==================================================")

    # 1. Login to Cloudflare Worker (:8787)
    print("\n[1] Authenticating to Edge Worker (:8787)...")
    login_data = json.dumps({"username": "steve_admin", "password": "SteveSecure2026!"}).encode("utf-8")
    req = urllib.request.Request(
        "http://127.0.0.1:8787/api/auth/login",
        data=login_data,
        headers={"Content-Type": "application/json"}
    )
    with urllib.request.urlopen(req) as resp:
        token = json.loads(resp.read().decode())["token"]
    print("    Token obtained successfully.")

    headers = {
        "Content-Type": "application/json",
        "Authorization": f"Bearer {token}"
    }

    # 2. Test Sensitive Credential Filter Rejection
    print("\n[2] Testing Zero-Trust Sensitive Credential Filter...")
    sensitive_payloads = [
        ("sk-proj-abc12345678901234567890xyz", "OpenAI Secret Key"),
        ("My database password is superSecretPassword2026!", "Plaintext Password"),
        ("eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.doNotStoreThisSecretJwt", "JWT Token"),
        ("AKIAIOSFODNN7EXAMPLE", "AWS Access Key"),
        ("bearer secret_bearer_token_value_here", "Bearer Token"),
    ]

    for sensitive_fact, label in sensitive_payloads:
        body = json.dumps({"fact": sensitive_fact, "category": "security"}).encode("utf-8")
        req = urllib.request.Request("http://127.0.0.1:8787/api/memory", data=body, headers=headers)
        try:
            with urllib.request.urlopen(req) as resp:
                assert False, f"SECURITY BREACH: Sensitive {label} was allowed into memory!"
        except urllib.error.HTTPError as e:
            assert e.code == 400, f"Expected HTTP 400 for sensitive data, got {e.code}"
            err_text = e.read().decode("utf-8")
            print(f"    REJECTED (400): {label} -> {err_text[:75]}...")

    print("    Sensitive Filter Verified: All credential patterns blocked.")

    # 3. Test Storing Valid Facts (remember)
    print("\n[3] Testing Storing Valid Facts in Persistent Memory...")
    facts_to_store = [
        ("User prefers TypeScript for full-stack edge systems", "preference"),
        ("Deploy zero-trust edge policies with PBKDF2 hashing", "security"),
    ]

    stored_ids = []
    for fact_text, cat in facts_to_store:
        body = json.dumps({"fact": fact_text, "category": cat}).encode("utf-8")
        req = urllib.request.Request("http://127.0.0.1:8787/api/memory", data=body, headers=headers)
        with urllib.request.urlopen(req) as resp:
            data = json.loads(resp.read().decode("utf-8"))
            assert data.get("success") is True
            mem = data.get("memory", {})
            stored_ids.append(mem.get("id"))
            print(f"    Stored ({cat}): '{mem.get('fact')}' (ID: {mem.get('id')})")

    # 4. Test Semantic / Keyword Recall Endpoint
    print("\n[4] Testing Context Recall Endpoint (/api/memory/recall)...")
    recall_body = json.dumps({"query": "what language do I prefer?", "limit": 5}).encode("utf-8")
    req = urllib.request.Request("http://127.0.0.1:8787/api/memory/recall", data=recall_body, headers=headers)
    with urllib.request.urlopen(req) as resp:
        recall_res = json.loads(resp.read().decode("utf-8"))
        assert recall_res.get("success") is True
        mems = recall_res.get("memories", [])
        print(f"    Recalled {len(mems)} matching memories.")
        for m in mems:
            print(f"    - [{m.get('category')}] {m.get('fact')}")
        assert any("TypeScript" in m.get("fact", "") for m in mems), "Expected TypeScript memory in recall!"

    # 5. Test List, Update, and Forget Endpoints
    print("\n[5] Testing List, Update, and Forget...")
    # List
    req = urllib.request.Request("http://127.0.0.1:8787/api/memory", headers=headers)
    with urllib.request.urlopen(req) as resp:
        list_res = json.loads(resp.read().decode("utf-8"))
        print(f"    Total memories in store: {len(list_res.get('memories', []))}")

    # Update
    if stored_ids:
        test_id = stored_ids[0]
        update_body = json.dumps({"fact": "User prefers TypeScript and React strictly", "category": "preference"}).encode("utf-8")
        req = urllib.request.Request(f"http://127.0.0.1:8787/api/memory/{test_id}", data=update_body, headers=headers, method="PUT")
        with urllib.request.urlopen(req) as resp:
            up_res = json.loads(resp.read().decode("utf-8"))
            print(f"    Updated: '{up_res.get('memory', {}).get('fact')}'")

        # Forget
        del_req = urllib.request.Request(f"http://127.0.0.1:8787/api/memory/{test_id}", headers=headers, method="DELETE")
        with urllib.request.urlopen(del_req) as resp:
            del_res = json.loads(resp.read().decode("utf-8"))
            print(f"    Purged memory: {del_res.get('id')}")

    # 6. Test End-to-End Chat Memory Acceptance Criteria:
    # "Remember that I prefer TypeScript" -> then ask "what language do I prefer?" in a NEW chat.
    print("\n[6] Testing End-to-End Chat Acceptance Criteria...")
    
    # Step A: "Remember that I prefer TypeScript"
    chat_prompt1 = "Remember that I prefer TypeScript"
    print(f"    Sending: '{chat_prompt1}'")
    req_chat1 = urllib.request.Request(
        "http://127.0.0.1:8787/api/chat/stream",
        data=json.dumps({"messages": [{"role": "user", "content": chat_prompt1}], "stream": True}).encode("utf-8"),
        headers=headers
    )
    tokens1 = []
    tool_calls1 = []
    with urllib.request.urlopen(req_chat1) as resp:
        for line in resp:
            text = line.decode("utf-8").strip()
            if text.startswith("data: ") and not text.startswith("data: [DONE]"):
                try:
                    p = json.loads(text[6:])
                    if p.get("type") == "token":
                        tokens1.append(p.get("content", ""))
                    elif p.get("type") == "tool_call":
                        tool_calls1.append(p)
                except Exception:
                    pass

    reply1 = "".join(tokens1)
    print(f"    Tool calls: {[tc.get('tool') for tc in tool_calls1]}")
    print(f"    Reply: {reply1[:120]}...")
    assert "remember" in [tc.get("tool") for tc in tool_calls1], "Expected remember tool call!"

    # Step B: NEW chat query: "what language do I prefer?"
    chat_prompt2 = "what language do I prefer?"
    print(f"\n    Sending in NEW chat: '{chat_prompt2}'")
    req_chat2 = urllib.request.Request(
        "http://127.0.0.1:8787/api/chat/stream",
        data=json.dumps({"messages": [{"role": "user", "content": chat_prompt2}], "stream": True}).encode("utf-8"),
        headers=headers
    )
    tokens2 = []
    with urllib.request.urlopen(req_chat2) as resp:
        for line in resp:
            text = line.decode("utf-8").strip()
            if text.startswith("data: ") and not text.startswith("data: [DONE]"):
                try:
                    p = json.loads(text[6:])
                    if p.get("type") == "token":
                        tokens2.append(p.get("content", ""))
                except Exception:
                    pass

    reply2 = "".join(tokens2)
    print(f"    Reply in NEW chat: {reply2}")
    assert "TypeScript" in reply2 or "typescript" in reply2.lower(), f"Expected TypeScript in reply, got: {reply2}"

    print("\n==================================================")
    print(" ALL PHASE 3 ACCEPTANCE CRITERIA PASSED!")
    print("==================================================")

if __name__ == "__main__":
    run_tests()
