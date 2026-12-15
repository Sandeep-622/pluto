param(
    [string]$InputPath,
    [string]$OutputPath,
    [string]$Language = 'en-GB',
    [switch]$Capabilities
)
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$null = [Windows.Storage.StorageFile, Windows.Storage, ContentType=WindowsRuntime]
$null = [Windows.Storage.Streams.IRandomAccessStream, Windows.Storage.Streams, ContentType=WindowsRuntime]
$null = [Windows.Graphics.Imaging.BitmapDecoder, Windows.Graphics.Imaging, ContentType=WindowsRuntime]
$null = [Windows.Graphics.Imaging.SoftwareBitmap, Windows.Graphics.Imaging, ContentType=WindowsRuntime]
$null = [Windows.Media.Ocr.OcrEngine, Windows.Foundation, ContentType=WindowsRuntime]
$null = [Windows.Media.Ocr.OcrResult, Windows.Foundation, ContentType=WindowsRuntime]
$null = [Windows.Globalization.Language, Windows.Globalization, ContentType=WindowsRuntime]
$engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromLanguage([Windows.Globalization.Language]::new($Language))
if ($null -eq $engine) { throw "The requested offline OCR language is not installed: $Language" }
$info = [ordered]@{
    engine = 'Windows.Media.Ocr'
    language = $engine.RecognizerLanguage.LanguageTag
    windowsVersion = [Environment]::OSVersion.Version.ToString()
    maxImageDimension = [Windows.Media.Ocr.OcrEngine]::MaxImageDimension
    confidenceAvailable = $false
}
if ($Capabilities) { ConvertTo-Json -InputObject $info -Compress; exit }
if (-not $InputPath -or -not $OutputPath) { throw 'InputPath and OutputPath are required.' }
if (Test-Path -LiteralPath $OutputPath) { throw 'Refusing to overwrite an OCR result.' }
$asTask = [System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
    $_.Name -eq 'AsTask' -and $_.IsGenericMethod -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
} | Select-Object -First 1
function Await-Operation($Operation, [type]$ResultType) {
    $task = $asTask.MakeGenericMethod($ResultType).Invoke($null, @($Operation))
    $task.GetAwaiter().GetResult()
}
$file = Await-Operation ([Windows.Storage.StorageFile]::GetFileFromPathAsync([IO.Path]::GetFullPath($InputPath))) ([Windows.Storage.StorageFile])
$stream = Await-Operation ($file.OpenAsync([Windows.Storage.FileAccessMode]::Read)) ([Windows.Storage.Streams.IRandomAccessStream])
try {
    $decoder = Await-Operation ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($stream)) ([Windows.Graphics.Imaging.BitmapDecoder])
    $bitmap = Await-Operation ($decoder.GetSoftwareBitmapAsync([Windows.Graphics.Imaging.BitmapPixelFormat]::Bgra8, [Windows.Graphics.Imaging.BitmapAlphaMode]::Premultiplied)) ([Windows.Graphics.Imaging.SoftwareBitmap])
    try {
        if ($bitmap.PixelWidth -gt $info.maxImageDimension -or $bitmap.PixelHeight -gt $info.maxImageDimension) { throw 'OCR input exceeds the engine dimension limit.' }
        $recognized = Await-Operation ($engine.RecognizeAsync($bitmap)) ([Windows.Media.Ocr.OcrResult])
        $lines = @($recognized.Lines | ForEach-Object {
            $words = @($_.Words | ForEach-Object {
                [ordered]@{ text = $_.Text; rect = @($_.BoundingRect.X, $_.BoundingRect.Y, $_.BoundingRect.Width, $_.BoundingRect.Height) }
            })
            [ordered]@{ text = $_.Text; words = $words }
        })
        $result = [ordered]@{ runtime = $info; width = $bitmap.PixelWidth; height = $bitmap.PixelHeight; textAngle = $recognized.TextAngle; lines = $lines }
        $json = ConvertTo-Json -InputObject $result -Depth 10 -Compress
        $destination = [IO.Path]::GetFullPath($OutputPath)
        $temporary = $destination + '.' + [Guid]::NewGuid().ToString('N') + '.tmp'
        try {
            [IO.File]::WriteAllText($temporary, $json, (New-Object System.Text.UTF8Encoding($false)))
            [IO.File]::Move($temporary, $destination)
        } finally {
            if ([IO.File]::Exists($temporary)) { [IO.File]::Delete($temporary) }
        }
    } finally { $bitmap.Dispose() }
} finally { $stream.Dispose() }
