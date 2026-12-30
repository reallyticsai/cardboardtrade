# Opens the private AWS staging site at http://localhost:3000. Keep this window open while you use it.
# -ShowAdminLogin prints the first admin login. Sign in first: aws login --region ap-southeast-2
param([switch]$ShowAdminLogin, [int]$LocalPort = 3000)
$region = 'ap-southeast-2'
$env:Path += ";$env:ProgramFiles\Amazon\SessionManagerPlugin\bin"
$id = aws ec2 describe-instances --region $region --filters Name=tag:Name,Values=cardboard-staging Name=instance-state-name,Values=running --query 'Reservations[0].Instances[0].InstanceId' --output text
if ($LASTEXITCODE -ne 0) { throw 'AWS sign-in needed: aws login --region ap-southeast-2' }
if (-not $id -or $id -eq 'None') { throw 'The staging server is not running.' }
if ($ShowAdminLogin) {
  aws ssm start-session --region $region --target $id --document-name AWS-StartInteractiveCommand --parameters 'command=[sudo cat /opt/cardboard/config/frontend.env]'
} else {
  Write-Host "Open http://localhost:$LocalPort - press Ctrl+C here to disconnect."
  aws ssm start-session --region $region --target $id --document-name AWS-StartPortForwardingSession --parameters "portNumber=3000,localPortNumber=$LocalPort"
}
