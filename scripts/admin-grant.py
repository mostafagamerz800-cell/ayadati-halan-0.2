# Grants admin on the preview project by writing the admins/{uid} document, the way the app
# decides it. Nothing in the rules is widened: admins/{uid} stays unreadable and unwritable by
# clients, so only this console-level path can grant it.
import json, sys, time, urllib.request, urllib.error
AT = open('/tmp/at.txt').read().strip()
KEY = 'AIzaSyBIDxmLw7IlaCZNnCtcD2uOq6wZIRGzP7A'
P = 'calm-plate-hkm2h'
D = 'ai-studio-remixremixayadat-d7b900d3-3da9-4bcf-a6c7-9461f16a89e0'
ROOT = f'https://firestore.googleapis.com/v1/projects/{P}/databases/{D}/documents'

def call(url, body=None, method='GET', tok=None):
    h = {'content-type': 'application/json'}
    if tok or AT:
        h['authorization'] = f'Bearer {tok or AT}'
    data = json.dumps(body).encode() if body is not None else None
    r = urllib.request.Request(url, data=data, headers=h, method=method)
    try:
        resp = urllib.request.urlopen(r)
        return resp.status, json.loads(resp.read().decode() or '{}')
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode()[:200]

def grant(uid, label):
    now = int(time.time() * 1000)
    s, r = call(f'{ROOT}/admins/{uid}', {'fields': {'createdAt': {'integerValue': str(now)}}}, 'PATCH')
    print(f'admins/{uid} ({label}): {s}')
    return s == 200

def revoke(uid, label):
    s, r = call(f'{ROOT}/admins/{uid}', method='DELETE')
    print(f'deleted admins/{uid} ({label}): {s}')

if __name__ == '__main__':
    cmd = sys.argv[1]
    if cmd == 'grant':
        grant(sys.argv[2], sys.argv[3] if len(sys.argv) > 3 else '')
    elif cmd == 'revoke':
        revoke(sys.argv[2], sys.argv[3] if len(sys.argv) > 3 else '')
    elif cmd == 'list':
        s, r = call(f'{ROOT}/admins')
        print(s, [d['name'].split('/')[-1] for d in r.get('documents', [])] if s == 200 else r)
    elif cmd == 'signup':
        # a throwaway admin, only to walk the screen; removed afterwards
        stamp = str(int(time.time()))[-6:]
        email = f'admin-walk-{stamp}@example.invalid'
        s, r = call(f'https://identitytoolkit.googleapis.com/v1/accounts:signUp?key={KEY}',
                    {'email': email, 'password': 'WalkPass123456', 'returnSecureToken': True})
        print('signup', s, email, r.get('localId') if isinstance(r, dict) else r)
        if s == 200:
            grant(r['localId'], 'temporary walk admin')
            json.dump({'email': email, 'password': 'WalkPass123456', 'uid': r['localId']}, open('/tmp/walkadmin.json', 'w'))
