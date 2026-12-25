@echo off
chcp 65001 >nul
setlocal

echo ===================================================
echo           Lancement de Bombergreviste
echo ===================================================
echo.

cd /d "%~dp0"

:: Verification de Node.js
where node >nul 2>nul
if %errorlevel% neq 0 (
    echo [ERREUR] Node.js n'est pas installe ou pas present dans le PATH.
    echo Installez Node.js 22.12 ou plus recent : https://nodejs.org
    pause
    exit /b 1
)
node -e "const [a, b] = process.versions.node.split('.').map(Number); process.exit(a > 22 || (a === 22 && b >= 12) ? 0 : 1)"
if errorlevel 1 (
    echo [ERREUR] Votre version de Node.js est trop ancienne :
    node --version
    echo Installez Node.js 22.12 ou plus recent : https://nodejs.org
    pause
    exit /b 1
)

:: Installation des dependances si node_modules est absent
if not exist "node_modules\" (
    echo [1/3] Installation des dependances [npm ci]...
    call npm ci
    if errorlevel 1 (
        echo [ERREUR] Echec lors de npm ci.
        pause
        exit /b 1
    )
) else (
    echo [1/3] Dependances detectees.
)

:: Compilation TypeScript des workspaces
echo [2/3] Compilation des projets (npm run build --workspaces)...
call npm run build --workspaces
if errorlevel 1 (
    echo [ERREUR] Echec lors de la compilation.
    pause
    exit /b 1
)

:: Lancement du serveur dans une fenetre separee : il sert aussi la page du jeu
echo [3/3] Demarrage du serveur (port 3000)...
start "Bombergreviste - Serveur" cmd /k "npm run start --workspace=@bomberman-area/server"

:: Delai d'initialisation du serveur, puis ouverture du navigateur
ping -n 3 127.0.0.1 >nul
start http://localhost:3000

echo.
echo ===================================================
echo  Bombergreviste est lance !
echo  - Sur ce PC : http://localhost:3000
echo  - Pour les autres joueurs : l'adresse affichee dans la
echo    fenetre du serveur, ou le lien copie depuis le salon.
echo.
echo  Si Windows demande une autorisation pour Node.js, acceptez
echo  pour les reseaux publics et prives, sinon personne ne pourra
echo  rejoindre la partie.
echo.
echo  Pour arreter le jeu, fermez la fenetre du serveur.
echo ===================================================
echo.
pause
