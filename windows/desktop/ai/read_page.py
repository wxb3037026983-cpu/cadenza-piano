"""One offline OMR page per worker. All paths are private, relative to the job."""
from contextlib import closing
import ctypes
import math
import os
from pathlib import Path
import sys
import xml.etree.ElementTree as ET

# The worker is started with -I, which deliberately omits the script directory.
# Add only this trusted AI runtime directory so sibling helper modules load.
sys.path.insert(0, str(Path(__file__).resolve().parent))

if os.name == 'nt':
    ctypes.windll.kernel32.SetErrorMode(0x0001 | 0x0002 | 0x8000)
os.environ['OMP_NUM_THREADS'] = '4'
import onnxruntime as ort

ort.disable_telemetry_events()
ort.set_default_logger_severity(3)
make_session = ort.InferenceSession
mode, kind = sys.argv[1:3]
page, start, stop = map(int, sys.argv[3:6])
gpu_started = False


def model(path, *args, **kwargs):
    global gpu_started
    settings = ort.SessionOptions()
    settings.execution_mode = ort.ExecutionMode.ORT_SEQUENTIAL
    settings.intra_op_num_threads = min(4, os.cpu_count() or 1)
    settings.inter_op_num_threads = 1
    settings.log_severity_level = 3
    gpu = mode == 'gpu' and Path(path).name.startswith('segnet_')
    providers = ['CPUExecutionProvider']
    if gpu:
        if 'DmlExecutionProvider' not in ort.get_available_providers():
            raise RuntimeError('DirectML unavailable')
        settings.enable_mem_pattern = False
        providers.insert(0, ('DmlExecutionProvider', {'device_id': '0'}))
    # Load bytes to support non-ASCII installation paths on Windows.
    session = make_session(Path(path).read_bytes(), sess_options=settings, providers=providers)
    if gpu:
        gpu_started = 'DmlExecutionProvider' in session.get_providers()
    return session


ort.InferenceSession = model
import cv2
import numpy as np
import pypdfium2 as pdfium
from homr.main import ProcessingConfig, XmlGeneratorArguments, process_image, last_time_signatures
from homr.autocrop import autocrop

cv2.setNumThreads(2)
cfg = ProcessingConfig(False, False, False, False, -1, False, False, False, False)
if not 1 <= start <= page <= 9999 or kind not in ('pdf', 'png') or mode not in ('cpu', 'gpu'):
    raise ValueError('Bad input')
image = f'page{page}.png'
if kind == 'pdf':
    with pdfium.PdfDocument('score.pdf') as pdf:
        end = stop or len(pdf)
        if not page <= end <= min(len(pdf), 9999):
            raise ValueError('Pages outside document')
        with closing(pdf[page-1]) as sheet:
            w, h = sheet.get_size()
            scale = min(300 / 72, math.sqrt(16000000 / (w * h)), 6500 / max(w, h))
            bitmap = sheet.render(scale=scale)
            rgb = np.array(bitmap.to_pil().convert('RGB'))
            bitmap.close()
            if not cv2.imwrite(image, autocrop(cv2.cvtColor(rgb, cv2.COLOR_RGB2BGR))):
                raise OSError('Cannot write raster')
            del rgb
else:
    end = 1
    if page != 1:
        raise ValueError('Unexpected image page')
    # PNG was already decoded, rotated and size-limited by the import panel.
    image = 'score.png'
print('TOTAL ' + str(end), flush=True)
previous = last_time_signatures(ET.parse(f'read{page-1}.musicxml').getroot()) if page > start else None
output = process_image(image, cfg, XmlGeneratorArguments(), previous)
root = ET.parse(output).getroot()
if root.find('part/measure/note/pitch') is None:
    raise ValueError('No pitched staff')
os.replace(output, f'read{page}.musicxml')
# Printed tempo / route words / voltas / hairpins are read from the same
# page image and vector text layer.  This is additive: the OMR note stream is
# not edited.  ai_assemble.py attaches these marks to the assembled score.
import ai_marks
ai_marks.extract_marks(kind, 'score.pdf' if kind == 'pdf' else 'score.png',
                       f'read{page}.musicxml', f'read{page}.marks.json', page)
if kind == 'pdf':
    Path(image).unlink(missing_ok=True)
Path(image).with_name(Path(image).stem + '_teaser.png').unlink(missing_ok=True)
print('PAGE ' + ('gpu' if gpu_started else 'cpu'), flush=True)
