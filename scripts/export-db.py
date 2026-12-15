import json,urllib.request,urllib.error,time,sys
AT=open('/tmp/at.txt').read().strip()
P='calm-plate-hkm2h'; D='ai-studio-remixremixayadat-d7b900d3-3da9-4bcf-a6c7-9461f16a89e0'
ROOT=f'https://firestore.googleapis.com/v1/projects/{P}/databases/{D}/documents'
def call(url,body=None,method='GET'):
    h={'authorization':f'Bearer {AT}'}
    d=None
    if body is not None:
        d=json.dumps(body).encode(); h['content-type']='application/json'
    r=urllib.request.Request(url,data=d,headers=h,method=method)
    try:
        resp=urllib.request.urlopen(r)
        return resp.status, json.loads(resp.read().decode() or '{}')
    except urllib.error.HTTPError as e:
        return e.code, {'err': e.read().decode()[:200]}
def plain(value):
    # Firestore value -> plain python, so the dump is readable without the wire format
    if 'nullValue' in value: return None
    if 'booleanValue' in value: return value['booleanValue']
    if 'integerValue' in value: return int(value['integerValue'])
    if 'doubleValue' in value: return float(value['doubleValue'])
    if 'stringValue' in value: return value['stringValue']
    if 'timestampValue' in value: return value['timestampValue']
    if 'arrayValue' in value: return [plain(v) for v in value['arrayValue'].get('values',[])]
    if 'mapValue' in value: return {k:plain(v) for k,v in value['mapValue'].get('fields',{}).items()}
    if 'referenceValue' in value: return value['referenceValue']
    if 'geoPointValue' in value: return value['geoPointValue']
    return value
def fields(doc):
    return {k:plain(v) for k,v in doc.get('fields',{}).items()}
stats={'collections':0,'documents':0}
def list_collections(doc_path=None):
    url=f'{ROOT}/{doc_path}:listCollectionIds' if doc_path else f'{ROOT}:listCollectionIds'
    ids=[]; page=None
    while True:
        body={'pageSize':300}
        if page: body['pageToken']=page
        s,r=call(url,body,'POST')
        if s!=200: break
        ids+=r.get('collectionIds',[])
        page=r.get('nextPageToken')
        if not page: break
    return ids
def dump_collection(path, out):
    stats['collections']+=1
    docs={}
    page=None
    while True:
        url=f'{ROOT}/{path}?pageSize=300' + (f'&pageToken={page}' if page else '')
        s,r=call(url)
        if s!=200:
            print('  ! list failed', path, s); break
        for d in r.get('documents',[]):
            did=d['name'].split('/documents/')[-1].split('/')[-1]
            docs[did]=fields(d)
        page=r.get('nextPageToken')
        if not page: break
    stats['documents']+=len(docs)
    node={'documents':docs}
    subs={}
    for did in docs:
        for sub in list_collections(f'{path}/{did}'):
            subs.setdefault(sub,{})
            subs[sub][did]=dump_collection(f'{path}/{did}/{sub}', None)
    if subs: node['subcollections']=subs
    return node
out={'project':P,'database':D,'exported_at':time.strftime('%Y-%m-%dT%H:%M:%S%z'),'collections':{}}
for c in sorted(list_collections()):
    print('dumping', c)
    out['collections'][c]=dump_collection(c, None)
path=sys.argv[1] if len(sys.argv)>1 else '/downloads/ayadati-export.json'
with open(path,'w') as f: json.dump(out,f,ensure_ascii=False,indent=1)
import os
print('collections',stats['collections'],'documents',stats['documents'],'bytes',os.path.getsize(path))
