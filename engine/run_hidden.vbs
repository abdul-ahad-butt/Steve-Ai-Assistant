' Steve Engine - Silent Auto-Start Wrapper for Brain 2 (Local Gemma-12B)
' Runs wake_gemma_brain2.py in the background with zero console windows.

Set objFSO = CreateObject("Scripting.FileSystemObject")
Set objShell = CreateObject("WScript.Shell")

strScriptDir = objFSO.GetParentFolderName(WScript.ScriptFullName)
strPythonW = strScriptDir & "\.venv\Scripts\pythonw.exe"

If Not objFSO.FileExists(strPythonW) Then
    strPythonW = "pythonw.exe"
End If

strDaemon = strScriptDir & "\wake_gemma_brain2.py"

' Run hidden (0 = hide window, False = don't wait for completion)
objShell.Run """" & strPythonW & """ """ & strDaemon & """", 0, False

