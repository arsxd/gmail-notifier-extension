"""Publish only the static manual to the dedicated gh-pages branch."""
from pathlib import Path
import base64
import json
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1] / 'docs'
REPO = 'repos/arsxd/gmail-notifier-extension/'
BRANCH = 'gh-pages'
FILES = ['.nojekyll', 'index.html', 'guide.css', 'guide.js', 'mail.svg', 'privacy.html', 'overview.png', 'accounts.png', 'actions.png', 'codes.png', 'preferences.png', 'welcome.png', 'auto-copy.jpg', 'gmail-notifier-demo.mp4']

def api(path, payload=None, method='POST'):
    cmd = ['gh', 'api', REPO + path if path else REPO.rstrip('/')]
    if payload is not None:
        cmd += ['--method', method, '--input', '-']
    response = subprocess.run(cmd, input=json.dumps(payload) if payload is not None else None,
                              text=True, check=True, stdout=subprocess.PIPE)
    return json.loads(response.stdout)

def publish():
    init = sys.argv[1:] == ['--init']
    if not init and sys.argv[1:]:
        raise SystemExit('Use --init only for the first publication.')
    parent = None if init else api('git/ref/heads/' + BRANCH)['object']['sha']
    files = []
    for name in FILES:
        item = ROOT / name
        if item.is_symlink():
            raise SystemExit('Refusing to publish a symbolic link')
        if item.suffix in {'.png', '.jpg', '.mp4'}:
            encoded = base64.b64encode(item.read_bytes()).decode('ascii')
            blob = api('git/blobs', {'content': encoded, 'encoding': 'base64'})
            files.append(dict(path=name, mode='100644', type='blob', sha=blob['sha']))
        else:
            files.append(dict(path=name, mode='100644', type='blob', content=item.read_text()))
    tree = api('git/trees', {'tree': files})['sha']
    if parent:
        previous = api('git/commits/' + parent)['tree']['sha']
        if previous == tree:
            print('Manual is up to date.')
            return
        existing = api('git/trees/' + previous)['tree']
        if any(item['path'] not in FILES for item in existing):
            raise SystemExit('Unexpected files on gh-pages. Review before updating.')
    commit = api('git/commits', dict(message='Publish Heads Up for Gmail setup guide and privacy policy',
                                    tree=tree, parents=[parent] if parent else []))['sha']
    if init:
        api('git/refs', dict(ref='refs/heads/' + BRANCH, sha=commit))
        # A new gh-pages branch can activate Pages automatically.
        if api('')['has_pages']:
            pages = api('pages')
        else:
            pages = api('pages', {'source':{'branch':BRANCH, 'path':'/'},'build_type':'legacy'})
        print(pages['html_url'])
    else:
        api('git/refs/heads/' + BRANCH, dict(sha=commit,force=False), 'PATCH')
    print(commit)

if __name__ == '__main__':
    publish()
