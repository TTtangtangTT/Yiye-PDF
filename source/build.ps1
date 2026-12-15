$ErrorActionPreference="Stop"
Push-Location (Split-Path -Parent $PSScriptRoot)
try {
 $fx = "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319"
 $ref = "${env:ProgramFiles(x86)}\Reference Assemblies\Microsoft\Framework\.NETFramework\v4.8\Facades"
 $windows = Get-ChildItem "${env:ProgramFiles(x86)}\Windows Kits\10\UnionMetadata\10.*\Windows.winmd" | Sort-Object FullName -Descending | Select-Object -First 1
 if (!$windows) {throw "Windows SDK is required."}
 $args2 = @("/nologo","/target:winexe","/codepage:65001","/optimize+","/platform:x64","/win32manifest:source\app.manifest","/win32icon:source\reader.ico",
 "/r:System.Windows.Forms.dll","/r:System.Web.Extensions.dll","/r:System.Drawing.dll","/r:System.Net.Http.dll","/r:System.Security.dll","/r:System.Runtime.WindowsRuntime.dll",
 "/r:$ref\System.Runtime.dll","/r:$ref\System.Runtime.InteropServices.WindowsRuntime.dll","/r:$($windows.FullName)","/r:Microsoft.Web.WebView2.Core.dll","/r:Microsoft.Web.WebView2.WinForms.dll","/utf8output")
 $args2+="/out:译页.exe"
 & "$fx\csc.exe" @args2 source\Reader.cs
 if($LASTEXITCODE) {throw "Compilation failed."}
} finally { Pop-Location }
