"""Builds the public site.
Trial:  python3 build-site.py OUT_DIR
Live:   python3 build-site.py OUT_DIR SUPABASE_URL PUBLISHABLE_KEY"""
import hashlib, json, re, shutil, sys
from pathlib import Path
src = Path(__file__).resolve().parent.parent
out = Path(sys.argv[1])
url, key = (sys.argv[2:4] if len(sys.argv) > 3 else ('', ''))
if url and (key.startswith('sb_secret_') or not url.startswith('https://')):
    sys.exit('Need an https project URL and the PUBLISHABLE key, never the secret one')
out.mkdir(parents=True, exist_ok=True)
for f in ['style.css', 'data.js', 'en.js', 'backend.js', 'app.js', 'config.js']:
    shutil.copyfile(src / f, out / f)
for d in ['img', 'shots', 'icons', 'logo']:
    shutil.rmtree(out / d, ignore_errors=True); (out / d).mkdir()
    for f in (src / d).iterdir():
        if d != 'logo' or re.match(r'logo-(light|dark)\.', f.name): shutil.copyfile(f, out / d / f.name)
if url:
    (out / 'config.js').write_text(f'const CONFIG = {json.dumps({"url": url, "key": key})};\n')
h = (src / 'index.html').read_text()
head = '''<meta name="description" content="All in One: سوق واحد فيه كل الأقسام.">
<link rel="icon" type="image/svg+xml" href="logo/logo-light.svg">
<link rel="apple-touch-icon" href="icons/apple-touch-icon.png">
<link rel="manifest" href="manifest.webmanifest">
<meta name="theme-color" content="#ffcb1f">'''
h, a = re.subn(r'<meta name="claude:search"[^>]*>', lambda _: head, h)
h, b = re.subn(r'<script type="module">const h=self\.claude\?\.hot.*?</script>\n?', '', h, flags=re.S)
if (a, b) != (1, 1): sys.exit(f'index.html changed, check the replacements {a, b}')
(out / 'index.html').write_text(h)
icon = lambda n, s, p: {'src': f'icons/{n}.png', 'sizes': f'{s}x{s}', 'type': 'image/png', 'purpose': p}
(out / 'manifest.webmanifest').write_text(json.dumps({
    'name': 'All in One', 'short_name': 'All in One', 'description': 'سوق واحد فيه كل الأقسام', 'lang': 'ar', 'dir': 'rtl',
    'start_url': './', 'scope': './', 'display': 'standalone', 'background_color': '#ffcb1f', 'theme_color': '#ffcb1f',
    'icons': [icon('icon-192', 192, 'any'), icon('icon-512', 512, 'any'), icon('maskable-512', 512, 'maskable')]}, ensure_ascii=False, indent=2))
core = ['index.html', 'style.css', 'data.js', 'en.js', 'config.js', 'backend.js', 'app.js', 'manifest.webmanifest']
files = core + sorted(f'{d}/{f.name}' for d in ['img', 'icons'] for f in (out / d).iterdir())
shots = sorted(f'shots/{f.name}' for f in (out / 'shots').iterdir())   # بتتحفظ لما تتفتح، مش مع التثبيت
version = hashlib.sha256(b''.join((out / f).read_bytes() for f in files + shots)).hexdigest()[:10]
(out / 'sw.js').write_text((src / 'backend/sw.js').read_text().replace('__VERSION__', version).replace('__FILES__', json.dumps(['./'] + files[1:])))
