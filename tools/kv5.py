"""KV3 v5 (LZ4 or Zstandard) reader."""
import struct
def zstd(b,n):
    """Uses the libzstd that ships with Git for Windows."""
    import ctypes,os,shutil
    git=shutil.which('git') or '';root=os.path.dirname(os.path.dirname(git))
    for r in(root,os.path.dirname(root),r'C:\Program Files\Git'):
        p=os.path.join(r,'mingw64','bin','libzstd.dll')
        if os.path.exists(p):break
    else:raise SystemExit('libzstd.dll not found: install Git for Windows')
    f=ctypes.CDLL(p).ZSTD_decompress;f.restype=ctypes.c_size_t;f.argtypes=[ctypes.c_char_p,ctypes.c_size_t]*2
    out=ctypes.create_string_buffer(n);assert f(out,n,b,len(b))==n;return out.raw
from kv3 import lz4,al
class S:pass
class R5:
    def __init__(s,blk):
        assert blk[:4]==b'\x053VK',blk[:4]
        H=struct.unpack_from('<IHHIIIIHHIIIIII12I',blk,20);s.H=H
        comp,_,_,b1,b4,b8,nt,no,na,un,cs,nb,bl,b2,_,u1,c1,u2,c2,d1,d2,d4,d8,k13,o2,a2,k16=H
        assert nb==0 and bl==0,('blobs',nb,bl)
        A=blk[120:120+c1];B=blk[120+c1:120+c1+c2]
        A,B=(lz4(A,u1),lz4(B,u2)) if comp==1 else (zstd(A,u1),zstd(B,u2)) if comp==2 else (A,B)
        def lay(b,p,n1,n2,n4,n8):
            x=S();x.b=b;x.p1=p;p+=n1
            if n2:p=al(p,2)
            x.p2=p;p+=2*n2
            if n4:p=al(p,4)
            x.p4=p;p+=4*n4
            if n8:p=al(p,8)
            x.p8=p;p+=8*n8;x.e=p;return x
        s.a=lay(A,0,b1,b2,b4,b8);s.m=lay(B,o2*4,d1,d2,d4,d8);s.ol=0
        n=s.g(s.a,'p4','<i');s.str=[]
        for _ in range(n):
            z=A.index(b'\0',s.a.p1);s.str.append(A[s.a.p1:z].decode());s.a.p1=z+1
        s.t=s.m.e;te=s.t+nt;s.flags=set();s.types=set()
        s.root=s.val(s.ty());assert s.t==te,(s.t,te)
        assert struct.unpack_from('<I',B,te)[0]==0xFFEEDD00
    def g(s,x,w,f):
        o=getattr(x,w);v=struct.unpack_from(f,x.b,o)[0];setattr(x,w,o+struct.calcsize(f));return v
    def ty(s):
        t=s.m.b[s.t];s.t+=1;fl=0
        if t&0x80:t&=0x3f;fl=s.m.b[s.t];s.t+=1;s.flags.add((t,fl))
        s.types.add(t);return t,fl
    def st(s):
        i=s.g(s.m,'p4','<i');return s.str[i] if i>=0 else ''
    def val(s,T,x=None):
        t,fl=T;x=x or s.m
        if t==1:return None
        if t==2:return bool(s.g(x,'p1','<B'))
        if t==22:return s.g(x,'p1','<b')
        if t==23:return s.g(x,'p1','<B')
        if t==20:return s.g(x,'p2','<h')
        if t==21:return s.g(x,'p2','<H')
        if t==3:return s.g(x,'p8','<q')
        if t==4:return s.g(x,'p8','<Q')
        if t==5:return s.g(x,'p8','<d')
        if t==6:
            i=s.g(x,'p4','<i');return s.str[i] if i>=0 else ''
        if t==11:return s.g(x,'p4','<i')
        if t==12:return s.g(x,'p4','<I')
        if t==19:return s.g(x,'p4','<f')
        if t in(13,14):return t==13
        if t in(15,16):return t-15
        if t in(17,18):return float(t-17)
        if t==8:return [s.val(s.ty()) for _ in range(s.g(s.m,'p4','<i'))]
        if t==10:
            n=s.g(s.m,'p4','<i');T=s.ty();return [s.val(T) for _ in range(n)]
        if t in(24,25):
            n=s.g(s.m,'p1','<B');T=s.ty();return [s.val(T,s.a if t==25 else None) for _ in range(n)]
        if t==9:
            n=struct.unpack_from('<i',s.m.b,s.ol)[0];s.ol+=4;r={}
            for _ in range(n):
                k=s.st();r[k]=s.val(s.ty())
            return r
        raise ValueError(t)
