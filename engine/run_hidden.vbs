' Steve Engine - Silent Auto-Start Wrapper for Brain 2 (Local Gemma-12B)
' Runs wake_gemma_brain2.py in the background with zero console windows.

Set WshShell = CreateObject("WScript.Shell")
strScriptDir = CreateObject("Scripting.FileSystemObject").GetParentFolderName(WScript.ScriptFullName)
WshShell.CurrentDirectory = strScriptDir
WshShell.Run Chr(34) & strScriptDir & "\.venv\Scripts\pythonw.exe" & Chr(34) & " " & Chr(34) & strScriptDir & "\wake_gemma_brain2.py" & Chr(34), 0, False
