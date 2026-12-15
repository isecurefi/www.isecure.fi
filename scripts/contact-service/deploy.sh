#!/bin/bash
# Called from the website root. Delivery and the legacy cutover are separate steps.
set -euo pipefail
export AWS_REGION=eu-west-1 AWS_PAGER=''
stack=isecure-website-contact
account=589434896614
[[ "$(aws sts get-caller-identity --query Account --output text)" == "$account" ]]
template=infrastructure/contact-service.yaml
deploy() {
 aws cloudformation deploy --template-file "$template" --stack-name "$stack" --capabilities CAPABILITY_IAM --no-fail-on-empty-changeset "$@"
}
output() {
 aws cloudformation describe-stacks --stack-name "$stack" --query "Stacks[0].Outputs[?OutputKey=='$1'].OutputValue" --output text
}
if [[ ${1:-} == bootstrap ]]; then
 if aws cloudformation describe-stacks --stack-name "$stack" >/dev/null 2>&1; then
   echo "Stack already exists. Bootstrap is for a new stack only." >&2; exit 1
 fi
 deploy
 output Endpoint
 exit
fi
read_parameter() {
 aws cloudformation describe-stacks --stack-name "$stack" --query "Stacks[0].Parameters[?ParameterKey=='$1'].ParameterValue" --output text
}
mode=$(read_parameter Delivery)
block=$(read_parameter BlockBrowserPublish)
old=$(read_parameter Artifact)
case "${1:-}" in
 verify) [[ "$mode" == verify && "$block" == no ]];;
 enable) [[ "$mode" == verify && "$block" == no && -n "$old" ]]; mode=enabled;;
 cutover) [[ "$mode" == enabled && "$block" == no ]]; block=yes;;
 restore-browser) [[ "$mode" == enabled && "$block" == yes ]]; block=no;;
 update) [[ "$mode" == enabled && "$block" == yes ]];;
 *) exit 2;;
esac
digest=$(node scripts/contact-service/build.mjs)
[[ "$digest" =~ ^[0-9a-f]{64}$ ]]
if [[ "$1" == verify || "$1" == update ]];then
 bucket=$(output Bucket)
 [[ "$bucket" == "$stack"-artifacts-* ]]
 zip=".contact-service-build/$digest.zip"
 aws s3api put-object --bucket "$bucket" --key "$digest.zip" --expected-bucket-owner "$account" --body "$zip" --checksum-sha256 "$(openssl dgst -sha256 -binary "$zip" |openssl base64 -A)" --server-side-encryption AES256 >/dev/null
else
 [[ "$digest" == "$old" ]]
fi
deploy --parameter-overrides "Artifact=$digest" "Delivery=$mode" "BlockBrowserPublish=$block"
output Endpoint
