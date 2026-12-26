"""Lists the texts of the site that have no Slovak yet, and Slovak texts nothing uses any more.  python3 tools/slovak.py"""
import html, json, pathlib, re, subprocess
root = pathlib.Path(__file__).resolve().parent.parent
S = r"'((?:[^'\\]|\\.)*)'"
used = [html.unescape(x) for x in re.findall(r'data-en="([^"]*)"', (root / 'index.html').read_text())]
bare = []
for p in sorted((root / 'js').glob('*.js')):
    s = p.read_text()
    if p.name == 'sk.js': continue
    used += [m[1].replace("\\'", "'") for m in re.findall(r"\bt(?:\.bind\(null, |\()" + S + ', ' + S + r'\)', s)]
    bare += [f'{p.name}: {m[:90]}' for m in re.findall(r'\bt\((`[^`]*`, `[^`]*`)\)', s)]
used = list(dict.fromkeys(used))
have = json.loads(subprocess.check_output(['node', '--input-type=module', '-e', f"import {{SK}} from '{root}/js/sk.js';console.log(JSON.stringify(SK))"])) if (root / 'js/sk.js').exists() else {}
print(f'{len(used)} texts, {len(have)} in Slovak')
for x in used:
    if x not in have: print('MISSING', x)
for x in have:
    if x not in used: print('UNUSED ', x)
for x in bare: print('NO SLOVAK ARGUMENT', x)
