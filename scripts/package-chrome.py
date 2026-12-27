"""Create a store upload ZIP using an allowlist of runtime files."""
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED
import json
from hashlib import sha256

# Chrome assigns unpacked IDs from the absolute directory. Never replace the
# client in the source tree used by the already connected developer profile.
STORE_CLIENT = "1044608544435-qoqncoj8vp65otn0s2nht8j4ia5s1fuf.apps.googleusercontent.com"
LOCAL_CLIENTS = {
    "mmmolomldacmhaggpjdoogcgnapejchh": "647707492118-jvr8uccqk3qu6kuq7punv86bc96pgu0o.apps.googleusercontent.com"
}

root = Path(__file__).resolve().parents[1]
manifest = json.loads((root / 'manifest.json').read_text())
files = {'manifest.json', manifest['background']['service_worker'], manifest['options_page'],
         manifest['action']['default_popup'], *manifest['icons'].values(),
         'offscreen/offscreen.html', 'offscreen/offscreen.js', 'setup/setup.js',
         'setup/setup.css', 'icons/mail.svg', 'popup/popup.css', 'popup/popup.js'}
for script in manifest['content_scripts']:
    files.update(script['js'])
files.update('lib/' + file.name for file in (root / 'lib').glob('*.js'))
for file in files:
    if not (root / file).is_file() or not (root / file).resolve().is_relative_to(root):
        raise SystemExit('Invalid package file ' + file)
archive = root / ('gmail-notifier-' + manifest['version'] + '.zip')
with ZipFile(archive, 'w', ZIP_DEFLATED) as output:
    for file in sorted(files):
        if file == 'manifest.json':
            manifest['oauth2']['client_id'] = STORE_CLIENT
            output.writestr(file, json.dumps(manifest, ensure_ascii=False, indent=2) + '\n')
        else:
            output.write(root / file, file)
with ZipFile(archive) as check:
    assert check.testzip() is None and set(check.namelist()) == files
print(archive)

# The local build differs only in the registered OAuth client.
dist = root / 'dist'
target = dist / 'chrome'
if dist.is_symlink() or target.is_symlink():
    raise SystemExit('Refusing to write through a symlink')
dist.mkdir(exist_ok=True)
from tempfile import TemporaryDirectory
with TemporaryDirectory(dir=dist) as temp:
    stage = Path(temp) / 'chrome'
    with ZipFile(archive) as package:
        package.extractall(stage)
    local_id = ''.join(chr(97 + int(c,16)) for c in sha256(str(target.resolve()).encode()).hexdigest()[:32])
    if local_id in LOCAL_CLIENTS:
        manifest['oauth2']['client_id'] = LOCAL_CLIENTS[local_id]
        (stage/'manifest.json').write_text(json.dumps(manifest,ensure_ascii=False,indent=2) + '\n')
    else:
        print('Optional Gmail authorization requires a Chrome client registered for this unpacked ID.')
    if target.exists():
        if not (target / 'manifest.json').is_file():
            raise SystemExit('Unexpected dist/chrome folder')
        previous = Path(temp) / 'previous'
        target.rename(previous)
        try:
            stage.rename(target)
        except OSError:
            previous.rename(target)
            raise
    else:
        stage.rename(target)
print(target)
