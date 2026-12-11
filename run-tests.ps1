param(
    [string]$TestFile = "test/tools.test.ts"
)

$cd = "C:\Users\Muniza\Projects\learn-mcp\step-05-relational-databases"
Set-Location $cd

# Run vitest with bypass
$env:VITEST_FLAGS = "--reporter=verbose"
& 'C:\Users\Muniza\Projects\learn-mcp\step-05-relational-databases\.node_modules\.bin\vitest' run $TestFile $env:VITEST_FLAGS 2>&1
