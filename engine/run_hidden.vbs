' Steve Engine - Silent Auto-Start Wrapper for Brain 2 (Local Gemma-12B)
' Runs wake_gemma_brain2.py in the background with zero console windows.

Set objFSO = CreateObject("Scripting.FileSystemObject")
Set objShell = CreateObject("WScript.Shell")

strScriptDir = objFSO.GetParentFolderName(WScript.ScriptFullName)
strPython = strScriptDir & "\.venv\Scripts\python.exe"

If Not objFSO.FileExists(strPython) Then
    strPython = "python.exe"
End If

strDaemon = strScriptDir & "\wake_gemma_brain2.py"

' Run hidden (0 = hide window, False = don't wait for completion)
objShell.Run """" & strPython & """ """ & strDaemon & """", 0, False

