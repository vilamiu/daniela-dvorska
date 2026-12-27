"""Stamp a new version into index.html so browsers never run stale code (same idea as Cinema).
Run before every commit:  python3 tools/stamp.py"""
import hashlib, json, pathlib, re, time
root = pathlib.Path(__file__).resolve().parent.parent
v = time.strftime('%Y%m%d%H%M%S')
imap = {'imports': {f'./js/{p.name}': f'./js/{p.name}?v={v}' for p in sorted((root / 'js').glob('*.js'))}}
html = (root / 'index.html').read_text()
block = f'<!-- version:start --><script type="importmap">{json.dumps(imap)}</script><!-- version:end -->'
html = re.sub(r'<!-- version:start -->.*?<!-- version:end -->', lambda m: block, html, flags=re.S)
html = re.sub(r'href="css/site\.css(\?v=\d+)?"', f'href="css/site.css?v={v}"', html)
html = re.sub(r'src="js/main\.js(\?v=\d+)?"', f'src="js/main.js?v={v}"', html)
# Pictures carry a mark of their content, so a changed picture is always fetched again and never mixes with an old one.
mark = lambda m: f"{m[1]}?v={hashlib.sha1((root / m[1]).read_bytes()).hexdigest()[:8]}"
html = re.sub(r'(?<=href=")(img/[\w./-]+)(?:\?v=\w+)?(?=")', mark, html)
html = re.sub(r'(?<=src=")(img/[\w./-]+)(?:\?v=\w+)?(?=")', mark, html)
(root / 'index.html').write_text(html)
print('stamped', v)
