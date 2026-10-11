import urllib.request
import json
import time

def run_test(prompt):
    print(f"\n=======================================================")
    print(f"TESTING PROMPT: '{prompt}'")
    print(f"=======================================================")
    req_data = json.dumps({
        "messages": [{"role": "user", "content": prompt}],
        "stream": True
    }).encode("utf-8")

    req = urllib.request.Request(
        "http://127.0.0.1:8000/v1/chat/completions",
        data=req_data,
        headers={"Content-Type": "application/json"}
    )

    t0 = time.time()
    events = []
    tokens = []
    with urllib.request.urlopen(req, timeout=30) as resp:
        for line in resp:
            text = line.decode("utf-8").strip()
            if text.startswith("event: "):
                event_type = text[7:].strip()
                events.append(event_type)
            elif text.startswith("data: ") and not text.startswith("data: [DONE]"):
                try:
                    payload = json.loads(text[6:])
                    if payload.get("type") == "token":
                        tokens.append(payload.get("content", ""))
                    elif payload.get("type") in ["thought", "tool_call", "tool_result"]:
                        print(f"[{payload.get('type').upper()}] -> {json.dumps(payload)}")
                except Exception:
                    pass

    duration = (time.time() - t0) * 1000
    print(f"All events captured: {events}")
    print(f"Total tokens streamed: {len(tokens)}")
    print(f"Response preview: {''.join(tokens)[:160]}...")
    print(f"Latency: {duration:.2f}ms")

if __name__ == "__main__":
    run_test("Hi")
    run_test("What's the latest stable Node.js version?")
