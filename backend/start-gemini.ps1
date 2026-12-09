# Backend loads its .env file automatically, regardless of the current directory.
$ErrorActionPreference = 'Stop'
& "$PSScriptRoot/.venv/Scripts/python.exe" -m uvicorn app.main:app --app-dir $PSScriptRoot --host 127.0.0.1 --port 8000
