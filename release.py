"""Build the mod and put it on GitHub as a draft release.
usage: python release.py v5 [citadel folder]
The version must match VERSION in src/core.js. Without a folder, Deadlock is looked up
through Steam. Only you can see the draft until you publish it on GitHub.
Needs Node, and the GitHub CLI (gh) signed in."""
import hashlib,os,re,shutil,subprocess,sys
from pathlib import Path
HERE=Path(__file__).resolve().parent
OUT=HERE/'dist';VPK=OUT/'qol_bento_dir.vpk';SUM=OUT/'qol_bento_dir.vpk.sha256';NOTES=OUT/'notes.md'
DEADLOCK='1422450'
REPO='https://github.com/ben-yeung/qol-bento'

def run(*command):
    done=subprocess.run(command,cwd=HERE,capture_output=True,text=True,encoding='utf-8')
    if done.returncode:sys.exit(f'{" ".join(map(str,command))} failed:\n{done.stdout}{done.stderr}')
    return done.stdout.strip()

def find_citadel():
    import winreg
    with winreg.OpenKey(winreg.HKEY_CURRENT_USER,r'Software\Valve\Steam') as key:steam=winreg.QueryValueEx(key,'SteamPath')[0]
    libraries=re.findall(r'"path"\s+"([^"]+)"',(Path(steam)/'steamapps/libraryfolders.vdf').read_text('utf-8'))
    for library in libraries:
        steamapps=Path(library.replace('\\\\','\\'))/'steamapps'
        citadel=steamapps/'common/Deadlock/game/citadel'
        if (steamapps/f'appmanifest_{DEADLOCK}.acf').exists() and citadel.is_dir():return citadel
    sys.exit('Deadlock was not found; add its game\\citadel folder to the command')

def check(version):
    if not re.fullmatch(r'v\d+(\.\d+)*',version):sys.exit('the version should look like v5 or v5.1')
    in_mod=re.search(r'VERSION = "([^"]+)"',(HERE/'src/core.js').read_text('ascii'))[1]
    if in_mod!=version:sys.exit(f'src/core.js says {in_mod}, not {version}')
    if run('git','status','--porcelain','--untracked-files=no'):sys.exit('there are uncommitted changes')
    run('git','fetch','--quiet','--tags','origin')
    commit=run('git','rev-parse','HEAD')
    if commit!=run('git','rev-parse','origin/main'):sys.exit('this is not the same commit as main on GitHub')
    releases=run('gh','release','list','--limit','1000','--json','tagName','--jq','.[].tagName').split()
    if version in releases:sys.exit(f'{version} already exists on GitHub; delete that draft first, or raise the version')
    return commit,releases

def test():
    tests=[[shutil.which('node') or 'node','--test','test.js'],[sys.executable,'tools/test_script.py']]
    running=[(command,subprocess.Popen(command,cwd=HERE,stdout=subprocess.PIPE,stderr=subprocess.STDOUT,text=True,encoding='utf-8')) for command in tests]
    results=[(command,process.communicate()[0],process.returncode) for command,process in running]
    for command,output,failed in results:
        if failed:sys.exit(f'{" ".join(command)} failed:\n{output}')

def notes(version,citadel,digest,releases):
    readme=(HERE/'README.md').read_text('utf-8')
    section=lambda title:re.search(rf'^## {title}\n+(.*?)\n+(?=## )',readme,re.M|re.S)[1]
    tags=[tag for tag in run('git','tag','--merged','HEAD','--sort=-v:refname').split() if tag in releases]
    if tags:changes='## Changes\n\n'+run('git','log','--no-merges','--reverse','--format=- %s',tags[0]+'..HEAD')
    else:changes='## Features\n\n'+section('Features')
    game=re.search(r'^ClientVersion=(\S+)',(citadel/'steam.inf').read_text('utf-8'),re.M)
    return f'''{changes}

## Install

Download `qol_bento_dir.vpk` below, close Deadlock, and add the file with a Deadlock mod manager.
To install it by hand, see the [readme]({REPO}#install).

Built for Deadlock version {game[1] if game else 'unknown'}.
If the minimap breaks after a game update, remove the mod until there is a new release.

SHA-256: `{digest}`

Licensed under the [Apache License 2.0]({REPO}/blob/{version}/LICENSE), with credits in the [NOTICE]({REPO}/blob/{version}/NOTICE).
'''

def main():
    if len(sys.argv) not in(2,3):sys.exit(__doc__)
    version=sys.argv[1];commit,releases=check(version)
    citadel=Path(sys.argv[2]) if len(sys.argv)==3 else find_citadel()
    print('testing');test()
    OUT.mkdir(exist_ok=True)
    print(run(sys.executable,'-I','build.py',citadel,VPK))
    digest=hashlib.sha256(VPK.read_bytes()).hexdigest()
    SUM.write_text(f'{digest}  {VPK.name}\n','ascii',newline='\n')
    NOTES.write_text(notes(version,citadel,digest,releases),'utf-8',newline='\n')
    print(run('gh','release','create',version,VPK,SUM,'--draft','--target',commit,'--title',f'QoL Bento {version}','--notes-file',NOTES))
    print('Draft created. Test dist/qol_bento_dir.vpk in the game, then publish it on GitHub.')

if __name__=='__main__':main()
