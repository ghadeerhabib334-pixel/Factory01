@echo off
cd /d "%~dp0"
echo Starting local web server for the Factory Hall on http://127.0.0.1:8800/ ...
start "" http://127.0.0.1:8800/
python -m http.server 8800 --bind 127.0.0.1
