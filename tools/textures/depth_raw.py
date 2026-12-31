# Сырая глубина (обратная, относительная) картинок лавок и комнат: Depth Anything V2 Small, лицензия Apache-2.0.
# Веса в репозитории не лежат: https://huggingface.co/onnx-community/depth-anything-v2-small, файл onnx/model.onnx.
# python tools/textures/depth_raw.py путь/model.onnx [shops-a rooms …] → src/<имя>-d.png, 16 бит. Дальше tools/textures/rooms.py.
import sys
import numpy as np
import onnxruntime as ort
from PIL import Image
from rooms_table import SRC, SHEETS, crop

s = ort.InferenceSession(sys.argv[1], providers=['CPUExecutionProvider'])
M, D = np.array([.485, .456, .406]), np.array([.229, .224, .225])
only = sys.argv[2:]


def run(im):
    w, h = im.size
    k = 770 / min(w, h)
    W, H = round(w * k / 14) * 14, round(h * k / 14) * 14
    a = (np.asarray(im.resize((W, H), 3), np.float32) / 255 - M) / D
    f = lambda a: s.run(None, {s.get_inputs()[0].name: a.transpose(2, 0, 1)[None].astype(np.float32)})[0].squeeze()
    d = (f(a) + f(a[:, ::-1])[:, ::-1]) / 2  # среднее с зеркальным: меньше перекоса
    return np.asarray(Image.fromarray(d.astype(np.float32)).resize((w, h), 2))


for name, (C, R) in SHEETS.items():
    if only and name not in only:
        continue
    im = Image.open(SRC / f'{name}.webp').convert('RGB')
    out = np.zeros((im.height, im.width), np.uint16)
    for i in range(C * R):
        b = crop(im, C, R, i)
        d = run(im.crop(b))
        lo, hi = float(d.min()), float(d.max())
        out[b[1]:b[3], b[0]:b[2]] = np.round((d - lo) / (hi - lo) * 65535)
        print(name, i, f'{lo:.2f}..{hi:.2f}', flush=True)
    Image.fromarray(out).save(SRC / f'{name}-d.png', optimize=True)
