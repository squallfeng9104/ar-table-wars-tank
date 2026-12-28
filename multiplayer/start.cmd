@echo off
cd /d "%~dp0.."
echo Table Wars multiplayer server
echo Open: http://127.0.0.1:8770/mp.html
node multiplayer/server.js
pause
