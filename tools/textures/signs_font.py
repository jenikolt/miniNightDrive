"""Шрифты вывесок: только знаки из signs_table.py, слитые в маленькие ttf. python tools/textures/signs_font.py
Dela Gothic One и M PLUS Rounded 1c — из node_modules проекта; Yuji Syuku, Marck Script, Poiret One, Oswald — из соседних миниатюр (только чтение).
Все шесть — SIL OFL 1.1, тексты лицензий лежат рядом в signs_fonts/. Готовые ttf хранятся в репозитории: соседи для пересборки атласа не нужны."""
import glob
import io
import os
import shutil
from fontTools import subset
from fontTools.merge import Merger
from fontTools.ttLib import TTFont
from signs_table import T

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.join(HERE, '..', '..')
OUT = os.path.join(HERE, 'signs_fonts')
N = lambda p, f: os.path.join(ROOT, p, 'node_modules', '@fontsource', f)
SRC = {  # ключ: (папка пакета, вес)
    'dela': (N('.', 'dela-gothic-one'), 400),
    'm9': (N('.', 'm-plus-rounded-1c'), 800),
    'm5': (N('.', 'm-plus-rounded-1c'), 500),
    'm3': (N('.', 'm-plus-rounded-1c'), 300),
    'brush': (N('../miniHanabiMaker', 'yuji-syuku'), 400),
    'marck': (N('../miniNoirDoc', 'marck-script'), 400),
    'deco': (N('../miniNoirDoc', 'poiret-one'), 400),
    'osw': (N('../miniPhotoLab', 'oswald'), 600),
}
os.makedirs(OUT, exist_ok=True)
text = ''.join(r[3] + r[4] for r in T) + ''.join(map(chr, range(32, 127))) + 'ー・、。国' + '交通安全御守夏の海、帰り道ラジオ深夜二時駐車券入庫階番号みなと駐車場分円よふかし'
for key, (pack, wt) in SRC.items():
    want = {ord(c) for c in text if c != '|'}
    left, parts = set(want), []
    files = glob.glob(os.path.join(pack, 'files', f'*-{wt}-normal.woff2'))
    for f in sorted(files, key=lambda f: ('-latin-' not in f, f)):
        t = TTFont(f)
        hit = left & set(t.getBestCmap())
        if not hit:
            continue
        left -= hit
        o = subset.Options()
        o.layout_features = []
        o.hinting = False
        o.name_IDs = [0, 1, 2, 13, 14]
        o.drop_tables += ['vhea', 'vmtx', 'VORG', 'BASE', 'GSUB', 'GPOS', 'GDEF', 'gasp', 'STAT', 'meta']
        s = subset.Subsetter(o)
        s.populate(unicodes=hit)
        s.subset(t)
        t.flavor = None
        b = io.BytesIO()
        t.save(b)
        b.seek(0)
        parts.append(b)
    p = os.path.join(OUT, key + '.ttf')
    (Merger().merge(parts) if len(parts) > 1 else TTFont(parts[0])).save(p)
    lic = os.path.join(pack, 'LICENSE')
    if os.path.exists(lic):
        shutil.copyfile(lic, os.path.join(OUT, os.path.basename(pack) + '-LICENSE.txt'))
    used = {ord(c) for r in T if r[2] == key for c in r[3] + r[4] if c != '|'}
    print(key, len(parts), 'кусков', os.path.getsize(p) // 1024, 'КБ; нужны и не нашлись:', ''.join(map(chr, sorted(used & left))) or '—')
