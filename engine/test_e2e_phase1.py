import urllib.request
import json
import time

def test_e2e():
    print("=== STEP 1: Login to Cloudflare Worker (:8787) ===")
    login_data = json.dumps({"username": "steve_admin", "password": "SteveSecure2026!"}).encode("utf-8")
    login_req = urllib.request.Request(
        "http://127.0.0.1:8787/api/auth/login",
        data=login_data,
        headers={"Content-Type": "application/json"}
    )
    with urllib.request.urlopen(login_req) as resp:
        token = json.loads(resp.read().decode("utf-8"))["token"]
    print("Login successful! Token acquired.")

    headers = {
        "Content-Type": "application/json",
        "Authorization": f"Bearer {token}"
    }

    # Test 1: Casual "Hi"
    print("\n=== STEP 2: Testing Casual 'Hi' Query through Edge Worker ===")
    chat_data = json.dumps({
        "messages": [{"role": "user", "content": "Hi"}],
        "stream": True
    }).encode("utf-8")

    req = urllib.request.Request("http://127.0.0.1:8787/api/chat/stream", data=chat_data, headers=headers)
    t0 = time.time()
    casual_events = []
    casual_text = []
    with urllib.request.urlopen(req) as resp:
        for line in resp:
            text = line.decode("utf-8").strip()
            if text.startswith("event: "):
                casual_events.append(text[7:].strip())
            elif text.startswith("data: ") and not text.startswith("data: [DONE]"):
                try:
                    payload = json.loads(text[6:])
                    if payload.get("type") == "token":
                        casual_text.append(payload.get("content", ""))
                except Exception:
                    pass
    casual_latency = (time.time() - t0) * 1000
    print(f"Events: {casual_events}")
    print(f"Response: {''.join(casual_text)}")
    print(f"Latency: {casual_latency:.2f}ms")
    assert "tool_call" not in casual_events, "Casual query must not trigger tool calls!"
    assert "thought" not in casual_events, "Casual query must not have thought block!"

    # Test 2: Task "What's the latest stable Node.js version?"
    print("\n=== STEP 3: Testing Task Query through Edge Worker ===")
    node_query = "What's the latest stable Node.js version?"
    chat_data_task = json.dumps({
        "messages": [{"role": "user", "content": node_query}],
        "stream": True
    }).encode("utf-8")

    req2 = urllib.request.Request("http://127.0.0.1:8787/api/chat/stream", data=chat_data_task, headers=headers)
    t0 = time.time()
    task_events = []
    task_text = []
    tool_calls = []
    tool_results = []
    with urllib.request.urlopen(req2) as resp:
        for line in resp:
            text = line.decode("utf-8").strip()
            if text.startswith("event: "):
                task_events.append(text[7:].strip())
            elif text.startswith("data: ") and not text.startswith("data: [DONE]"):
                try:
                    payload = json.loads(text[6:])
                    if payload.get("type") == "token":
                        task_text.append(payload.get("content", ""))
                    elif payload.get("type") == "tool_call":
                        tool_calls.append(payload)
                    elif payload.get("type") == "tool_result":
                        tool_results.append(payload)
                except Exception:
                    pass
    task_latency = (time.time() - t0) * 1000
    print(f"Events captured: {set(task_events)}")
    print(f"Tool calls ({len(tool_calls)}): {json.dumps(tool_calls, indent=2)}")
    print(f"Tool results ({len(tool_results)}): {json.dumps(tool_results, indent=2)}")
    print(f"Final Answer:\n{''.join(task_text)}")
    print(f"Latency: {task_latency:.2f}ms")

    assert len(tool_calls) > 0, "Task query MUST trigger tool call!"
    assert tool_calls[0]["tool"] == "query_nodejs_release", "Expected query_nodejs_release tool call!"
    print("\n ALL PHASE 1 ACCEPTANCE CRITERIA PASSED!")

if __name__ == "__main__":
    test_e2e()
