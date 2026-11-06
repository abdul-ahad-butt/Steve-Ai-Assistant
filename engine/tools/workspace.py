"""
Workspace Tools (Phase 6)
Sandboxed filesystem and command execution tools strictly scoped to the workspace directory.
Enforces path traversal defenses and provides safe workspace operations.
"""

import os
import subprocess
import logging
from typing import Dict, Any, List, Optional

logger = logging.getLogger("steve_workspace")

# Define sandboxed workspace root (e.g. <project_root>/workspace)
WORKSPACE_DIR = os.path.realpath(os.path.join(os.path.dirname(__file__), "..", "..", "workspace"))

# Ensure workspace directory exists
os.makedirs(WORKSPACE_DIR, exist_ok=True)


class WorkspaceSecurityError(PermissionError):
    """Raised when an operation attempts to escape the sandboxed workspace."""
    pass


def resolve_safe_path(rel_path: str) -> str:
    """
    Safely resolves a path relative to WORKSPACE_DIR.
    Blocks any attempt to escape WORKSPACE_DIR (e.g., ../, absolute paths outside, symlink escapes).
    """
    cleaned = (rel_path or "").strip()
    if not cleaned or cleaned == ".":
        return WORKSPACE_DIR

    # Normalize slashes
    cleaned = cleaned.replace("\\", "/")

    # Check for direct traversal tokens
    if ".." in cleaned:
        test_path = os.path.realpath(os.path.join(WORKSPACE_DIR, cleaned.lstrip("/")))
        if not (test_path == WORKSPACE_DIR or test_path.startswith(WORKSPACE_DIR + os.sep)):
            raise WorkspaceSecurityError(f"Access denied: Path traversal detected ('{rel_path}'). Operations must remain inside workspace.")

    # Disallow root drive specification outside workspace
    if os.path.isabs(cleaned):
        test_abs = os.path.realpath(cleaned)
        if not (test_abs == WORKSPACE_DIR or test_abs.startswith(WORKSPACE_DIR + os.sep)):
            raise WorkspaceSecurityError(f"Access denied: Absolute path outside workspace ('{rel_path}') is forbidden.")

    target = os.path.realpath(os.path.join(WORKSPACE_DIR, cleaned.lstrip("/")))
    if not (target == WORKSPACE_DIR or target.startswith(WORKSPACE_DIR + os.sep)):
        raise WorkspaceSecurityError(f"Access denied: Target path ('{rel_path}') resolves outside the sandboxed workspace.")

    return target


def list_workspace_files(path: str = ".") -> Dict[str, Any]:
    """Lists files and subdirectories within the sandboxed workspace path."""
    try:
        safe_path = resolve_safe_path(path)
        if not os.path.exists(safe_path):
            return {
                "success": False,
                "error": f"Path '{path}' does not exist in workspace."
            }
        
        if not os.path.isdir(safe_path):
            return {
                "success": False,
                "error": f"Path '{path}' is a file, not a directory."
            }

        items = []
        for entry in os.scandir(safe_path):
            rel_entry = os.path.relpath(entry.path, WORKSPACE_DIR).replace("\\", "/")
            stat = entry.stat()
            items.append({
                "name": entry.name,
                "path": rel_entry,
                "is_dir": entry.is_dir(),
                "size_bytes": stat.st_size if entry.is_file() else 0,
                "modified": stat.st_mtime
            })

        items.sort(key=lambda x: (not x["is_dir"], x["name"].lower()))

        return {
            "success": True,
            "workspace_root": WORKSPACE_DIR,
            "relative_path": os.path.relpath(safe_path, WORKSPACE_DIR).replace("\\", "/"),
            "items": items,
            "count": len(items)
        }
    except WorkspaceSecurityError as sec_err:
        return {"success": False, "error": str(sec_err), "security_violation": True}
    except Exception as e:
        return {"success": False, "error": str(e)}


def read_workspace_file(path: str) -> Dict[str, Any]:
    """Reads the contents of a text file within the sandboxed workspace."""
    try:
        safe_path = resolve_safe_path(path)
        if not os.path.exists(safe_path):
            return {"success": False, "error": f"File '{path}' does not exist in workspace."}
        
        if os.path.isdir(safe_path):
            return {"success": False, "error": f"'{path}' is a directory, not a file."}

        # Cap max read size to 1MB
        size = os.path.getsize(safe_path)
        if size > 1024 * 1024:
            return {"success": False, "error": f"File '{path}' exceeds max read limit of 1MB ({size} bytes)."}

        with open(safe_path, "r", encoding="utf-8", errors="replace") as f:
            content = f.read()

        return {
            "success": True,
            "path": os.path.relpath(safe_path, WORKSPACE_DIR).replace("\\", "/"),
            "size_bytes": size,
            "content": content
        }
    except WorkspaceSecurityError as sec_err:
        return {"success": False, "error": str(sec_err), "security_violation": True}
    except Exception as e:
        return {"success": False, "error": str(e)}


def write_workspace_file_direct(path: str, content: str) -> Dict[str, Any]:
    """Directly writes or overwrites a file within the sandboxed workspace."""
    try:
        safe_path = resolve_safe_path(path)
        os.makedirs(os.path.dirname(safe_path), exist_ok=True)

        is_new = not os.path.exists(safe_path)
        with open(safe_path, "w", encoding="utf-8") as f:
            f.write(content)

        return {
            "success": True,
            "path": os.path.relpath(safe_path, WORKSPACE_DIR).replace("\\", "/"),
            "size_bytes": len(content.encode("utf-8")),
            "action": "created" if is_new else "updated"
        }
    except WorkspaceSecurityError as sec_err:
        return {"success": False, "error": str(sec_err), "security_violation": True}
    except Exception as e:
        return {"success": False, "error": str(e)}


def execute_workspace_command_direct(command: str) -> Dict[str, Any]:
    """
    Directly executes a command within the sandboxed workspace directory.
    Restricted to command execution inside WORKSPACE_DIR.
    """
    cmd = command.strip()
    if not cmd:
        return {"success": False, "error": "Empty command string."}

    # Block destructive root operating system escape commands
    prohibited = ["format ", "rmdir /s /q c:", "del /f /s /q c:", "shutdown", "reboot", "mkfs", ":(){ :|:& };:"]
    if any(p in cmd.lower() for p in prohibited):
        return {
            "success": False,
            "error": "Security alert: Destructive host command is forbidden by Steve policy.",
            "security_violation": True
        }

    try:
        proc = subprocess.run(
            cmd,
            cwd=WORKSPACE_DIR,
            shell=True,
            capture_output=True,
            text=True,
            timeout=15.0
        )
        return {
            "success": proc.returncode == 0,
            "command": cmd,
            "exit_code": proc.returncode,
            "stdout": proc.stdout[:10000],
            "stderr": proc.stderr[:10000]
        }
    except subprocess.TimeoutExpired:
        return {"success": False, "error": "Command timed out after 15 seconds."}
    except Exception as e:
        return {"success": False, "error": str(e)}


import time

# Pending approvals store in engine
PENDING_APPROVALS: Dict[str, Dict[str, Any]] = {}


def create_approval_request(tool: str, target: str, payload: Dict[str, Any], requested_by: str = "steve_agent") -> Dict[str, Any]:
    """Creates a pending approval request for a mutating or shell operation."""
    approval_id = f"appr-{int(time.time()*1000)}"
    entry = {
        "id": approval_id,
        "tool": tool,
        "target": target,
        "payload": payload,
        "status": "pending",
        "requested_by": requested_by,
        "created_at": time.time(),
        "resolved_at": None,
        "result_output": ""
    }
    PENDING_APPROVALS[approval_id] = entry
    return entry


def get_approval_request(approval_id: str) -> Optional[Dict[str, Any]]:
    return PENDING_APPROVALS.get(approval_id)


def approve_and_execute(approval_id: str, resolved_by: str = "admin") -> Dict[str, Any]:
    req = PENDING_APPROVALS.get(approval_id)
    if not req:
        return {"success": False, "error": f"Approval request '{approval_id}' not found."}
    if req["status"] != "pending":
        return {"success": False, "error": f"Approval request '{approval_id}' is already {req['status']}."}

    tool = req["tool"]
    payload = req["payload"]

    if tool == "write_workspace_file":
        res = write_workspace_file_direct(payload.get("path", ""), payload.get("content", ""))
    elif tool == "execute_command":
        res = execute_workspace_command_direct(payload.get("command", ""))
    else:
        res = {"success": False, "error": f"Unknown tool '{tool}'"}

    req["status"] = "approved" if res.get("success") else "failed"
    req["resolved_by"] = resolved_by
    req["resolved_at"] = time.time()
    req["result_output"] = str(res)
    return {
        "success": res.get("success", False),
        "approval": req,
        "execution": res
    }


def reject_approval(approval_id: str, resolved_by: str = "admin", reason: str = "") -> Dict[str, Any]:
    req = PENDING_APPROVALS.get(approval_id)
    if not req:
        return {"success": False, "error": f"Approval request '{approval_id}' not found."}
    req["status"] = "rejected"
    req["resolved_by"] = resolved_by
    req["resolved_at"] = time.time()
    req["result_output"] = reason or "Rejected by administrator."
    return {"success": True, "approval": req}


def write_workspace_file(path: str, content: str, approved: bool = False, approval_id: Optional[str] = None, **kwargs) -> Dict[str, Any]:
    """Writes a file within the workspace, requiring approval unless pre-approved."""
    if approved:
        return write_workspace_file_direct(path, content)
    
    # Check if existing approval_id is approved
    if approval_id and approval_id in PENDING_APPROVALS:
        req = PENDING_APPROVALS[approval_id]
        if req.get("status") == "approved":
            return write_workspace_file_direct(path, content)

    # Require human approval
    req = create_approval_request("write_workspace_file", path, {"path": path, "content": content})
    return {
        "success": False,
        "requires_approval": True,
        "approval_id": req["id"],
        "tool": "write_workspace_file",
        "target": path,
        "message": f"Operation requires administrator approval. Approval Request ID: '{req['id']}'."
    }


def execute_command(command: str, approved: bool = False, approval_id: Optional[str] = None, **kwargs) -> Dict[str, Any]:
    """Executes a command within the workspace, requiring approval unless pre-approved."""
    if approved:
        return execute_workspace_command_direct(command)

    if approval_id and approval_id in PENDING_APPROVALS:
        req = PENDING_APPROVALS[approval_id]
        if req.get("status") == "approved":
            return execute_workspace_command_direct(command)

    req = create_approval_request("execute_command", command, {"command": command})
    return {
        "success": False,
        "requires_approval": True,
        "approval_id": req["id"],
        "tool": "execute_command",
        "target": command,
        "message": f"Shell execution requires administrator approval. Approval Request ID: '{req['id']}'."
    }

