"""KV3 v5 writer for the subset of types used by panorama layouts and resource metadata.
metadata=True picks the types the game's compiler uses in RED2 blocks: unsigned
integers, and zero, true, false and null stored as a type without data."""
import struct
from kv3 import al
def lits(raw):
    L=len(raw)
    if L<15:return bytes([L<<4])+raw
    L-=15;return b'\xf0'+b'\xff'*(L//255)+bytes([L%255])+raw
def encode(root,head20,metadata=False):
    strs={};order=[];ol=[];d1=bytearray();d4=[];a4=[];ty=bytearray();c=dict(o=0,a=0,a2=0,m=0,e=0)
    def sid(s):
        if s=='':return -1
        if s not in strs:strs[s]=len(order);order.append(s)
        return strs[s]
    def T(v):
        if metadata:
            if v is None:return 1
            if isinstance(v,bool):return 13 if v else 14
            if isinstance(v,int):return 12 if v else 15
        elif v is None or isinstance(v,bool):raise TypeError(v)
        return {dict:9,str:6,int:11}[type(v)] if not isinstance(v,list) else 8 if not v else 25 if isinstance(v[0],int) else 24
    def body(v,t):
        if t==9:
            c['o']+=1;c['m']+=len(v);ol.append(len(v))
            for k,x in v.items():
                d4.append(sid(k));tx=T(x);ty.append(tx);body(x,tx)
        elif t==6:d4.append(sid(v))
        elif t==11:d4.append(v)
        elif t==12:d4.append(v-(1<<32) if v>>31 else v)
        elif t in(1,13,14,15):pass
        elif t==25:
            c['a']+=1;d1.append(len(v));ty.append(11);a4.extend(v)
        elif t==24:
            c['a']+=1;c['a2']+=1;c['e']+=max(1,len(v));d1.append(len(v));ty.append(9)
            for x in v:assert isinstance(x,dict);body(x,9)
        elif t==8:
            c['a']+=1;c['a2']+=1;c['e']+=max(1,len(v));d4.append(len(v))
            for x in v:ty.append(T(x));body(x,T(x))
    ty.append(9);body(root,9)
    sb=b''.join(s.encode()+b'\0' for s in order)
    A=sb.ljust(al(len(sb),4),b'\0')+struct.pack(f'<{len(a4)+1}i',len(order),*a4)
    B=struct.pack(f'<{len(ol)}i',*ol)+bytes(d1)
    B=B.ljust(al(len(B),4),b'\0')+struct.pack(f'<{len(d4)}i',*d4)
    B+=bytes(ty)+struct.pack('<I',0xFFEEDD00)
    ca,cb=lits(A),lits(B)
    H=struct.pack('<IHHIIIIHHIIIIII12I',1,0,16384,len(sb),len(a4)+1,0,len(ty),c['o'],c['a'],len(A)+len(B),len(ca)+len(cb),0,0,0,0,
      len(A),len(ca),len(B),len(cb),len(d1),0,len(d4),0,c['m']+1,c['o'],c['a2'],c['e'])
    return head20+H+ca+cb,A,B
