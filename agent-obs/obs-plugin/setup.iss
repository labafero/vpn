[Setup]
AppId=VPN-OBS-Plugin
AppName=VPN para OBS
AppVersion={#PluginVersion}
AppPublisher=VPN
DefaultDirName={code:PluginDirectory}
DisableDirPage=yes
UsePreviousAppDir=no
DisableProgramGroupPage=yes
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
PrivilegesRequired=admin
OutputDir={#OutputRoot}
OutputBaseFilename=VPN-OBS-Setup-{#PluginVersion}
Compression=lzma2/fast
SolidCompression=yes
WizardStyle=modern
CloseApplications=no
RestartApplications=no
UninstallFilesDir={app}\uninstall

[Languages]
Name: "brazilianportuguese"; MessagesFile: "compiler:Languages\BrazilianPortuguese.isl"

[Files]
Source: "{#OutputRoot}\package\vpn-obs-plugin\vpn-obs-plugin.dll"; DestDir: "{app}"; Flags: ignoreversion
Source: "{#OutputRoot}\package\vpn-obs-plugin\data\locale\*.ini"; DestDir: "{app}\data\locale"; Flags: ignoreversion
Source: "{#RuntimeDir}\*"; DestDir: "{app}\runtime"; Flags: ignoreversion recursesubdirs; Excludes: "Lib\site-packages\bin\*"

[Code]
var
  ObsPage: TInputDirWizardPage;
  Portable: TNewCheckBox;

function PluginDirectory(Param: String): String;
begin
  Result := ExpandConstant('{commonappdata}\obs-studio\plugins\vpn-obs-plugin');
  if Assigned(Portable) then
    if Portable.Checked then
      Result := AddBackslash(ObsPage.Values[0]) + 'plugins\vpn-obs-plugin';
end;

procedure InitializeWizard;
var
  Root: String;
begin
  if not RegQueryStringValue(HKLM64, 'SOFTWARE\OBS Studio', '', Root) then
    Root := ExpandConstant('{pf64}\obs-studio');
  ObsPage := CreateInputDirPage(wpWelcome, 'OBS Studio', 'Confirme a pasta do OBS Studio 33 ou superior.',
    'Escolha a pasta que contém bin\64bit\obs64.exe. Feche o OBS antes de continuar.', False, '');
  ObsPage.Add('Pasta do OBS Studio:');
  ObsPage.Values[0] := Root;
  Portable := TNewCheckBox.Create(ObsPage);
  Portable.Parent := ObsPage.Surface;
  Portable.Top := ObsPage.Edits[0].Top + ObsPage.Edits[0].Height + ScaleY(18);
  Portable.Width := ObsPage.SurfaceWidth;
  Portable.Caption := 'Uso o OBS em modo portátil (--portable)';
  Portable.Checked := FileExists(AddBackslash(Root) + 'portable_mode.txt');
end;

function NextButtonClick(CurPageID: Integer): Boolean;
begin
  Result := True;
  if CurPageID = ObsPage.ID then
    WizardForm.DirEdit.Text := PluginDirectory('');
end;

function ObsRunning: Boolean;
var
  Locator, Services, Processes: Variant;
begin
  Locator := CreateOleObject('WbemScripting.SWbemLocator');
  Services := Locator.ConnectServer('.', 'root\CIMV2');
  Processes := Services.ExecQuery('SELECT ProcessId FROM Win32_Process WHERE Name="obs64.exe"');
  Result := Processes.Count > 0;
end;

function InitializeUninstall: Boolean;
begin
  Result := not ObsRunning;
  if not Result then
    SuppressibleMsgBox('Feche o OBS Studio antes de desinstalar o plugin VPN.', mbError, MB_OK, IDOK);
end;

function PrepareToInstall(var NeedsRestart: Boolean): String;
var
  Root, Exe: String;
  VersionMS, VersionLS: Cardinal;
begin
  Result := '';
  Root := AddBackslash(ObsPage.Values[0]);
  Exe := Root + 'bin\64bit\obs64.exe';
  if not GetVersionNumbers(Exe, VersionMS, VersionLS) or ((VersionMS shr 16) < 33) then
    Result := 'Selecione a pasta de uma instalação do OBS Studio 33 ou superior (64 bits).'
  else if FileExists(Root + 'portable_mode.txt') and not Portable.Checked then
    Result := 'Volte e marque o modo portátil para esta instalação.'
  else if ObsRunning then
    Result := 'Feche o OBS Studio e tente novamente.';
end;
