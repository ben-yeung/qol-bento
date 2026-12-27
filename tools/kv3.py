"""Minimal KV3 v4 (LZ4) reader that also records where each scalar lives."""
import struct
def lz4(src,n):
    o=bytearray();i=0
    while True:
        t=src[i];i+=1;l=t>>4
        if l==15:
            while True:
                b=src[i];i+=1;l+=b
                if b!=255:break
        o+=src[i:i+l];i+=l
        if len(o)>=n or i>=len(src):break
        off=src[i]|src[i+1]<<8;i+=2;m=t&15
        if m==15:
            while True:
                b=src[i];i+=1;m+=b
                if b!=255:break
        m+=4;st=len(o)-off
        for k in range(m):o.append(o[st+k])
    assert len(o)==n,(len(o),n);return bytes(o)
def block(d,name=b'DATA'):
    bo,bc=struct.unpack_from('<II',d,8)
    for i in range(bc):
        q=8+bo+12*i
        if d[q:q+4]==name:
            o,s=struct.unpack_from('<II',d,q+4);return q,o+q+4,s
def al(x,a):return (x+a-1)//a*a
class R:
    def __init__(s,blk):
        assert blk[:4]==b'\x043VK'
        s.h=blk[:72];c=struct.unpack_from('<IHHIIIIHHIIIIII',blk,20)
        s.comp=c[0];b1,b4,b8,st,_,_,un,cs,nb,bl,b2,_=c[3:]
        assert c[0]==1 and nb==0 and bl==0 and b2==0
        s.b=lz4(blk[72:72+cs],un);b=s.b
        s.p1=0;s.p4=al(b1,4);s.p8=al(s.p4+4*b4,8);e=s.p8+8*b8;s.un=un
        ns=s.i4()[0];s.str=[];p=e
        for _ in range(ns):
            z=b.index(b'\0',p);s.str.append(b[p:z].decode('utf8','replace'));p=z+1
        s.t=p;s.end=e+st;s.loc={}
        s.root=s.val(s.ty(),'')
        assert struct.unpack_from('<I',b,un-4)[0]==0xFFEEDD00,'trailer'
        assert s.p1==b1 and s.p8==e and s.t in(un-4,),(s.p1,b1,s.p8,e,s.t,un)
    def i4(s,f='<i'):
        v=struct.unpack_from(f,s.b,s.p4)[0];s.p4+=4;return v,s.p4-4
    def i8(s,f):
        v=struct.unpack_from(f,s.b,s.p8)[0];s.p8+=8;return v,s.p8-8
    def ty(s):
        tp=s.t;t=s.b[tp];s.t+=1
        if t&0x80:t&=0x3f;s.t+=1
        return t,tp
    def val(s,T,path):
        t,tp=T
        if t==1:return None
        if t==2:v=bool(s.b[s.p1]);o=s.p1;s.p1+=1
        elif t in(22,23):v=s.b[s.p1];o=s.p1;s.p1+=1
        elif t==3:v,o=s.i8('<q')
        elif t==4:v,o=s.i8('<Q')
        elif t==5:v,o=s.i8('<d')
        elif t==6:
            i,o=s.i4();v=s.str[i] if i>=0 else ''
        elif t==11:v,o=s.i4()
        elif t==12:v,o=s.i4('<I')
        elif t==19:v,o=s.i4('<f')
        elif t in(13,14):v=t==13;o=tp
        elif t in(15,16):v=t-15;o=tp
        elif t in(17,18):v=float(t-17);o=tp
        elif t==8:return [s.val(s.ty(),f'{path}[{i}]') for i in range(s.i4()[0])]
        elif t in(10,24):
            if t==10:n=s.i4()[0]
            else:n=s.b[s.p1];s.p1+=1
            T=s.ty();return [s.val(T,f'{path}[{i}]') for i in range(n)]
        elif t==9:
            r={}
            for _ in range(s.i4()[0]):
                k=s.str[s.i4()[0]];r[k]=s.val(s.ty(),f'{path}.{k}')
            return r
        else:raise ValueError(f'type {t} at {path}')
        s.loc[path]=(t,o);return v
