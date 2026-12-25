"""Builds the public site: python3 build-site.py OUT_DIR SUPABASE_URL PUBLISHABLE_KEY"""
import json, re, shutil, sys
from pathlib import Path
src = Path(__file__).resolve().parent.parent
out, url, key = Path(sys.argv[1]), sys.argv[2], sys.argv[3]
if key.startswith('sb_secret_') or not url.startswith('https://'):
    sys.exit('Need an https project URL and the PUBLISHABLE key, never the secret one')
out.mkdir(parents=True)
for f in ['style.css', 'data.js', 'en.js', 'backend.js', 'app.js']:
    shutil.copyfile(src / f, out / f)
shutil.copytree(src / 'img', out / 'img', copy_function=shutil.copyfile)
shutil.copyfile(src / 'logo/logo-light.svg', out / 'logo.svg')
(out / 'config.js').write_text(f'const CONFIG = {json.dumps({"url": url, "key": key})};\n')
h = (src / 'index.html').read_text()
h, a = re.subn(r'<meta name="claude:search"[^>]*>', '<meta name="description" content="All in One: سوق واحد فيه كل الأقسام. اشتري وبيع بسهولة.">\n<link rel="icon" type="image/svg+xml" href="logo.svg">', h)
h, b = re.subn(r'<script type="module">const h=self\.claude\?\.hot.*?</script>\n?', '', h, flags=re.S)
if (a, b) != (1, 1): sys.exit(f'index.html changed, check the replacements {a, b}')
(out / 'index.html').write_text(h)
(out / '_headers').write_text('/*\n  X-Content-Type-Options: nosniff\n  X-Frame-Options: DENY\n  Referrer-Policy: strict-origin-when-cross-origin\n')
