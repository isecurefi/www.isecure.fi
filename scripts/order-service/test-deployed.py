#!/usr/bin/env python3
"""Synthetic integration test, strictly limited to the separate TEST stack.
Seeds short-lived test login challenges via operator IAM; never changes application authentication. Real email-code delivery is checked separately.
Sends one clearly marked test invoice to the owner's allowlisted mailbox.
"""
import concurrent.futures
import hashlib
import hmac
import http.client
import json
import os
from pathlib import Path
import secrets
import socket
import ssl
import subprocess
import time
from urllib.parse import urlparse

PROFILE = os.environ.get('AWS_PROFILE', 'dforsber')
REGION = 'eu-west-1'
STACK = 'isecure-website-orders-test'

def aws(*args):
    p = subprocess.run(['aws','--profile',PROFILE,'--region',REGION,'--no-cli-pager',*args],capture_output=True,text=True,check=True)
    return json.loads(p.stdout) if p.stdout.strip() else {}

def main():
    assert aws('sts','get-caller-identity')['Account'] == '589434896614'
    stack = aws('cloudformation','describe-stacks','--stack-name',STACK)['Stacks'][0]
    assert stack['StackStatus'] in ['CREATE_COMPLETE','UPDATE_COMPLETE']
    params = {v['ParameterKey']:v['ParameterValue'] for v in stack['Parameters']}
    assert params['Mode']=='test' and params['InvoicePrefix'].startswith('TEST-')
    outputs = {v['OutputKey']:v['OutputValue'] for v in stack['Outputs']}
    host = urlparse(outputs['BrowserApiEndpoint']).hostname
    address = next(s.strip() for s in subprocess.check_output(['dig','+short',host,'A','@1.1.1.1'],text=True).splitlines() if s and s[0].isdigit())
    class Connection(http.client.HTTPSConnection):
        def connect(self):
            # Honour the public DNS record while avoiding this laptop's stale negative cache.
            self.sock = ssl.create_default_context().wrap_socket(socket.create_connection((address,443),20),server_hostname=host)
    def request(method,path,body=None,cookie=None,extra=None):
        c=Connection(host,timeout=25)
        headers={'Origin':'https://www.isecure.fi','Content-Type':'application/json',**(extra or {})}
        if cookie: headers['Cookie']=cookie
        try:
            c.request(method,path,body=None if body is None else json.dumps(body),headers=headers)
            r=c.getresponse(); raw=r.read(); data=json.loads(raw) if raw else {}
            return r.status,data,r.getheader('set-cookie')
        finally: c.close()
    status,offer,_=request('GET','/offer'); assert status==200 and offer['mode']=='test', (status,offer)
    assert request('GET','/orders')[0]==401
    assert request('GET','/offer',extra={'Origin':'https://invalid.example'})[0]==403
    assert request('POST','/auth/code',{'email':'invalid'})[0]==400
    secret=json.loads(aws('secretsmanager','get-secret-value','--secret-id',outputs['AuthSecretArn'])['SecretString'])['key']
    table=outputs['OrdersTable']
    def seed_login(email,expired=False):
        challenge=secrets.token_hex(32); code='584291'; now=int(time.time())
        data={'email':email,'hash':hmac.new(secret.encode(),f'{challenge}:{code}'.encode(),hashlib.sha256).hexdigest(),'attempts':0,'expires':now-1 if expired else now+600}
        item={'key':{'S':f'challenge/{challenge}'},'version':{'N':'1'},'ttl':{'N':str(now+600)},'data':{'M':{k:({'S':v} if isinstance(v,str) else {'N':str(v)}) for k,v in data.items()}}}
        aws('dynamodb','put-item','--table-name',table,'--item',json.dumps(item),'--condition-expression','attribute_not_exists(#k)','--expression-attribute-names','{"#k":"key"}')
        return {'challenge':challenge,'code':code}
    assert request('POST','/auth/login',seed_login('expired@example.test',True))[0]==401
    login=seed_login('dan.forsberg@isecure.fi')
    status,_,cookie=request('POST','/auth/login',login)
    assert status==200 and 'HttpOnly' in cookie and 'Secure' in cookie and 'SameSite=Strict' in cookie
    cookie=cookie.split(';')[0]
    assert request('POST','/auth/login',login)[0]==401
    assert request('GET','/auth/session',cookie=cookie)[1]['email']=='dan.forsberg@isecure.fi'
    body={'company':'Synteettinen käyttöönottotesti Oy','businessId':'2296336-9','name':'ISECure testi','address':'Testikatu 1, 00100 Helsinki',
          'billing':'email','billingEmail':'dan.forsberg@isecure.fi','terms':True,'offerVersion':offer['version'],'termsVersion':offer['termsVersion']}
    key=secrets.token_hex(16)
    with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool:
        calls=[pool.submit(request,'POST','/orders',body,cookie,{'Idempotency-Key':key}) for _ in range(2)]
        results=[f.result() for f in calls]
    assert all(r[0]==201 for r in results), [(r[0],r[1]) for r in results]
    order=results[0][1]; assert order['id']==results[1][1]['id']
    assert order['invoice']['document']['preview'] is True
    assert request('POST','/orders',{**body,'company':'Changed'},cookie,{'Idempotency-Key':key})[0]==409
    assert request('POST','/orders',{**body,'termsVersion':'old'},cookie,{'Idempotency-Key':secrets.token_hex(16)})[0]==409
    status,_,other=request('POST','/auth/login',seed_login('isolated@example.test')); assert status==200
    other=other.split(';')[0]
    assert request('GET',f'/orders/{order["id"]}',cookie=other)[0]==404
    assert request('GET',f'/orders/{order["id"]}/invoice',cookie=other)[0]==404
    def read_job():
        return aws('dynamodb','get-item','--table-name',table,'--key',json.dumps({'key':{'S':f'job/{order["id"]}'}}),'--consistent-read')['Item']['data']['M']
    for _ in range(12):
        job=read_job()
        if job['status']['S']=='sent': break
        if job['status']['S']=='needs_review': raise RuntimeError('Test delivery requires review; inspect worker logs')
        time.sleep(3)
    assert job['status']['S']=='sent', job['status']['S']
    latest=request('GET',f'/orders/{order["id"]}',cookie=cookie)[1]
    assert latest['payment'] is None and latest['activation'] is None
    assert latest['pdfKey']
    status,download,_=request('GET',f'/orders/{order["id"]}/invoice',cookie=cookie)
    assert status==200 and download['expiresIn']==300
    import urllib.request
    with urllib.request.urlopen(download['url']) as response: pdf=response.read()
    assert pdf.startswith(b'%PDF-') and len(pdf)>5000
    private=f'https://{outputs["InvoiceBucket"]}.s3.eu-west-1.amazonaws.com/{latest["pdfKey"]}'
    try: urllib.request.urlopen(private); raise AssertionError('Invoice bucket public')
    except urllib.error.HTTPError as error: assert error.code==403
    assert request('POST','/auth/logout',{},cookie)[0]==200
    assert request('GET','/orders',cookie=cookie)[0]==401
    request('POST','/auth/logout',{},other)
    evidence={'stack':STACK,'at':time.strftime('%Y-%m-%dT%H:%M:%SZ',time.gmtime()),'orderId':order['id'],'invoice':order['invoice']['number'],
              'pdfSha256':hashlib.sha256(pdf).hexdigest(),'sesAccepted':True,'tests':['origin','unauthenticated','invalid email','expired and one-use login','secure session','concurrent idempotent order','changed retry rejected','stale terms','owner isolation','worker+SES','private signed PDF','logout revocation','no payment or activation']}
    path=Path(__file__).resolve().parents[2]/'.order-service-build/test-evidence.json'; path.write_text(json.dumps(evidence,indent=2)+'\n')
    print(json.dumps({'passed':evidence['tests'],'invoice':evidence['invoice'],'evidence':str(path)}))
if __name__=='__main__': main()
