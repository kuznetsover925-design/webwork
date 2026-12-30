@echo off
setlocal
node -e "process.exit(Number(process.versions.node.split('.')[0]) < 16 ? 1 : 0)" >nul 2>nul
if not errorlevel 1 (
    node "%~dp0launch.cjs" %*
    goto done
)
py -3 -c "from http.server import ThreadingHTTPServer" >nul 2>nul
if not errorlevel 1 (
    py -3 "%~dp0launch.py" %*
    goto done
)
python -c "from http.server import ThreadingHTTPServer" >nul 2>nul
if not errorlevel 1 (
    python "%~dp0launch.py" %*
    goto done
)
echo Please install Node.js 16+ or Python 3.7+ and try again.
if /i not "%~1"=="--no-open" pause
exit /b 1
:done
if not errorlevel 1 exit /b 0
if /i not "%~1"=="--no-open" pause
exit /b 1
