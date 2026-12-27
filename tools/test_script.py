"""Checks that generated script containers can be read back. usage: python tools/test_script.py"""
import os,struct,sys,unittest,zlib
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from kv3 import block
from kv5 import R5
from script import compiled_script,metadata
HEAD=b'\x053VK'+bytes(16)
class Script(unittest.TestCase):
    def test_reads_back(self):
        text=b'(function () { "use strict"; })();\n';path='panorama/scripts/example'
        blob=compiled_script(path,text,HEAD)
        self.assertEqual(struct.unpack_from('<I',blob)[0],len(blob))
        _,o,n=block(blob,b'DATA');self.assertEqual(blob[o:o+n],text);self.assertEqual((o%16,o+n),(0,len(blob)))
        _,o,n=block(blob,b'RED2');red2=R5(blob[o:o+n])
        self.assertEqual(red2.root,metadata(path,'qol_bento',zlib.crc32(text)))
        self.assertEqual(red2.H[26],9) # list elements; the compiler counts an empty list as one
if __name__=='__main__':unittest.main()
