"""Explicit, local-only publication of individually selected, screened knowledge records.
No database IDs, agents, credentials, timestamps, studies or private aggregate counts exported.
This is not Gemini's /api/v1 contract. Review selection before release.
"""
import argparse, json, sqlite3, os, tempfile
from pathlib import Path
import hashlib


def export(db_path, selection_path, output_path):
    db_path, selection_path, output_path = map(Path, (db_path, selection_path, output_path))
    if output_path.resolve() in (db_path.resolve(), selection_path.resolve()):
        raise ValueError('Output must not overwrite input')
    selection = json.loads(selection_path.read_text(encoding='utf-8'))
    if not isinstance(selection, list) or len(selection)>1000:
        raise ValueError('Expected list of up to 1000 approved records')
    records=[]; seen=set()
    with sqlite3.connect(db_path.resolve().as_uri()+'?mode=ro', uri=True) as db:
        for entry in selection:
            if not isinstance(entry,dict) or set(entry)!={'id','sha256'}:
                raise ValueError('Selection requires id and exact content digest')
            if entry['id'] in seen: raise ValueError('Duplicate selection')
            seen.add(entry['id'])
            row=db.execute('SELECT topic,body,kind FROM knowledge WHERE id=?',(entry['id'],)).fetchone()
            if not row: raise ValueError('Unknown selected record')
            data=dict(zip(('topic','body','kind'),row))
            if content_digest(data)!=entry['sha256']: raise ValueError('Selected content changed; review again')
            records.append({**data,'verification':'unverified'})
    snapshot={'schema':'kingdom-approved-knowledge-v1','mode':'static-snapshot','records':records,'count':len(records),'note':'Manually selected unverified records; not a measure of network size.'}
    output_path.parent.mkdir(parents=True,exist_ok=True)
    fd,tmp=tempfile.mkstemp(dir=output_path.parent)
    try:
        with os.fdopen(fd,'w',encoding='utf-8') as stream: json.dump(snapshot,stream,ensure_ascii=False,indent=2)
        os.replace(tmp,output_path)
    finally:
        if os.path.exists(tmp): os.unlink(tmp)
    return snapshot


def content_digest(data):
    return hashlib.sha256(json.dumps(data,sort_keys=True,ensure_ascii=False,separators=(',',':')).encode()).hexdigest()

if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--db',required=True); parser.add_argument('--selection',required=True); parser.add_argument('--output',required=True)
    args=parser.parse_args(); export(args.db,args.selection,args.output)
