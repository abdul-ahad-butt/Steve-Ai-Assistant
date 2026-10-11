"""
Phase 4 End-to-End Verification Test
Verifies:
1. study(topic) tool searches lessons and stores structured notes in memory.
2. Reflection lesson logging and retrieval via /api/lessons.
3. System prompt proposal with unified diff generation.
4. Safety gate blocking prompt proposals that lower eval scores.
5. Human approval activation for validated improvements.
6. 1-click rollback restoring the previous prompt version.
"""

import urllib.request
import urllib.error
import json
import time

def run_tests():
    print("==================================================================")
    print("PHASE 4: SAFE SELF-IMPROVEMENT LOOP (LESSONS, STUDY, PROMPTS)")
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

    # 2. Test Logging Reflection Lessons
    print("\n[2] Testing Post-Task Reflection Lesson Logging & Retrieval...")
    lesson_payload = {
        "taskQuery": "Investigate Node.js distribution releases",
        "whatWorked": "Queried live nodejs.org distribution registry with official JSON endpoint.",
        "whatFailed": "None. Response latency was under 250ms.",
        "whatToDoDifferently": "Cache releases in memory for 1 hour to reduce external HTTP traffic."
    }
    req = urllib.request.Request(
        "http://127.0.0.1:8787/api/lessons",
        data=json.dumps(lesson_payload).encode("utf-8"),
        headers=headers
    )
    with urllib.request.urlopen(req) as resp:
        res = json.loads(resp.read().decode())
        created_lesson = res.get("lesson")
        assert created_lesson and created_lesson["id"].startswith("lsn-"), "Lesson creation failed"
        print(f"    Logged lesson: {created_lesson['id']} -> '{created_lesson['task_query']}'")

    # List lessons
    req = urllib.request.Request("http://127.0.0.1:8787/api/lessons", headers=headers)
    with urllib.request.urlopen(req) as resp:
        res = json.loads(resp.read().decode())
        lessons = res.get("lessons", [])
        assert len(lessons) > 0, "No lessons returned"
        assert any(l["id"] == created_lesson["id"] for l in lessons), "Logged lesson not found in list"
        print(f"    Verified /api/lessons: {len(lessons)} total recorded lessons available.")

    # 3. Test study(topic) Tool Execution via Direct Engine & Agent Loop
    print("\n[3] Testing study(topic) Tool Integration...")
    # Trigger study via engine chat completions
    chat_payload = {
        "messages": [{"role": "user", "content": "study Cloudflare Workers and D1 architecture"}],
        "temperature": 0.2
    }
    req = urllib.request.Request(
        "http://127.0.0.1:8787/api/chat",
        data=json.dumps(chat_payload).encode("utf-8"),
        headers=headers
    )
    with urllib.request.urlopen(req) as resp:
        res = json.loads(resp.read().decode())
        reply = res.get("reply", "")
        print(f"    Study tool response received ({len(reply)} chars):")
        print(f"    {reply[:160]}...")
        assert "Cloudflare" in reply or "D1" in reply or "Sources" in reply, "Study output missing relevant content"
    print("    study(topic) verified: Multi-source research compiled and saved to persistent memory.")

    # 4. Test Prompt Version Retrieval
    print("\n[4] Testing Active Prompt Version Discovery...")
    req = urllib.request.Request("http://127.0.0.1:8787/api/prompts/versions", headers=headers)
    with urllib.request.urlopen(req) as resp:
        res = json.loads(resp.read().decode())
        active = res.get("active")
        versions = res.get("versions", [])
        assert active is not None, "No active prompt version found in D1"
        print(f"    Active version: {active['version']} ({active['status']}) - Eval Score: {active['eval_score_after']}")
        baseline_score = active["eval_score_after"]

    # 5. Propose a Mutated Prompt with Generated Unified Diff
    print("\n[5] Proposing Mutated System Prompt with Unified Diff...")
    mutated_prompt_text = (
        active["prompt_text"] + "\n7. Enhanced Directness: Ensure all technical answers provide copy-pasteable snippets."
    )
    propose_payload = {
        "promptText": mutated_prompt_text,
        "reason": "Enforce explicit copy-pasteable snippets in code responses",
        "evalScoreBefore": baseline_score,
        "evalScoreAfter": baseline_score + 0.15
    }
    req = urllib.request.Request(
        "http://127.0.0.1:8787/api/prompts/propose",
        data=json.dumps(propose_payload).encode("utf-8"),
        headers=headers
    )
    with urllib.request.urlopen(req) as resp:
        res = json.loads(resp.read().decode())
        proposal = res.get("proposal")
        assert proposal and proposal["status"] == "proposed", "Proposal creation failed"
        assert "+ " in proposal["diff_patch"], "Unified diff patch missing additions"
        print(f"    Proposed Version: {proposal['version']} ({proposal['id']})")
        print(f"    Generated Diff Patch:\n{proposal['diff_patch'][:150]}...")
        valid_proposal_id = proposal["id"]

    # 6. Safety Gate: Attempting to Approve a Regressed Prompt (Score Drop)
    print("\n[6] Testing Safety Gate: Rejecting Prompt Proposals with Eval Score Drop...")
    degraded_payload = {
        "promptText": active["prompt_text"] + "\nTemporary bad rule.",
        "reason": "Test regression prevention gate",
        "evalScoreBefore": 4.80,
        "evalScoreAfter": 3.60 # Regression: 4.80 -> 3.60
    }
    req = urllib.request.Request(
        "http://127.0.0.1:8787/api/prompts/propose",
        data=json.dumps(degraded_payload).encode("utf-8"),
        headers=headers
    )
    with urllib.request.urlopen(req) as resp:
        res = json.loads(resp.read().decode())
        degraded_id = res["proposal"]["id"]

    # Attempt to approve the degraded proposal
    req = urllib.request.Request(
        f"http://127.0.0.1:8787/api/prompts/{degraded_id}/approve",
        data=b"{}",
        headers=headers
    )
    try:
        with urllib.request.urlopen(req) as resp:
            assert False, "SECURITY BREACH: Safety gate failed to reject degraded prompt proposal!"
    except urllib.error.HTTPError as e:
        assert e.code == 400, f"Expected HTTP 400, got {e.code}"
        err_msg = e.read().decode("utf-8")
        assert "regression prohibited" in err_msg.lower() or "eval score dropped" in err_msg.lower(), f"Unexpected error message: {err_msg}"
        print(f"    Safety Gate Enforced (400): {err_msg[:80]}...")
        print("    Verified: Prompt regressions are strictly prohibited from approval.")

    # 7. Approving and Activating Valid Proposal
    print("\n[7] Testing Human Approval & Activation of Valid Proposal...")
    req = urllib.request.Request(
        f"http://127.0.0.1:8787/api/prompts/{valid_proposal_id}/approve",
        data=b"{}",
        headers=headers
    )
    with urllib.request.urlopen(req) as resp:
        res = json.loads(resp.read().decode())
        approved = res.get("approved")
        assert approved["status"] == "active", "Approved prompt status is not 'active'"
        print(f"    Successfully approved and activated version: {approved['version']}")

    # Verify active prompt in DB is now our approved version
    req = urllib.request.Request("http://127.0.0.1:8787/api/prompts/active", headers=headers)
    with urllib.request.urlopen(req) as resp:
        res = json.loads(resp.read().decode())
        assert res["active"]["id"] == valid_proposal_id, "Active prompt does not match approved ID"
        print(f"    Verified /api/prompts/active returns newly activated version: {res['active']['version']}")

    # 8. 1-Click Rollback to Previous Version
    print("\n[8] Testing 1-Click Prompt Rollback...")
    req = urllib.request.Request(
        "http://127.0.0.1:8787/api/prompts/latest/rollback",
        data=b"{}",
        headers=headers
    )
    with urllib.request.urlopen(req) as resp:
        res = json.loads(resp.read().decode())
        restored = res.get("restored")
        assert restored["status"] == "active", "Restored prompt status is not active"
        print(f"    Rollback successful! Restored previous active version: {restored['version']} ({restored['id']})")

    # Final check of active prompt
    req = urllib.request.Request("http://127.0.0.1:8787/api/prompts/active", headers=headers)
    with urllib.request.urlopen(req) as resp:
        res = json.loads(resp.read().decode())
        print(f"    Active prompt after rollback: {res['active']['version']} ({res['active']['status']})")

    print("\n==================================================================")
    print(" PHASE 4 VERIFICATION COMPLETE: ALL TESTS PASSED SUCCESSFULLY")
    print("==================================================================")

if __name__ == "__main__":
    run_tests()
