"""
Steve Tool Registry & Execution Interface
Defines tool schemas, validation, registration, and asynchronous execution.
"""

import json
import logging
import urllib.request
import platform
import sys
from datetime import datetime, timezone
from typing import Dict, Any, Callable, List, Optional
from pydantic import BaseModel, Field, ValidationError

logger = logging.getLogger("steve_tools")


class ToolCallSchema(BaseModel):
    """Strict schema for tool calls: {"tool": "name", "args": {...}}"""
    tool: str = Field(..., min_length=1, description="Registered tool name")
    args: Dict[str, Any] = Field(default_factory=dict, description="Arguments dictionary for the tool")


class ToolDefinition:
    def __init__(
        self,
        name: str,
        description: str,
        parameters: Dict[str, Any],
        handler: Callable[..., Any]
    ):
        self.name = name
        self.description = description
        self.parameters = parameters
        self.handler = handler

    def to_dict(self) -> Dict[str, Any]:
        return {
            "name": self.name,
            "description": self.description,
            "parameters": self.parameters,
        }


class ToolRegistry:
    def __init__(self):
        self._tools: Dict[str, ToolDefinition] = {}

    def register(
        self,
        name: str,
        description: str,
        parameters: Dict[str, Any],
        handler: Callable[..., Any]
    ):
        self._tools[name] = ToolDefinition(name, description, parameters, handler)
        logger.info(f"Registered tool: {name}")

    def get(self, name: str) -> Optional[ToolDefinition]:
        return self._tools.get(name)

    def list_tools(self) -> List[Dict[str, Any]]:
        return [tool.to_dict() for tool in self._tools.values()]

    def validate_tool_call(self, raw_call: Any) -> ToolCallSchema:
        """Validates tool call matches {'tool': 'name', 'args': {...}}"""
        if isinstance(raw_call, str):
            try:
                raw_call = json.loads(raw_call)
            except Exception as e:
                raise ValueError(f"Invalid JSON format for tool call: {e}")
        
        if not isinstance(raw_call, dict):
            raise ValueError("Tool call payload must be a JSON object.")

        return ToolCallSchema(**raw_call)

    async def execute(self, tool_name: str, args: Dict[str, Any]) -> Dict[str, Any]:
        """Executes a registered tool with error handling and result wrapping."""
        tool = self.get(tool_name)
        if not tool:
            return {
                "success": False,
                "error": f"Tool '{tool_name}' not found in registry. Available tools: {list(self._tools.keys())}"
            }

        try:
            handler = tool.handler
            # Support both async and sync handlers
            import asyncio
            if asyncio.iscoroutinefunction(handler):
                result = await handler(**args)
            else:
                result = handler(**args)

            return {
                "success": True,
                "tool": tool_name,
                "result": result
            }
        except Exception as e:
            logger.error(f"Error executing tool {tool_name}: {e}", exc_info=True)
            return {
                "success": False,
                "tool": tool_name,
                "error": str(e)
            }


# Global registry instance
registry = ToolRegistry()


# --- Built-in Tool Implementations ---

def _query_nodejs_release(**kwargs) -> Dict[str, Any]:
    """Queries official Node.js distribution index to get latest and LTS versions."""
    url = "https://nodejs.org/dist/index.json"
    req = urllib.request.Request(
        url,
        headers={"User-Agent": "Steve-Agent/2.0 (Security & Systems Assistant)"}
    )
    with urllib.request.urlopen(req, timeout=10) as resp:
        data = json.loads(resp.read().decode("utf-8"))

    if not data or not isinstance(data, list):
        raise ValueError("Invalid response from Node.js distribution API.")

    latest_item = data[0]
    lts_item = next((item for item in data if item.get("lts")), None)

    return {
        "latest_stable": latest_item.get("version"),
        "latest_release_date": latest_item.get("date"),
        "latest_lts_version": lts_item.get("version") if lts_item else None,
        "latest_lts_codename": lts_item.get("lts") if lts_item else None,
        "latest_lts_date": lts_item.get("date") if lts_item else None,
        "source": "https://nodejs.org/dist/index.json",
        "timestamp": datetime.now(timezone.utc).isoformat()
    }


def _fetch_web(url: str, max_chars: int = 12000, **kwargs) -> Dict[str, Any]:
    """Downloads content from a specified URL, extracting text up to max_chars."""
    if not url.startswith("http://") and not url.startswith("https://"):
        raise ValueError("Invalid URL scheme. Only HTTP and HTTPS are permitted.")

    req = urllib.request.Request(
        url,
        headers={"User-Agent": "Steve-Agent/2.0"}
    )
    with urllib.request.urlopen(req, timeout=10) as resp:
        raw_bytes = resp.read(max_chars * 4)  # Fetch sufficient bytes
        text = raw_bytes.decode("utf-8", errors="replace")

    content = text[:max_chars]
    return {
        "url": url,
        "chars_fetched": len(content),
        "content": content
    }


def _get_system_info(**kwargs) -> Dict[str, Any]:
    """Returns local host and runtime diagnostics."""
    return {
        "platform": platform.platform(),
        "python_version": sys.version.split()[0],
        "system": platform.system(),
        "architecture": platform.architecture()[0],
        "current_time_utc": datetime.now(timezone.utc).isoformat()
    }


# Register initial tools
registry.register(
    name="query_nodejs_release",
    description="Queries official Node.js distribution servers to retrieve the latest stable release and LTS version.",
    parameters={
        "type": "object",
        "properties": {},
        "additionalProperties": False
    },
    handler=_query_nodejs_release
)

registry.register(
    name="fetch_web",
    description="Fetches raw text content from a given HTTP or HTTPS URL.",
    parameters={
        "type": "object",
        "properties": {
            "url": {"type": "string", "description": "The web URL to fetch"}
        },
        "required": ["url"],
        "additionalProperties": False
    },
    handler=_fetch_web
)

registry.register(
    name="get_system_info",
    description="Fetches host operating system, architecture, and Python runtime telemetry.",
    parameters={
        "type": "object",
        "properties": {},
        "additionalProperties": False
    },
    handler=_get_system_info
)

# Phase 3 Persistent Memory Tools
from tools.memory import remember as _remember, recall as _recall, forget as _forget

registry.register(
    name="remember",
    description="Saves a key fact, user preference, or architectural detail to persistent memory.",
    parameters={
        "type": "object",
        "properties": {
            "fact": {"type": "string", "description": "The exact fact or note to store"},
            "category": {"type": "string", "description": "Category such as preference, project, security, general", "default": "general"}
        },
        "required": ["fact"],
        "additionalProperties": False
    },
    handler=_remember
)

registry.register(
    name="recall",
    description="Queries persistent memory for relevant facts, preferences, and notes matching a query.",
    parameters={
        "type": "object",
        "properties": {
            "query": {"type": "string", "description": "The search term or question to find memories for"},
            "limit": {"type": "integer", "description": "Max memories to retrieve", "default": 5}
        },
        "additionalProperties": False
    },
    handler=_recall
)

registry.register(
    name="forget",
    description="Deletes a specific memory record by its ID.",
    parameters={
        "type": "object",
        "properties": {
            "id": {"type": "string", "description": "The memory ID to delete"}
        },
        "required": ["id"],
        "additionalProperties": False
    },
    handler=_forget
)

# Phase 4: Study Tool
from tools.study import study as _study

registry.register(
    name="study",
    description="Conducts in-depth multi-source research on a topic, compiles key facts, and saves a structured note to memory.",
    parameters={
        "type": "object",
        "properties": {
            "topic": {"type": "string", "description": "Technical topic to research and save structured notes for"}
        },
        "required": ["topic"],
        "additionalProperties": False
    },
    handler=_study
)

# Phase 6: Workspace Tools
from tools.workspace import (
    list_workspace_files as _list_workspace_files,
    read_workspace_file as _read_workspace_file,
    write_workspace_file as _write_workspace_file,
    execute_command as _execute_command
)

registry.register(
    name="list_workspace_files",
    description="Lists files and subdirectories within the sandboxed workspace directory.",
    parameters={
        "type": "object",
        "properties": {
            "path": {"type": "string", "description": "Relative directory path inside workspace (default is '.')."}
        },
        "additionalProperties": False
    },
    handler=_list_workspace_files
)

registry.register(
    name="read_workspace_file",
    description="Reads the text contents of a file within the sandboxed workspace directory.",
    parameters={
        "type": "object",
        "properties": {
            "path": {"type": "string", "description": "Relative file path inside workspace to read."}
        },
        "required": ["path"],
        "additionalProperties": False
    },
    handler=_read_workspace_file
)

registry.register(
    name="write_workspace_file",
    description="Writes or modifies a file within the sandboxed workspace directory. Requires administrator approval.",
    parameters={
        "type": "object",
        "properties": {
            "path": {"type": "string", "description": "Relative file path inside workspace to write."},
            "content": {"type": "string", "description": "Text content to write into the file."},
            "approved": {"type": "boolean", "description": "Whether this write has been pre-approved by the administrator."}
        },
        "required": ["path", "content"],
        "additionalProperties": False
    },
    handler=_write_workspace_file
)

registry.register(
    name="execute_command",
    description="Executes a shell command inside the sandboxed workspace directory. Requires administrator approval.",
    parameters={
        "type": "object",
        "properties": {
            "command": {"type": "string", "description": "Shell command to execute within the workspace."},
            "approved": {"type": "boolean", "description": "Whether this command has been pre-approved by the administrator."}
        },
        "required": ["command"],
        "additionalProperties": False
    },
    handler=_execute_command
)


# Phase 7: Hardware Devices, Software Doctor & WSL Linux Tools
async def _scan_plugged_devices(**kwargs) -> Dict[str, Any]:
    from device_agent import scan_connected_devices
    return await scan_connected_devices()


async def _diagnose_and_repair_software(
    target_issue: str = "",
    scope: str = "laptop",
    project_name: Optional[str] = None,
    auto_fix: bool = True,
    device_serial: Optional[str] = None,
    **kwargs,
) -> Dict[str, Any]:
    from device_agent import diagnose_and_repair_software
    return await diagnose_and_repair_software(
        target_issue=target_issue,
        scope=scope,
        project_name=project_name,
        auto_fix=auto_fix,
        device_serial=device_serial,
    )


async def _exec_linux_wsl(
    command: str,
    distro: Optional[str] = None,
    project_name: Optional[str] = None,
    **kwargs,
) -> Dict[str, Any]:
    from device_agent import exec_linux_wsl
    return await exec_linux_wsl(command=command, distro=distro, project_name=project_name)


registry.register(
    name="scan_plugged_devices",
    description="Scans plugged Android phones (ADB), USB removable drives, PnP peripherals, and WSL Linux distros.",
    parameters={"type": "object", "properties": {}, "additionalProperties": False},
    handler=_scan_plugged_devices,
)

registry.register(
    name="diagnose_and_repair_software",
    description="Diagnoses and repairs broken laptop software, project dependencies, port locks, or Android ADB logcat crashes.",
    parameters={
        "type": "object",
        "properties": {
            "target_issue": {"type": "string", "description": "Symptom or error description"},
            "scope": {"type": "string", "description": "laptop | android | project"},
            "project_name": {"type": "string", "description": "Optional workspace project folder"},
            "auto_fix": {"type": "boolean", "description": "Whether to apply safe automatic fixes"},
        },
        "additionalProperties": False,
    },
    handler=_diagnose_and_repair_software,
)

registry.register(
    name="exec_linux_wsl",
    description="Executes Linux bash commands via WSL (or Git Bash fallback) on the local host.",
    parameters={
        "type": "object",
        "properties": {
            "command": {"type": "string", "description": "Linux shell command"},
            "distro": {"type": "string", "description": "Optional WSL distro name"},
            "project_name": {"type": "string", "description": "Optional project folder"},
        },
        "required": ["command"],
        "additionalProperties": False,
    },
    handler=_exec_linux_wsl,
)



