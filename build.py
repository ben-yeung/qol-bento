"""Build qol_bento_dir.vpk from the CURRENT game files.
usage: python -I build.py <citadel folder> <output.vpk> [--settings CODE]
       python -I build.py --bundle <output.js> [--settings CODE]     only join the scripts
Re-run after a game update that changes the minimap layout.
Run update_counters.py first when items or heroes changed."""
import hashlib,os,re,struct,sys,zlib
HERE=os.path.dirname(os.path.abspath(__file__));sys.path.insert(0,os.path.join(HERE,'tools'))
from game import from_game
from kv3 import block
from kv5 import R5
from enc5 import encode
from script import compiled_script
args=sys.argv[1:];code=''
if '--settings' in args:
    i=args.index('--settings');code=args[i+1];del args[i:i+2]
def bundle():
    text=''.join(open(os.path.join(HERE,'src',n+'.js'),encoding='ascii').read()+'\n' for n in('core','hud','storage','minimap_health_bars','counter_data','shop_counters','window','reminders','main'))
    if code:
        if not re.fullmatch(r'QB1(;[A-Za-z0-9.]+=[A-Za-z0-9#.]+)*',code):sys.exit('not a QoL Bento settings code')
        slot='BAKED_SETTINGS = ""';assert text.count(slot)==1;text=text.replace(slot,f'BAKED_SETTINGS = "{code}"')
    return('(function () {\n"use strict";\n\n'+text+'})();\n').encode('ascii')
if args[0]=='--bundle':
    open(args[1],'wb').write(bundle());sys.exit()
citadel,out=args
LAYOUT='panorama/layout/hud_minimap.vxml_c';SCRIPT='panorama/scripts/qol_bento.vjs_c'
def swap_last(d,name,new):
    q,o,s=block(d,name);assert o+s==len(d),'block must be last'
    r=bytearray(d[:o]+new);struct.pack_into('<I',r,q+8,len(new));struct.pack_into('<I',r,0,len(r));return bytes(r)
# layout: the game's own file plus one script include
d=from_game(citadel,LAYOUT);_,o,s=block(d,b'LaCo');lb=d[o:o+s];r=R5(lb)
_,A,B=encode(r.root,lb[:20]);assert (A,B)==(r.a.b,r.m.b),'encoder no longer matches the game format'
kids=r.root['m_AST']['m_pRoot']['vecChildren']
assert kids[0]['eType']=='STYLES' and all(k['eType']!='SCRIPTS' for k in kids)
kids.insert(1,{'eType':'SCRIPTS','vecChildren':[{'eType':'INCLUDE','child':{'eType':'REFERENCE_COMPILED','name':SCRIPT},'sourceLineColumn':[6,4]}],'sourceLineColumn':[5,3]})
layout=swap_last(d,b'LaCo',encode(r.root,lb[:20])[0])
# script: plain text inside a compiled-resource wrapper
script=compiled_script(SCRIPT.removesuffix('.vjs_c'),bundle(),lb[:20])
# icons: SVG text behind its CRC32, inside the wrapper of one of the game's icons
icon=from_game(citadel,'panorama/images/icons/icon_gear.vsvg_c')
def svg(name):
    text=open(os.path.join(HERE,'images',name+'.svg'),'rb').read().replace(b'\r\n',b'\n')
    return swap_last(icon,b'DATA',struct.pack('<IH',zlib.crc32(text),0)+text)
_,o,n=block(icon,b'DATA');assert icon[o:o+6]==struct.pack('<IH',zlib.crc32(icon[o+6:o+n]),0),'icon format changed'
files={LAYOUT:layout,SCRIPT:script}
files.update({f'panorama/images/qol_bento/{n}.vsvg_c':svg(n) for n in('bento','chevron','import','export','close','bento_mono','trash')})
tree=b'';data=b'';index={}
for path,blob in files.items():
    folder,name=path.rsplit('/',1);name,ext=name.rsplit('.',1);index.setdefault(ext,{}).setdefault(folder,[]).append((name,blob))
for ext,folders in index.items():
    tree+=ext.encode()+b'\0'
    for folder,entries in folders.items():
        tree+=folder.encode()+b'\0'
        for name,blob in entries:
            tree+=name.encode()+b'\0'+struct.pack('<IHHIIH',zlib.crc32(blob),0,0x7fff,len(data),len(blob),0xffff);data+=blob
        tree+=b'\0'
    tree+=b'\0'
tree+=b'\0';md=lambda x:hashlib.md5(x).digest()
v=struct.pack('<7I',0x55AA1234,2,len(tree),len(data),0,48,0)+tree+data+md(tree)+md(b'');v+=md(v)
open(out,'wb').write(v);print('built',out,len(v))
