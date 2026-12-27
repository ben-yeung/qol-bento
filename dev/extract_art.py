"""Copy the game art used by the previews into dev/art, for dev/preview.html only.
usage: python dev/extract_art.py <citadel folder>   (needs Pillow)
The mod itself uses the images already in the game. dev/art is not committed."""
import io,json,os,re,struct,sys
from PIL import Image
HERE=os.path.dirname(os.path.abspath(__file__));ROOT=os.path.dirname(HERE);sys.path.insert(0,os.path.join(ROOT,'tools'))
from game import from_game
from kv3 import block
source=open(os.path.join(ROOT,'src','counter_data.js')).read()+open(os.path.join(ROOT,'src','shop_counters.js')).read()
icons=[hero['icon'] for hero in json.loads(re.search(r'HEROES = (\[.*?\]);',source,re.S)[1])]
paths=[f'heroes/{h}_mm' for h in icons]+sorted(set(re.findall(r'"((?:items|shop)/[a-z0-9_/]+)"',source)))
for path in paths:
    d=from_game(sys.argv[1],f'panorama/images/{path}_psd.vtex_c');_,o,_=block(d,b'DATA')
    w,h,_,fmt,_=struct.unpack_from('<HHHBB',d,o+20)
    if fmt==28:im=Image.frombytes('RGBA',(w,h),d[-w*h*4:],'raw','BGRA')
    elif fmt==2:
        W,H=(w+3)//4*4,(h+3)//4*4;head=struct.pack('<4s7I44x2I4s5I5I',b'DDS ',124,0x1007,H,W,W*H,0,0,32,4,b'DXT5',0,0,0,0,0,0x1000,0,0,0,0)
        im=Image.open(io.BytesIO(head+d[-W*H:])).crop((0,0,w,h))
        if b'YCoCg' in d:
            px=[]
            for r,g,b,y in im.getdata():
                s=(b>>3)+1;co=(r-128)/s;cg=(g-128)/s
                px.append(tuple(max(0,min(255,round(v))) for v in(y+co-cg,y+cg,y-co-cg))+(255,))
            im.putdata(px)
    else:raise SystemExit(f'{path}: texture format {fmt} is not supported')
    out=os.path.join(HERE,'art',path+'.png');os.makedirs(os.path.dirname(out),exist_ok=True);im.save(out)
print(len(paths),'images')
