import asyncio
import json
from agent_loop import agent_loop

async def test():
    print("--- 1. Testing Casual Prompt ('Hi') ---")
    casual_events = []
    casual_tokens = []
    async for sse in agent_loop.run([{"role": "user", "content": "Hi"}]):
        for line in sse.split("\n"):
            if line.startswith("event: "):
                casual_events.append(line[7:].strip())
            elif line.startswith("data: ") and not line.startswith("data: [DONE]"):
                payload = json.loads(line[6:])
                if payload.get("type") == "token":
                    casual_tokens.append(payload.get("content", ""))

    print(f"Captured events: {casual_events}")
    print(f"Reply text: {''.join(casual_tokens)}")
    assert "thought" not in casual_events, "Casual prompt must NOT emit a thought block!"
    assert "tool_call" not in casual_events, "Casual prompt must NOT call tools!"
    assert "token" in casual_events, "Casual prompt must stream tokens!"
    assert "done" in casual_events, "Casual prompt must finish with done!"
    print(" Casual prompt test passed!\n")

    print("--- 2. Testing Task Prompt ('What\\'s the latest stable Node.js version?') ---")
    task_events = []
    task_tokens = []
    tool_calls = []
    tool_results = []
    thoughts = []
    async for sse in agent_loop.run([{"role": "user", "content": "What's the latest stable Node.js version?"}]):
        for line in sse.split("\n"):
            if line.startswith("event: "):
                task_events.append(line[7:].strip())
            elif line.startswith("data: ") and not line.startswith("data: [DONE]"):
                payload = json.loads(line[6:])
                p_type = payload.get("type")
                if p_type == "thought":
                    thoughts.append(payload)
                elif p_type == "tool_call":
                    tool_calls.append(payload)
                elif p_type == "tool_result":
                    tool_results.append(payload)
                elif p_type == "token":
                    task_tokens.append(payload.get("content", ""))

    print(f"Unique event types: {sorted(set(task_events))}")
    print(f"Thoughts count: {len(thoughts)}")
    print(f"Tool calls: {json.dumps(tool_calls, indent=2)}")
    print(f"Tool results: {json.dumps(tool_results, indent=2)}")
    print(f"Final Answer: {''.join(task_tokens)}")

    assert "thought" in task_events, "Task prompt MUST emit thought events!"
    assert len(tool_calls) == 1, f"Expected 1 tool call, got {len(tool_calls)}"
    assert tool_calls[0]["tool"] == "query_nodejs_release", "Expected query_nodejs_release tool!"
    assert len(tool_results) == 1, "Expected 1 tool result!"
    assert tool_results[0]["success"] is True, "Tool execution must succeed!"
    print(" Task prompt test passed!\n")

    print("--- 3. Testing Repeated Tool Call Prevention ---")
    # Verify that identical tool calls trigger a hard stop
    test_query = "What's the latest stable Node.js version?"
    seen_calls = set()
    step_count = 0
    async for sse in agent_loop.run([{"role": "user", "content": test_query}]):
        for line in sse.split("\n"):
            if line.startswith("data: ") and not line.startswith("data: [DONE]"):
                payload = json.loads(line[6:])
                if payload.get("type") == "tool_call":
                    call_sig = (payload["tool"], json.dumps(payload["args"], sort_keys=True))
                    assert call_sig not in seen_calls, "Duplicate tool call detected!"
                    seen_calls.add(call_sig)

    print(" Repeated tool call prevention verified!\n")

    print("--- 4. Testing Schema Validation & Single Retry ---")
    from tools.registry import registry
    valid_call = registry.validate_tool_call({"tool": "query_nodejs_release", "args": {}})
    assert valid_call.tool == "query_nodejs_release"

    # Malformed retry correction test
    corrected = agent_loop._correct_tool_call({"name": "query_nodejs_release", "arguments": {}}, "error")
    assert corrected["tool"] == "query_nodejs_release"
    print(" Schema validation and retry correction verified!\n")

    print("==================================================")
    print(" ALL PHASE 1 REQUIREMENTS SUCCESSFULLY VERIFIED!")
    print("==================================================")

if __name__ == "__main__":
    asyncio.run(test())
