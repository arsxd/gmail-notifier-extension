"""Create a store upload ZIP using an allowlist of runtime files."""
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED
import json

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
        output.write(root / file, file)
with ZipFile(archive) as check:
    assert check.testzip() is None and set(check.namelist()) == files
print(archive)

# Keep the unpacked build identical to the store package.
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
