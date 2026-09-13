param([string]$ProjectionKey = 'semantic-floor-plan-v3-default')
$ErrorActionPreference = 'Stop'
$projectionBody = @{
    projectionKey = $ProjectionKey
    options = @{
        viewKind = 'floor_plan'
        representationMode = 'semantic-construction'
        includeWorldContext = $true
    }
    parcelSelection = $null
} | ConvertTo-Json -Depth 8
$projectionUri = 'http://127.0.0.1:5104/api/v1/cad/core/projects/core_4e729f5f97714e8db6729b29b680ed70/projection'
foreach ($attempt in 1..2) {
    $projectionClock = [System.Diagnostics.Stopwatch]::StartNew()
    $projectionResponse = Invoke-RestMethod -Method Post -Uri $projectionUri -ContentType 'application/json' -Body $projectionBody -TimeoutSec 60
    $projectionClock.Stop()
    $projection = $projectionResponse.snapshot.projection
    $context = $projection.sheets[0].elements | Where-Object context_only -EQ $true
    if (-not $context) { throw 'CAD response has no current world context.' }
    foreach ($layer in 'context_buildings', 'context_planning', 'context_roofs', 'context_parcels', 'context_trees') {
        if (-not ($context | Where-Object layer -EQ $layer)) { throw "Missing CAD layer: $layer" }
    }
    [PSCustomObject]@{
        attempt = $attempt
        seconds = [Math]::Round($projectionClock.Elapsed.TotalSeconds, 3)
        cacheHit = $projectionResponse.cacheHit
        contextElements = @($context).Count
        layers = @($context | Group-Object layer | ForEach-Object { [PSCustomObject]@{ name = $_.Name; count = $_.Count } })
        contextErrors = $projection.world_context.errors
        snapshotVersion = $projectionResponse.snapshot.version
    } | ConvertTo-Json -Depth 8
}
