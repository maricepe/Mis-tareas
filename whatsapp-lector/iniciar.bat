@echo off
cd /d "%~dp0"
title Lector WhatsApp - Mis tareas
if not exist node_modules call npm install
node lector.js
pause
