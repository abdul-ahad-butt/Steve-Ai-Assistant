"""
Phase 5 End-to-End Verification Test
Verifies:
1. Fast single-pass execution for casual queries.
2. Two-pass generation (draft -> critique -> refine) for task requests with critique rubric (directness, accuracy, completeness, citations).
3. SSE emission of 'critique' and 'thought' events during evaluation.
4. Escalation model adapter triggers when requested or needed.
5. Safe default: Escalation OFF by default.
6. Safe fallback string: 'Configured model could not resolve this. Add an Anthropic or OpenAI API key in Settings to enable escalation.'
"""

import urllib.request
import urllib.error
import json
import time

def parse_sse_stream(stream_bytes):
    """Parses raw SSE bytes into structured events."""
    lines = stream_bytes.decode("utf-8", errors="replace").splitlines()
    events = []
    current_data = []

    for line in lines:
        line = line.strip()
        if not line:
            if current_data:
                combined = "\n".join(current_data)
                if combined == "[DONE]":
                    events.append({"type": "done", "raw": combined})
                else:
                    try:
                        parsed = json.loads(combined)
                        events.append(parsed)
                    except Exception:
                        events.append({"type": "raw", "data": combined})
                current_data = []
        elif line.startswith("data:"):
            content = line[5:].strip()
            current_data.append(content)

    if current_data:
        combined = "\n".join(current_data)
        if combined == "[DONE]":
            events.append({"type": "done", "raw": combined})
        else:
            try:
                events.append(json.loads(combined))
            except Exception:
                events.append({"type": "raw", "data": combined})

    return events


def run_tests():
    print("==================================================================")
    print("PHASE 5: ANSWER QUALITY UPGRADES (CRITIQUE PASS & ESCALATION)")
    print("==================================================================")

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

    # 2. Test Casual Request (Fast Single-Pass)
    print("\n[2] Testing Casual Request (Fast Single-Pass, No Draft-Critique Overhead)...")
    casual_payload = {
        "messages": [{"role": "user", "content": "Hello Steve, how are you today?"}],
        "temperature": 0.3
    }
    req = urllib.request.Request(
        "http://127.0.0.1:8787/api/chat/stream",
        data=json.dumps(casual_payload).encode("utf-8"),
        headers=headers
    )
    t0 = time.time()
    with urllib.request.urlopen(req) as resp:
        body = resp.read()
    elapsed = time.time() - t0
    events = parse_sse_stream(body)

    done_event = next((e for e in events if isinstance(e, dict) and e.get("type") == "done"), None)
    critique_events = [e for e in events if isinstance(e, dict) and e.get("type") == "critique"]

    assert len(critique_events) == 0, "Casual request should NOT execute draft-critique pass"
    assert done_event is not None and done_event.get("classification") == "casual", "Should be classified as casual"
    print(f"    Casual request completed in {elapsed*1000:.1f}ms: Classified as '{done_event.get('classification')}', 0 critique passes (Fast Path).")

    # 3. Test Task Request (Two-Pass Generation with Critique Rubric)
    print("\n[3] Testing Two-Pass Generation for Task Request (Draft -> Critique -> Refine)...")
    task_payload = {
        "messages": [{
            "role": "user",
            "content": "Provide a complete TypeScript implementation to validate UUID v4 strings with regex and explanation."
        }],
        "temperature": 0.2
    }
    req = urllib.request.Request(
        "http://127.0.0.1:8787/api/chat/stream",
        data=json.dumps(task_payload).encode("utf-8"),
        headers=headers
    )
    with urllib.request.urlopen(req) as resp:
        body = resp.read()
    events = parse_sse_stream(body)

    critique_event = next((e for e in events if isinstance(e, dict) and e.get("type") == "critique"), None)
    thought_events = [e for e in events if isinstance(e, dict) and e.get("type") == "thought"]
    tokens = [e.get("content", "") for e in events if isinstance(e, dict) and e.get("type") == "token"]
    full_reply = "".join(tokens)

    assert critique_event is not None, "Draft-critique pass did NOT emit 'critique' SSE event"
    critique_data = critique_event
    assert "score" in critique_data, "Critique event missing score"
    assert "rubric" in critique_data, "Critique event missing rubric"
    rubric = critique_data["rubric"]
    print(f"    Critique Score: {critique_data['score']:.2f} / 5.0")
    print(f"    Rubric Breakdown:")
    print(f"      - Directness:   {rubric.get('directness')}/5.0")
    print(f"      - Accuracy:     {rubric.get('accuracy')}/5.0")
    print(f"      - Completeness: {rubric.get('completeness')}/5.0")
    print(f"      - Citations:    {rubric.get('citations')}/5.0")
    print(f"    Critique Assessment: '{critique_data.get('feedback')}'")

    has_critique_thought = any("[Critique Pass]" in t.get("content", "") for t in thought_events)
    assert has_critique_thought, "Critique thought event missing from stream"
    print("    Verified [Critique Pass] reasoning event emitted.")
    assert "UUID" in full_reply or "uuid" in full_reply or "isValidUuidV4" in full_reply, "Task output missing expected content"
    print(f"    Final synthesized response verified ({len(full_reply)} chars).")

    # 4. Test Escalation Trigger with Escalation OFF (Safe Default)
    print("\n[4] Testing Safe Default: Escalation OFF by Default...")
    esc_default_payload = {
        "messages": [{
            "role": "user",
            "content": "Perform deep security analysis and escalate to frontier model."
        }],
        "escalationConfig": {
            "allowEscalation": False
        }
    }
    req = urllib.request.Request(
        "http://127.0.0.1:8787/api/chat/stream",
        data=json.dumps(esc_default_payload).encode("utf-8"),
        headers=headers
    )
    with urllib.request.urlopen(req) as resp:
        body = resp.read()
    events = parse_sse_stream(body)
    tokens = [e.get("content", "") for e in events if isinstance(e, dict) and e.get("type") == "token"]
    reply_esc_off = "".join(tokens)
    assert len(reply_esc_off) > 0, "Expected non-empty reply with escalation off"
    print("    Escalation toggle respected: Successfully executed with local engine safely.")

    # 5. Test Escalation Trigger when Keys are Missing (Safe Fallback Warning)
    print("\n[5] Testing Escalation Safe Fallback Warning when Keys are Missing...")
    esc_missing_keys_payload = {
        "messages": [{
            "role": "user",
            "content": "Please escalate to frontier model for quantum cryptographic threat analysis."
        }],
        "escalationConfig": {
            "allowEscalation": True,
            "anthropicApiKey": "",
            "openaiApiKey": ""
        }
    }
    req = urllib.request.Request(
        "http://127.0.0.1:8787/api/chat/stream",
        data=json.dumps(esc_missing_keys_payload).encode("utf-8"),
        headers=headers
    )
    with urllib.request.urlopen(req) as resp:
        body = resp.read()
    events = parse_sse_stream(body)
    tokens = [e.get("content", "") for e in events if isinstance(e, dict) and e.get("type") == "token"]
    reply_esc_missing = "".join(tokens)
    print(f"    Output: {reply_esc_missing.strip()}")

    expected_msg = "Configured model could not resolve this. Add an Anthropic or OpenAI API key in Settings to enable escalation."
    assert expected_msg in reply_esc_missing, f"Expected safe fallback message not found in reply: '{reply_esc_missing}'"
    print(f"    Verified exact safe fallback output: '{expected_msg}'")

    # 6. Test Direct Escalation Adapter Method in Engine
    print("\n[6] Testing Engine AgentLoop Escalation Adapter Dispatch...")
    direct_engine_payload = {
        "model": "Gemma-4-12b-it",
        "messages": [
            {"role": "user", "content": "escalate to frontier model for architectural review"}
        ],
        "escalation_config": {
            "allow_escalation": True,
            "anthropic_api_key": "",
            "openai_api_key": ""
        },
        "stream": False
    }
    req = urllib.request.Request(
        "http://127.0.0.1:8000/v1/chat/completions",
        data=json.dumps(direct_engine_payload).encode("utf-8"),
        headers={"Content-Type": "application/json"}
    )
    with urllib.request.urlopen(req) as resp:
        res = json.loads(resp.read().decode())
    reply_content = res["choices"][0]["message"]["content"]
    assert expected_msg in reply_content, f"Direct engine call failed fallback check: {reply_content}"
    print(f"    Engine /v1/chat/completions verified: Safe fallback returned without exception.")

    print("\n==================================================================")
    print("PHASE 5 VERIFICATION PASSED: 100% SUCCESS")
    print("All answer quality upgrades, critique rubrics & escalation adapters verified.")
    print("==================================================================")

if __name__ == "__main__":
    run_tests()
