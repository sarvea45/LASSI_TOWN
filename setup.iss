; Script generated for Inno Setup
; Application: Lassi Town POS (Standalone Native - No Docker Required)

#define MyAppName "Lassi Town POS"
#define MyAppVersion "1.0.0"
#define MyAppPublisher "Lassi Town"
#define MyAppExeName "Start_POS.bat"

[Setup]
; Basic Application Info
AppId={{5B2A0D81-E1A4-4A3C-9A82-5D129F1A4E90}
AppName={#MyAppName}
AppVersion={#MyAppVersion}
AppPublisher={#MyAppPublisher}
DefaultDirName={autopf}\{#MyAppName}
DefaultGroupName={#MyAppName}
DisableProgramGroupPage=yes

; Installer Icon Configuration
SetupIconFile=C:\Users\sarve\Downloads\lassitown\app_logo.ico

; Output Configuration
OutputDir=Output
OutputBaseFilename=LassiTownPOS_Setup
Compression=lzma2/max
SolidCompression=yes
ArchitecturesInstallIn64BitMode=x64compatible
PrivilegesRequired=lowest

; Modern Wizard UI
WizardStyle=modern

[Languages]
Name: "english"; MessagesFile: "compiler:Default.isl"

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:AdditionalIcons}"

[Files]
; Standalone Native POS Server (includes Python runtime, FastAPI, and bundled frontend)
Source: "C:\Users\sarve\Downloads\lassitown\dist\LassiTownServer\*"; DestDir: "{app}\LassiTownServer"; Flags: ignoreversion recursesubdirs createallsubdirs

; Master Startup & Shutdown Scripts
Source: "C:\Users\sarve\Downloads\lassitown\Start_POS.bat"; DestDir: "{app}"; Flags: ignoreversion
Source: "C:\Users\sarve\Downloads\lassitown\Stop_POS.bat"; DestDir: "{app}"; Flags: ignoreversion

; Mobile Access Tunnel (Cloudflare)
Source: "C:\Users\sarve\Downloads\lassitown\cloudflared.exe"; DestDir: "{app}"; Flags: ignoreversion

; Thermal Printer Driver (TVSE RP3200 Lite)
Source: "C:\Users\sarve\Downloads\lassitown\Printer_Driver\*"; DestDir: "{app}\Printer_Driver"; Flags: ignoreversion recursesubdirs createallsubdirs

; Branding Logos
Source: "C:\Users\sarve\Downloads\lassitown\app_logo.ico"; DestDir: "{app}"; Flags: ignoreversion
Source: "C:\Users\sarve\Downloads\lassitown\app_logo.png"; DestDir: "{app}"; Flags: ignoreversion

[Icons]
; Start Menu Shortcuts
Name: "{group}\{#MyAppName}"; Filename: "{app}\{#MyAppExeName}"; WorkingDir: "{app}"; IconFilename: "{app}\app_logo.ico"; Flags: runminimized
Name: "{group}\Stop {#MyAppName}"; Filename: "{app}\Stop_POS.bat"; WorkingDir: "{app}"; IconFilename: "{app}\app_logo.ico"
Name: "{group}\Uninstall {#MyAppName}"; Filename: "{uninstallexe}"

; Desktop Shortcut
Name: "{autodesktop}\{#MyAppName}"; Filename: "{app}\{#MyAppExeName}"; WorkingDir: "{app}"; IconFilename: "{app}\app_logo.ico"; Tasks: desktopicon; Flags: runminimized

[Run]
; Launch Lassi Town POS after setup completes
Filename: "{app}\{#MyAppExeName}"; Description: "{cm:LaunchProgram,{#StringChange(MyAppName, '&', '&&')}}"; Flags: postinstall shellexec skipifsilent nowait runminimized
