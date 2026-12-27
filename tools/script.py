"""Wrap JavaScript text as a compiled panorama script (.vjs_c): RED2 metadata, then the text."""
import struct,zlib
from enc5 import encode
from kv3 import al
def metadata(path,search_path,crc):
    def dependency(name,crc,exists):
        return {'m_RelativeFilename':name,'m_SearchPath':search_path,'m_nFileCRC':crc,'m_bOptional':not exists,'m_bFileExists':exists,'m_bIsGameFile':False}
    def compiler(name,version):
        return {'m_String':name,'m_CompilerIdentifier':'CompileJavaScript','m_nFingerprint':version,'m_nUserData':0}
    return {
        'm_InputDependencies':[dependency(path+'.js',crc,True),dependency(path+'.vjs',0,False)],
        'm_AdditionalInputDependencies':[],
        'm_ArgumentDependencies':[{'m_ParameterName':'___OverrideInputData___','m_ParameterType':'BinaryBlobArg','m_nFingerprint':0,'m_nFingerprintDefault':0}],
        'm_SpecialDependencies':[compiler('JavaScript Compiler Version',4),compiler('Panorama Preprocessor Presence/Version',0)],
        'm_AdditionalRelatedFiles':[],'m_ChildResourceList':[],'m_WeakReferenceList':[],
        'm_SearchableUserData':{'IsChildResource':0},'m_SubassetReferences':None,'m_SubassetDefinitions':None}
def compiled_script(path,text,kv3_head,search_path='qol_bento'):
    """path has no extension; kv3_head is the first 20 bytes of any KV3 v5 block."""
    red2=encode(metadata(path,search_path,zlib.crc32(text)),kv3_head,metadata=True)[0]
    start=48;data=al(start+len(red2),16)
    head=struct.pack('<IHHII',data+len(text),12,4,8,2)+struct.pack('<4sII',b'RED2',start-20,len(red2))+struct.pack('<4sII',b'DATA',data-32,len(text))
    return (head.ljust(start,b'\0')+red2).ljust(data,b'\0')+text
