#!/usr/bin/env python3
"""Extract factual star-name correspondences from Hong Kong Space Museum.
Inputs: downloaded official glossary HTML and HYG v4.1 CSV; no web prose is copied.
"""
from pathlib import Path
import csv,json,re,argparse
from html.parser import HTMLParser
class Tables(HTMLParser):
 def __init__(self):super().__init__();self.rows=[];self.row=None;self.cell=None
 def handle_starttag(self,t,a):
  if t=='tr':self.row=[]
  if t=='td':self.cell=''
 def handle_data(self,d):
  if self.cell is not None:self.cell+=d
 def handle_endtag(self,t):
  if t=='td' and self.cell is not None:
   if self.row is not None:self.row.append(re.sub(r'\s+',' ',self.cell).strip())
   self.cell=None
  if t=='tr' and self.row is not None:
   if len(self.row)>=6:self.rows.append(self.row)
   self.row=None

def main():
 ap=argparse.ArgumentParser();ap.add_argument('source',type=Path);a=ap.parse_args();p=Tables();p.feed((a.source/'hk-star-names.html').read_text())
 def key(x):return re.sub(r"[^a-z0-9]",'',x.lower())
 look={}
 for row in p.rows:
  look.setdefault(key(row[0]),[]).append(row)
 raw={r['id']:r for r in csv.DictReader((a.source/'hyg-v41.csv').open())}
 root=Path(__file__).resolve().parent;catalog=json.loads((root/'atlas-catalog.js').read_text().split('=',1)[1].strip().rstrip(';'));aliases={};unmatched=[]
 preferred={'Polaris':'北极星','Vega':'织女星','Altair':'牛郎星','Alkaid':'摇光','Alioth':'玉衡','Dubhe':'天枢','Merak':'天璇','Phecda':'天玑','Megrez':'天权','Mizar':'开阳'}
 for s in catalog['stars']:
  if not s['named']:continue
  r=raw.get(s['id'].replace('hyg-',''),{});name=r.get('proper') or s['alias'] or s['name'];rows=look.get(key(name),[])
  matches=[x for x in rows if x[2].lower()==r.get('con','').lower()]
  if not matches:matches=rows if len(rows)==1 else []
  if not matches:
   greek={'Alp':'a','Bet':'b','Gam':'g','Del':'d','Eps':'e','Zet':'x','Eta':'h','The':'q','Iot':'i','Kap':'k','Lam':'l','Mu':'m','Nu':'n','Xi':'x','Omi':'o','Pi':'p','Rho':'r','Sig':'s','Tau':'t','Ups':'u','Phi':'f','Chi':'c','Psi':'y','Ome':'w'}
   des=re.search(r'([A-Z][a-z]{1,2})([0-9]*)\s+[A-Za-z]{3}',r.get('bf',''))
   if des and des[1] in greek:
    candidates=[x for x in p.rows if x[1]==greek[des[1]]+des[2] and x[2].lower()==r.get('con','').lower() and re.fullmatch(r'[+-]?[0-9.]+',x[4]) and abs(float(x[4])-s['mag'])<.24]
    if len(set(x[3] for x in candidates))==1:matches=candidates
  if matches:
   best=sorted(matches,key=lambda x:('*'not in x[0],abs(float(x[4].replace('v','').strip())-s['mag']) if re.fullmatch(r'[+-]?[0-9.]+',x[4]) else 9))[0]
   zh=preferred.get(name,best[3].split('，')[0].split('、')[0]);zh=re.sub('（[^）]*）','',zh)
   aliases[name]=zh
  elif not re.search('[\u4e00-\u9fff]',s['name']):unmatched.append(name)
 (root/'atlas-names.js').write_text('// Chinese common names: Hong Kong Space Museum factual glossary. See assets/atlas/ATTRIBUTION.md.\nexport const STAR_ZH = '+json.dumps(aliases,ensure_ascii=False,separators=(',',':'))+';\nexport const chineseStarName=s=>STAR_ZH[s.alias]||STAR_ZH[s.name]||s.name;\n')
 print('Factual name aliases',len(aliases),'Unmatched retained catalogue identifiers',len(unmatched),unmatched[:30])
if __name__=='__main__':main()
