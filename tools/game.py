"""Read one file out of the game's own package."""
import os,zlib
from vpk import read_vpk
def from_game(citadel,path):
    p=os.path.join(citadel,'pak01_dir.vpk');_,h,t,_,ents=read_vpk(p)
    f,crc,pre,arc,off,ln=next(e for e in ents if e[0]==path)
    emb=arc==0x7fff
    with open(p if emb else p.replace('_dir.vpk',f'_{arc:03}.vpk'),'rb') as fh:
        fh.seek(off+(h+t if emb else 0));d=pre+fh.read(ln)
    assert zlib.crc32(d)==crc;return d
