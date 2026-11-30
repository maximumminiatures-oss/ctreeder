"""Sync only printed spell copy from the reviewed PDF; never change game mechanics.

Requires pdfplumber for local extraction. The licensed PDF remains outside Git.
Use --write to apply; the default verifies the catalogs against the supplied PDF.
"""
from pathlib import Path
import argparse,hashlib,json,re
import pdfplumber

REVIEWED_PDF_SHA256 = "1999fcd97f796251fd6939643a1edaecc043483d41b646f8fde0f2d27c042082"
ALIASES = {"floatingdisc":"floatingdisk", "extraplanar":"summonextraplanar"}

def lookup_key(name):
 key=re.sub(r"[^a-z0-9]", "", name.lower())
 return ALIASES.get(key,key)

def finish(block,page,records):
 if not block:return
 name=' '.join(block['heading'])
 lines=block['lines']
 assert len(lines)>=4,(name,page,lines)
 match=re.fullmatch(r'Tier (\d), (.+)',lines[0]['text']);assert match,(name,lines[0])
 assert lines[1]['text'].startswith('Duration: '),(name,lines[1])
 assert lines[2]['text'].startswith('Range: '),(name,lines[2])
 paragraphs=[];text='';previous=None
 for line in lines[3:]:
  if previous is not None and line['top']-previous['top']>16:
   paragraphs.append(text);text=''
  text+=(''if not text or text.endswith('-')else' ')+line['text']
  previous=line
 if text:paragraphs.append(text)
 assert paragraphs,(name,page)
 records.append({'name':name.title(),'tier':int(match[1]),'classes':[p.strip()for p in match[2].split(',')],
  'duration':lines[1]['text'][10:],'range':lines[2]['text'][7:],
  'description':'\n\n'.join(paragraphs),'paragraphs':paragraphs,'sourcePage':page-4,'pdfPage':page})

def extract_printed_spells(pdf_path):
 records=[]
 with pdfplumber.open(pdf_path)as book:
  for index in range(57,77):
   for left,right in [(20,207),(212,402)]:
    lines=book.pages[index].crop((left,30,right,566)).extract_text_lines(x_tolerance=2,y_tolerance=3)
    block=None
    for line in lines:
     chars=[c for c in line['chars']if c['text'].strip()]
     heading=chars and all('Montserrat-Bold'in c['fontname']and abs(c['size']-13)<.1 for c in chars)
     body=chars and all('Montserrat'in c['fontname']and abs(c['size']-10)<.1 for c in chars)
     if heading:
      if block and block['lines']:finish(block,index+1,records);block=None
      if block is None:block={'heading':[],'lines':[]}
      block['heading'].append(line['text'])
     elif body and block:block['lines'].append(line)
    finish(block,index+1,records)

 assert len(records)==85, f"Expected 85 spell entries, found {len(records)}."
 assert len({lookup_key(r['name'])for r in records})==85
 assert all("\ufffd"not in r['description']for r in records)
 return records


def fingerprint(spell):
 book=spell['rulebook']
 values=[book['name'],book['tier'],book['classes'],book['duration'],book['range'],book['page'],spell['description'],spell['paragraphs']]
 return hashlib.sha256(json.dumps(values,ensure_ascii=False,separators=(',',':')).encode()).hexdigest()


def sync(pdf_path,catalog,write=False):
 source_hash=hashlib.sha256(pdf_path.read_bytes()).hexdigest()
 if source_hash != REVIEWED_PDF_SHA256:
  raise ValueError('This PDF differs from the reviewed edition. Review the new source before updating descriptions.')
 reference={lookup_key(s['name']):s for s in extract_printed_spells(pdf_path)}
 manifest={'source':'Shadowdark.pdf','sourceSha256':source_hash,'printedPages':[54,73],'entries':{}}
 changed=[];count=0
 for tier in range(1,6):
  path=catalog/f'tier-{tier}.json';spells=json.loads(path.read_text(encoding='utf-8'));updated=[]
  for spell in spells:
   book=reference[lookup_key(spell['name'])]
   assert spell['tier']==book['tier'] and set(spell['classes'])==set(book['classes'])
   record={**spell,'description':book['description'],'paragraphs':book['paragraphs'],
    'rulebook':{key:book[key]for key in ['name','tier','classes','duration','range']}}
   record['rulebook']['page']=book['sourcePage']
   # Operational duration/range/damage, eligibility, slugs and implementation flags stay identical.
   assert {k:v for k,v in spell.items()if k not in {'description','paragraphs','rulebook'}}=={k:v for k,v in record.items()if k not in {'description','paragraphs','rulebook'}}
   manifest['entries'][spell['slug']]={'page':book['sourcePage'],'sha256':fingerprint(record)}
   if spell!=record:changed.append(spell['name'])
   updated.append(record);count+=1
  if write:path.write_text(json.dumps(updated,ensure_ascii=False,indent=2)+'\n',encoding='utf-8',newline='\n')
 assert count==85
 manifest_path=catalog/'rulebook-source.json'
 if write:manifest_path.write_text(json.dumps(manifest,ensure_ascii=False,indent=2)+'\n',encoding='utf-8',newline='\n')
 else:
  assert not changed, f"Spell descriptions differ from the PDF: {changed}"
  assert json.loads(manifest_path.read_text(encoding='utf-8'))==manifest
 return {'entries':count,'changed':len(changed),'sourceSha256':source_hash,'mechanicalFieldsChanged':0}

if __name__=='__main__':
 parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('--pdf',required=True,type=Path);parser.add_argument('--catalog',type=Path,default=Path(__file__).resolve().parents[1]/'S3_content/spells');parser.add_argument('--write',action='store_true');args=parser.parse_args()
 print(json.dumps(sync(args.pdf,args.catalog,args.write)))
