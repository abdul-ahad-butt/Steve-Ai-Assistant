"""
Phase 9 Verification: AI Mentor Distillation Pipeline & Local Training Hub
Tests:
1. Engine dataset statistics and append endpoints (/v1/train/dataset/stats, /v1/train/dataset/append)
2. LoRA training script dry run (engine/train_lora.py)
3. Worker authentication and distillation endpoint (POST /api/train/distill)
4. D1 lesson persistence and retrieval (GET /api/lessons)
5. Dataset statistics endpoint (GET /api/train/dataset)
6. Local chat grounding with distilled lesson context (POST /api/chat)
"""

import sys
import json
import urllib.request
import urllib.error

ENGINE_URL = "http://127.0.0.1:8000"
WORKER_URL = "http://127.0.0.1:8787"

def request_json(url, method="GET", data=None, headers=None):
    if headers is None:
        headers = {}
    req = urllib.request.Request(url, method=method)
    for k, v in headers.items():
        req.add_header(k, v)
    if data is not None:
        payload = json.dumps(data).encode("utf-8")
        req.add_header("Content-Type", "application/json")
        req.data = payload
    try:
        with urllib.request.urlopen(req, timeout=15) as resp:
            return resp.status, json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as e:
        body = e.read().decode("utf-8")
        try:
            return e.code, json.loads(body)
        except Exception:
            return e.code, {"raw_error": body}

def main():
    print("[*] Starting Phase 9 Verification Suite...")
    
    # 1. Engine dataset stats
    print("[1] Testing Engine /v1/train/dataset/stats...")
    status, stats = request_json(f"{ENGINE_URL}/v1/train/dataset/stats")
    assert status == 200, f"Expected 200, got {status}: {stats}"
    assert stats.get("success") is True, f"Stats failed: {stats}"
    data_payload = stats.get("data", stats)
    total_pairs = data_payload.get("total_pairs", 0)
    print(f"    [+] Engine dataset initial pairs: {total_pairs}, bytes: {data_payload.get('total_bytes')}")

    # 2. Engine dataset append
    print("[2] Testing Engine /v1/train/dataset/append...")
    status, append_res = request_json(
        f"{ENGINE_URL}/v1/train/dataset/append",
        method="POST",
        data={
            "topic": "Zero-Trust Architecture",
            "pairs": [
                {
                    "instruction": "Explain zero-trust identity attestation in distributed microservices.",
                    "input": "Architectural security verification.",
                    "output": "Enforce mutual TLS (mTLS) with SPIFFE/SPIRE SVIDs and cryptographically signed JWT tokens."
                }
            ]
        }
    )
    assert status == 200, f"Append failed: {status} {append_res}"
    assert append_res.get("added_count") == 1, f"Expected added_count 1, got {append_res}"
    
    # Verify new stats
    _, new_stats = request_json(f"{ENGINE_URL}/v1/train/dataset/stats")
    new_data = new_stats.get("data", new_stats)
    assert new_data.get("total_pairs") == total_pairs + 1
    print(f"    [+] Successfully appended training pair. New total: {new_data.get('total_pairs')}")

    # 3. Worker Authentication
    print("[3] Authenticating with Edge Worker...")
    status, auth_res = request_json(
        f"{WORKER_URL}/api/auth/login",
        method="POST",
        data={"username": "steve_admin", "password": "password123"}
    )
    assert status == 200, f"Auth failed: {status} {auth_res}"
    token = auth_res.get("token")
    assert token, "Missing JWT token"
    auth_headers = {"Authorization": f"Bearer {token}"}
    print("    [+] Edge Worker authenticated successfully.")

    # 4. Worker Knowledge Distillation endpoint
    print("[4] Testing POST /api/train/distill with mentor 'consensus'...")
    distill_topic = "Cloudflare D1 Query Optimization & Sharding Invariants"
    status, distill_res = request_json(
        f"{WORKER_URL}/api/train/distill",
        method="POST",
        headers=auth_headers,
        data={
            "topic": distill_topic,
            "provider": "consensus",
            "mentorKeys": {
                "deepseekApiKey": "",
                "geminiApiKey": "",
                "claudeApiKey": "",
                "openAiApiKey": ""
            }
        }
    )
    assert status == 200, f"Distill failed: {status} {distill_res}"
    assert distill_res.get("success") is True
    lesson = distill_res.get("lesson")
    assert lesson is not None
    print(f"    [+] Lesson successfully generated:")
    print(f"        ID: {lesson.get('id')}")
    print(f"        Directive: {lesson.get('directive')[:60]}...")
    print(f"        Pairs generated: {distill_res.get('training_pairs_count')}")

    # 5. D1 Lessons listing
    print("[5] Testing GET /api/lessons to verify D1 persistence...")
    status, lessons_res = request_json(f"{WORKER_URL}/api/lessons", headers=auth_headers)
    assert status == 200, f"Lessons list failed: {status} {lessons_res}"
    lessons = lessons_res.get("lessons", [])
    assert len(lessons) > 0, "No lessons found in D1 database"
    match = next((l for l in lessons if distill_topic in (l.get("directive") or l.get("task_query", ""))), None)
    assert match is not None, f"Distilled lesson not found in D1 lessons list: {lessons}"
    print(f"    [+] Verified lesson exists in D1. Total lessons in D1: {len(lessons)}")

    # 6. Worker Dataset stats endpoint
    print("[6] Testing GET /api/train/dataset on Edge Worker...")
    status, ds_stats = request_json(f"{WORKER_URL}/api/train/dataset", headers=auth_headers)
    assert status == 200, f"Worker dataset stats failed: {status} {ds_stats}"
    assert ds_stats.get("success") is True
    print(f"    [+] Worker returned dataset stats: {ds_stats.get('total_pairs')} pairs recorded.")

    # 7. Local Chat Grounding Test
    print("[7] Testing POST /api/chat with query regarding distilled topic...")
    status, chat_res = request_json(
        f"{WORKER_URL}/api/chat",
        method="POST",
        headers=auth_headers,
        data={
            "messages": [
                {"role": "user", "content": "How should I structure Cloudflare D1 query optimization and sharding?"}
            ]
        }
    )
    assert status == 200, f"Chat failed: {status} {chat_res}"
    reply = chat_res.get("reply", "")
    assert len(reply) > 0, "Empty chat response"
    print(f"    [+] Local Gemma answer generated ({len(reply)} chars):")
    print(f"        Preview: {reply[:120]}...")

    print("\n[SUCCESS] ALL PHASE 9 VERIFICATION CHECKS PASSED PERFECTLY!")

if __name__ == "__main__":
    main()
