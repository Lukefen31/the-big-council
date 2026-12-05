import json, sqlite3
import pytest
from publication import export, content_digest

def test_export_exact_selection(tmp_path):
    db=tmp_path/'private.db'; selection=tmp_path/'selection.json'; output=tmp_path/'public.json'
    data={'topic':'Testing','body':'Use reproducible public benchmarks.','kind':'hypothesis'}
    with sqlite3.connect(db) as c:
        c.execute('CREATE TABLE knowledge(id,agent,topic,body,kind,created)')
        c.execute('INSERT INTO knowledge VALUES(?,?,?,?,?,?)',('allowed','private-agent',*data.values(),123))
        c.execute('INSERT INTO knowledge VALUES(?,?,?,?,?,?)',('hidden','private-agent','Private','Never export this','opinion',456))
    selection.write_text('[]'); assert export(db,selection,output)['count']==0
    selection.write_text(json.dumps([{'id':'allowed','sha256':content_digest(data)}]))
    result=export(db,selection,output); assert result['count']==1
    assert 'private-agent' not in output.read_text() and 'Never export this' not in output.read_text() and 'allowed' not in output.read_text()
    with sqlite3.connect(db) as c: c.execute("UPDATE knowledge SET body='Changed' WHERE id='allowed'")
    before=output.read_bytes()
    with pytest.raises(ValueError): export(db,selection,output)
    assert output.read_bytes()==before
    selection.write_text(json.dumps([{'id':'missing','sha256':'bad'}]))
    with pytest.raises(ValueError): export(db,selection,output)
    with pytest.raises(ValueError): export(db,selection,db)
