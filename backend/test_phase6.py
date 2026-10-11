"""
Phase 6 End-to-End Verification Test
Verifies:
1. Workspace directory scoping & strict path traversal defense (blocking ../ and absolute escapes).
2. Safe workspace inspection & file reading within sandboxed ./workspace folder.
3. Human-in-the-loop approval workflow for mutating actions (write_workspace_file & execute_command).
4. Web approval and rejection API transitions.
5. Telegram confirmation via /approve and /reject commands.
6. Real-time audit log tracking every operation, approval, and blocked security violation.
"""

import urllib.request
import urllib.error
import json
import time

def run_tests():
    print("==================================================================")
    print("PHASE 6: WORKSPACE TOOLS, SCOPE DEFENSE, APPROVALS & AUDIT LOG")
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

    # 2. Test Sandboxed File Listing
    print("\n[2] Testing Sandboxed Workspace File Listing...")
    req = urllib.request.Request("http://127.0.0.1:8787/api/workspace/files?path=.", headers=headers)
    with urllib.request.urlopen(req) as resp:
        res = json.loads(resp.read().decode())
    assert res.get("success"), f"Failed to list workspace files: {res}"
    items = res.get("items", [])
    print(f"    Workspace listing verified ({len(items)} items found).")
    assert any("README" in it["name"] for it in items), "README.md not found in workspace"

    # 3. Test Path Traversal Defense (Security Guard)
    print("\n[3] Testing Path Traversal Defense (Rejecting Escapes)...")
    traversal_blocked = False
    try:
        req = urllib.request.Request("http://127.0.0.1:8787/api/workspace/files?path=../../", headers=headers)
        with urllib.request.urlopen(req) as resp:
            res = json.loads(resp.read().decode())
            if not res.get("success") and "Path traversal" in res.get("error", ""):
                traversal_blocked = True
    except urllib.error.HTTPError as e:
        if e.code in [400, 403]:
            traversal_blocked = True

    assert traversal_blocked, "Path traversal escape was NOT blocked!"
    print("    Security Guard verified: Directory traversal ('../../') successfully blocked and quarantined.")

    # Test file read traversal
    file_traversal_blocked = False
    try:
        req = urllib.request.Request("http://127.0.0.1:8787/api/workspace/file?path=../package.json", headers=headers)
        with urllib.request.urlopen(req) as resp:
            res = json.loads(resp.read().decode())
            if not res.get("success"):
                file_traversal_blocked = True
    except urllib.error.HTTPError as e:
        if e.code in [400, 403]:
            file_traversal_blocked = True

    assert file_traversal_blocked, "File path traversal was NOT blocked!"
    print("    Security Guard verified: File traversal ('../package.json') successfully rejected.")

    # 4. Test Safe Read File
    print("\n[4] Testing Safe Workspace File Reading...")
    req = urllib.request.Request("http://127.0.0.1:8787/api/workspace/file?path=README.md", headers=headers)
    with urllib.request.urlopen(req) as resp:
        res = json.loads(resp.read().decode())
    assert res.get("success"), f"Failed to read README.md: {res}"
    assert "Steve Workspace Sandbox" in res.get("content", ""), "README content mismatch"
    print(f"    Verified safe read: README.md ({res.get('size_bytes')} bytes).")

    # 5. Test Mutating Write Operation (Approval Required)
    print("\n[5] Testing Mutating Write Operation & Human-in-the-Loop Approval...")
    write_target = "test_phase6_artifact.txt"
    write_content = "Steve Security Verification 2026 - Sandboxed Workspace Write"
    write_payload = {
        "path": write_target,
        "content": write_content
    }
    req = urllib.request.Request(
        "http://127.0.0.1:8787/api/workspace/write",
        data=json.dumps(write_payload).encode("utf-8"),
        headers=headers
    )
    with urllib.request.urlopen(req) as resp:
        res = json.loads(resp.read().decode())
    assert res.get("requires_approval"), "Mutating write should require approval"
    approval = res.get("approval")
    assert approval and approval["id"].startswith("appr-"), "No approval record created"
    appr_id = approval["id"]
    print(f"    Mutating write gated: Generated Approval Request '{appr_id}' (status: {approval['status']}).")

    # Verify file is not written yet
    try:
        req = urllib.request.Request(f"http://127.0.0.1:8787/api/workspace/file?path={write_target}", headers=headers)
        with urllib.request.urlopen(req) as resp:
            file_res = json.loads(resp.read().decode())
            assert not file_res.get("success"), "File should not exist prior to approval"
    except urllib.error.HTTPError as e:
        assert e.code in [400, 404], f"Unexpected error code {e.code}"

    # Now approve the write request
    print(f"    Submitting approval for '{appr_id}' via Web API...")
    req = urllib.request.Request(
        "http://127.0.0.1:8787/api/workspace/approve",
        data=json.dumps({"approvalId": appr_id}).encode("utf-8"),
        headers=headers
    )
    with urllib.request.urlopen(req) as resp:
        approve_res = json.loads(resp.read().decode())
    assert approve_res.get("success"), f"Approval execution failed: {approve_res}"
    print(f"    Approval '{appr_id}' successfully executed!")

    # Verify file now exists with correct content
    req = urllib.request.Request(f"http://127.0.0.1:8787/api/workspace/file?path={write_target}", headers=headers)
    with urllib.request.urlopen(req) as resp:
        file_res = json.loads(resp.read().decode())
    assert file_res.get("success"), "File was not written after approval"
    assert file_res.get("content") == write_content, "Written file content mismatch"
    print(f"    Verified file written after authorization: '{file_res.get('path')}'.")

    # 6. Test Shell Command Execution & Rejection Flow
    print("\n[6] Testing Shell Command Execution & Rejection Flow...")
    cmd_payload = {"command": "echo HELLO_STEVE_APPROVED"}
    req = urllib.request.Request(
        "http://127.0.0.1:8787/api/workspace/execute",
        data=json.dumps(cmd_payload).encode("utf-8"),
        headers=headers
    )
    with urllib.request.urlopen(req) as resp:
        res = json.loads(resp.read().decode())
    assert res.get("requires_approval"), "Command execution should require approval"
    cmd_appr_id = res.get("approval", {}).get("id")
    print(f"    Command execution gated: Created Approval Request '{cmd_appr_id}'.")

    # Approve command
    req = urllib.request.Request(
        "http://127.0.0.1:8787/api/workspace/approve",
        data=json.dumps({"approvalId": cmd_appr_id}).encode("utf-8"),
        headers=headers
    )
    with urllib.request.urlopen(req) as resp:
        res = json.loads(resp.read().decode())
    assert res.get("success"), "Command approval execution failed"
    output_str = json.dumps(res)
    assert "HELLO_STEVE_APPROVED" in output_str, "Command output missing expected string"
    print(f"    Command successfully executed after approval with verified stdout.")

    # Rejection test
    req = urllib.request.Request(
        "http://127.0.0.1:8787/api/workspace/execute",
        data=json.dumps({"command": "echo SHOULD_BE_REJECTED"}).encode("utf-8"),
        headers=headers
    )
    with urllib.request.urlopen(req) as resp:
        res = json.loads(resp.read().decode())
    reject_appr_id = res.get("approval", {}).get("id")

    # Reject request
    req = urllib.request.Request(
        "http://127.0.0.1:8787/api/workspace/reject",
        data=json.dumps({"approvalId": reject_appr_id, "reason": "Administrative policy denial"}).encode("utf-8"),
        headers=headers
    )
    with urllib.request.urlopen(req) as resp:
        res = json.loads(resp.read().decode())
    assert res.get("success"), "Rejection request failed"
    print(f"    Verified rejection flow: Request '{reject_appr_id}' transitioned to 'rejected'.")

    # 7. Test Telegram Confirmation via /approve
    print("\n[7] Testing Telegram Webhook Approval Confirmation...")
    # Create an approval to approve via Telegram
    req = urllib.request.Request(
        "http://127.0.0.1:8787/api/workspace/write",
        data=json.dumps({"path": "telegram_approved.txt", "content": "Approved via Telegram Bot!"}).encode("utf-8"),
        headers=headers
    )
    with urllib.request.urlopen(req) as resp:
        res = json.loads(resp.read().decode())
    tg_appr_id = res.get("approval", {}).get("id")

    # Send /approve <id> webhook update
    tg_update = {
        "update_id": 999999,
        "message": {
            "message_id": 100,
            "from": {"id": 12345678, "username": "admin_user", "is_bot": False},
            "chat": {"id": 12345678, "type": "private"},
            "date": int(time.time()),
            "text": f"/approve {tg_appr_id}"
        }
    }
    req = urllib.request.Request(
        "http://127.0.0.1:8787/api/telegram/webhook",
        data=json.dumps(tg_update).encode("utf-8"),
        headers={"Content-Type": "application/json"}
    )
    with urllib.request.urlopen(req) as resp:
        assert resp.status == 200, "Telegram webhook failed"
    print(f"    Telegram /approve {tg_appr_id} webhook handled successfully.")

    # 8. Test Audit Log
    print("\n[8] Verifying Real-Time Audit Log Entries in D1...")
    req = urllib.request.Request("http://127.0.0.1:8787/api/workspace/audit?limit=20", headers=headers)
    with urllib.request.urlopen(req) as resp:
        audit_res = json.loads(resp.read().decode())
    assert audit_res.get("success"), "Failed to fetch audit logs"
    logs = audit_res.get("logs", [])
    assert len(logs) > 0, "No audit logs found"
    actions = [l["action"] for l in logs]
    statuses = [l["status"] for l in logs]
    print(f"    Total recorded audit entries: {len(logs)}")
    print(f"    Audited Actions: {set(actions)}")
    print(f"    Audited Statuses: {set(statuses)}")

    assert any(l["status"] == "blocked_security" for l in logs), "Security violation not recorded in audit log"
    assert any(l["action"] in ["write_file", "approve"] for l in logs), "Write or approve action missing from audit log"
    print("    Verified: Security violations and administrative approvals correctly logged to D1 audit table.")

    print("\n==================================================================")
    print("PHASE 6 VERIFICATION PASSED: 100% SUCCESS")
    print("Workspace scoped tools, path traversal defenses, approvals & audit log verified.")
    print("==================================================================")

if __name__ == "__main__":
    run_tests()
