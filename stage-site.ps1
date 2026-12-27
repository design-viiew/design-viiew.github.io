$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot
if (Test-Path -LiteralPath public) { throw "Use a fresh checkout or move the previous public directory before staging." }
New-Item -ItemType Directory -Path public | Out-Null
Copy-Item -LiteralPath index.html,tour.html,projects.html,404.html,sw.js,manifest.webmanifest,robots.txt,sitemap.xml,llms.txt,js,css,assets,api,docs,.well-known,_headers -Destination public -Recurse

