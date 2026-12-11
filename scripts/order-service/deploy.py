#!/usr/bin/env python3
"""Plan an immutable CloudFormation release in the explicitly selected ISECure account.
Use AWS_PROFILE=dforsber AWS_REGION=eu-west-1. Executes only with --execute.
"""
import argparse
import base64
import hashlib
import json
import os
from pathlib import Path
import subprocess

ROOT = Path(__file__).resolve().parents[2]
PROFILE = os.environ.get('AWS_PROFILE', 'dforsber')
REGION = os.environ.get('AWS_REGION', 'eu-west-1')

def aws(*args):
    p = subprocess.run(['aws', '--profile', PROFILE, '--region', REGION, '--no-cli-pager', *args], text=True, capture_output=True, check=True)
    return json.loads(p.stdout) if p.stdout.strip() else {}

def release_revision(template, params):
    """Publish new versions for configuration changes as well as code changes."""
    return hashlib.sha256(template + json.dumps(params, sort_keys=True, separators=(',', ':')).encode()).hexdigest()

def artifact_version(bucket, key, blob):
    """Reuse a content-addressed object; never hide permissions/network errors."""
    try:
        return aws('s3api', 'head-object', '--bucket', bucket, '--key', key)['VersionId']
    except subprocess.CalledProcessError as error:
        if '(404)' not in error.stderr:
            raise
    return aws('s3api', 'put-object', '--bucket', bucket, '--key', key, '--body', str(blob),
               '--server-side-encryption', 'AES256', '--if-none-match', '*')['VersionId']

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--mode', choices=['test', 'live'], default='test')
    parser.add_argument('--execute', action='store_true')
    args = parser.parse_args()
    assert REGION == 'eu-west-1', 'Wrong region'
    assert aws('sts', 'get-caller-identity')['Account'] == '589434896614', 'Wrong AWS account'
    foundation = aws('cloudformation', 'describe-stacks', '--stack-name', 'isecure-website-orders-foundation')['Stacks'][0]
    assert foundation['StackStatus'] in ['CREATE_COMPLETE', 'UPDATE_COMPLETE'], 'Foundation not ready'
    outputs = {x['OutputKey']: x['OutputValue'] for x in foundation['Outputs']}
    build = ROOT / '.order-service-build'
    manifest = json.loads((build / 'manifest.json').read_text())
    params = {
        'ArtifactBucket': outputs['ArtifactBucket'], 'WebOrigin': 'https://www.isecure.fi',
        'PortalUrl': 'https://www.isecure.fi/oma-tilaus/test/' if args.mode == 'test' else 'https://www.isecure.fi/oma-tilaus/', 'SenderEmail': 'orders@isecure.fi',
        'ReplyEmail': 'support@isecure.fi', 'SesIdentityArn': 'arn:aws:ses:eu-west-1:589434896614:identity/isecure.fi',
        'TermsVersion': 'simulator-2026-12-11-v1',
        'Mode': args.mode, 'TestRecipients': 'dan.forsberg@isecure.fi',
        'InvoicePrefix': 'TEST-WEB-2026' if args.mode == 'test' else 'WEB-2026',
        'ReferencePrefix': '990026' if args.mode == 'test' else '9152026',
        'ApiDomainName': 'orders-test-api.isecure.fi' if args.mode == 'test' else 'orders-api.isecure.fi',
        'ApiCertificateArn': outputs['TestCertificateArn' if args.mode == 'test' else 'ApiCertificateArn'],
        'HostedZoneId': 'Z3HXQY5J10I7WT',
    }
    for name in ['api', 'worker', 'relay']:
        blob = build / f'{name}.zip'
        digest = hashlib.sha256(blob.read_bytes()).hexdigest()
        assert digest == manifest['packages'][name]['sha256'], f'Artifact mismatch: {name}'
        key = f'orders/{digest}/{name}.zip'
        # Release keys are content-addressed; every template also pins the S3 VersionId.
        version = artifact_version(outputs['ArtifactBucket'], key, blob)
        params[name.title() + 'CodeSha256'] = base64.b64encode(bytes.fromhex(digest)).decode()
        params[name.title() + 'Key'] = key
        params[name.title() + 'Version'] = version
    params['ReleaseRevision'] = release_revision((ROOT / 'infrastructure/order-service.json').read_bytes(), params)
    parameter_path = build / f'{args.mode}-parameters.json'
    parameter_path.write_text(json.dumps([{'ParameterKey': k, 'ParameterValue': v} for k,v in params.items()], indent=2)+'\n')
    stack = 'isecure-website-orders' + ('-test' if args.mode == 'test' else '')
    command = ['cloudformation','deploy','--stack-name',stack,'--template-file',str(ROOT/'infrastructure/order-service.json'),
        '--parameter-overrides', *[f'{k}={v}' for k,v in params.items()], '--capabilities','CAPABILITY_IAM','--tags','Project=ISECureOrders',f'Environment={args.mode}', '--no-fail-on-empty-changeset']
    if not args.execute: command.append('--no-execute-changeset')
    # CLI deploy emits text rather than JSON; display only its status.
    subprocess.run(['aws','--profile',PROFILE,'--region',REGION,'--no-cli-pager',*command], check=True)
    print(f'{stack}: {"deployed" if args.execute else "change set prepared for review"}')
if __name__ == '__main__': main()
