#!/bin/bash
# Kill existing
taskkill /F /IM python.exe /T 2>/dev/null || true
# Start uvicorn in background
python -m uvicorn backend.main:app --host 127.0.0.1 --port 8000 > logs.txt 2>&1 &
# Wait for it to start
sleep 10
# Test endpoint
curl -X POST http://127.0.0.1:8000/api/v1/verify -H "Content-Type: application/json" -d '{"plateNumber": "ABC-1234", "inputMode": "manual"}'
echo "--- LOGS ---"
cat logs.txt
