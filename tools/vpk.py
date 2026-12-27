"""Read-only VPK lister. usage: vpkls.py file.vpk [substring]"""
import struct
import sys
from collections import Counter


def read_vpk(path):
    with open(path, "rb") as f:
        sig, ver, tree = struct.unpack("<III", f.read(12))
        assert sig == 0x55AA1234, "not a VPK"
        extra = struct.unpack("<IIII", f.read(16)) if ver == 2 else None
        hdr = 28 if ver == 2 else 12
        data = f.read(tree)
    pos = 0

    def s():
        nonlocal pos
        e = data.index(b"\0", pos)
        r = data[pos:e].decode("utf-8", "replace")
        pos = e + 1
        return r

    out = []
    while ext := s():
        while folder := s():
            while name := s():
                crc, pre, arc, off, ln, term = struct.unpack_from("<IHHIIH", data, pos)
                pos += 18
                preload = data[pos:pos + pre]
                pos += pre
                full = (folder + "/" if folder != " " else "") + name + "." + ext
                out.append((full, crc, preload, arc, off, ln))
    return ver, hdr, tree, extra, out


if __name__ == "__main__":
    ver, hdr, tree, extra, ents = read_vpk(sys.argv[1])
    print("version", ver, "tree", tree, "sections", extra, "files", len(ents))
    print("archives", Counter(e[3] for e in ents))
    print(Counter(e[0].rsplit(".", 1)[-1] for e in ents))
    sub = sys.argv[2] if len(sys.argv) > 2 else ""
    for e in sorted(ents):
        if sub in e[0]:
            print(f"{e[5] + len(e[2]):>10} {e[0]}")
