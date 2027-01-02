"""Converte as malhas de um carro (GMT extraidos do .mas) em um unico .glb.
Uso direto: ver convert_car.py, que escolhe as malhas e calcula os ajustes."""
import os, json, struct, io, re
import numpy as np
from PIL import Image
from gmt import parse
from banner import make as make_banner
from windshield import make_strip

SKIP_TEX = ('CUBEMAP', 'EMAP_')
SKIN_MAT = 'WCCARBODY'
BANNER_MAT = 'WCEXTRA1'   # faixa do para-brisa
CORNER = re.compile(r'_(LF|RF|LR|RR)(_|\.|$)')
WHEELISH = re.compile(r'(TYRE|TIRE|WHEEL|RIM|DISC|CALIPER)')

def diffuse(m):
    for st in m['stages']:
        n = st[0].upper()
        if n and n != 'MATH' and not n.startswith(SKIP_TEX) and n.endswith(('.DDS', '.TGA', '.BMP')): return n

def corner(name):
    """'LF'/'RF'/'LR'/'RR' para pecas de roda, senao None."""
    n = name.upper()
    if not WHEELISH.search(n): return None
    m = CORNER.search(n)
    return m.group(1) if m else None

def build(ext, files, out, front_dz=0.0, rear_dz=0.0, banner=None, gen_banner=False, faixa_sem_verde=False, vidro_motor=False, faixa_da_skin=None, log=print):
    ext = os.path.join(ext, '')
    bin_ = bytearray(); bviews=[]; accs=[]; meshes=[]; nodes=[]; mats=[]; matidx={}; images=[]; texs=[]; imgidx={}
    def addview(b, target=None):
        while len(bin_) % 4: bin_.append(0)
        bv = {'buffer':0,'byteOffset':len(bin_),'byteLength':len(b)}
        if target: bv['target'] = target
        bin_.extend(b); bviews.append(bv); return len(bviews)-1
    def addacc(arr, typ, comp, target, mm=False):
        a = {'bufferView':addview(arr.tobytes(),target),'componentType':comp,'count':int(arr.shape[0]),'type':typ}
        if mm: a['min'] = arr.min(0).tolist(); a['max'] = arr.max(0).tolist()
        accs.append(a); return len(accs)-1
    def image(name, transform=None):
        cache = name if transform is None else name + '#banner'
        if cache in imgidx: return imgidx[cache]
        p = ext+name
        if not os.path.exists(p): imgidx[cache] = None; log('  textura fora do .mas:', name); return None
        im = Image.open(p); im.load(); im = im.convert('RGBA')
        if transform: im = transform(im).convert('RGBA')
        buf = io.BytesIO(); im.save(buf, 'PNG', optimize=True)
        images.append({'bufferView':addview(buf.getvalue()),'mimeType':'image/png','name':name})
        texs.append({'source':len(images)-1,'sampler':0})
        white = np.asarray(im.convert('RGB').resize((32, 32))).mean() > 240   # textura branca: a cor vem do material
        imgidx[cache] = (len(texs)-1, im.size, im.getextrema()[3][0] < 128, white); return imgidx[cache]
    # pre-leitura: textura da skin (outros materiais podem usar a mesma, ex.: asa do GT-R)
    # e orientacao da faixa do para-brisa (UV pode vir invertido)
    skin_tex, flip_u, flip_v = None, False, False
    for f in files:
        secs, ms = parse(ext+f)
        for s in secs:
            m = ms[s['mat']]; k = m['name']
            if k == SKIN_MAT and not skin_tex: skin_tex = diffuse(m)
            if (k == BANNER_MAT or 'BANNER' in k.upper()) and s['idx']:
                A = np.frombuffer(s['A'], '<f4').reshape(-1,8); B = np.frombuffer(s['B'], '<f4').reshape(-1,8)
                sel = A[:,2] < 0.3
                if sel.sum() < 4: sel = np.ones(len(A), bool)
                v = B[:,1] + (B[:,1] < 0)
                if np.ptp(A[sel,0]) > 0 and np.corrcoef(B[sel,0], A[sel,0])[0,1] < 0: flip_u = True
                if np.ptp(A[sel,1]) > 0 and np.corrcoef(v[sel], A[sel,1])[0,1] > 0: flip_v = True
    def _orient(im):
        if flip_u: im = im.transpose(Image.FLIP_LEFT_RIGHT)
        if flip_v: im = im.transpose(Image.FLIP_TOP_BOTTOM)
        return im
    glass = []
    for f in files:
        secs, ms = parse(ext+f); prims = []
        c = corner(f); dz = (front_dz if c in ('LF','RF') else rear_dz) if c else 0.0
        for s in secs:
            m = ms[s['mat']]; key = m['name'] or os.path.splitext(f)[0]
            faixa_skin = False
            if faixa_da_skin and 'BODY' in f.upper() and key == SKIN_MAT and s['nv'] < 1000:
                Az = np.frombuffer(s['A'], '<f4').reshape(-1,8)
                if Az[:,1].min() > 0.9 and np.ptp(Az[:,2]) < 0.8:   # pedaco pequeno no alto do para-brisa: e a faixa pintada na skin
                    faixa_skin = True; key = 'BANNER_SKIN'
            if faixa_skin and key not in matidx:
                Bz = np.frombuffer(s['B'], '<f4').reshape(-1,8)[:,:2].copy(); Bz[:,1] += (Bz[:,1] < 0)
                src = Image.open(faixa_da_skin).convert('RGBA'); W, H = src.size
                x0, y0 = max(0, int(Bz[:,0].min()*W) - 2), max(0, int(Bz[:,1].min()*H) - 2)
                x1, y1 = min(W, int(np.ceil(Bz[:,0].max()*W)) + 2), min(H, int(np.ceil(Bz[:,1].max()*H)) + 2)
                faixa_crop = (x0/W, y0/H, (x1-x0)/W, (y1-y0)/H)
                im = src.crop((x0, y0, x1, y1)); im.putalpha(255)
                buf = io.BytesIO(); im.save(buf, 'PNG')
                images.append({'bufferView':addview(buf.getvalue()),'mimeType':'image/png','name':'faixa_da_skin.png'})
                texs.append({'source':len(images)-1,'sampler':0})
                mats.append({'name':'BANNER_SKIN','pbrMetallicRoughness':{'metallicFactor':0.0,'roughnessFactor':0.5,'baseColorTexture':{'index':len(texs)-1}}})
                matidx[key] = len(mats)-1; log('  faixa recortada da skin:', os.path.basename(faixa_da_skin))
            if key not in matidx:
                tex = diffuse(m); blend = bool(m['flags'] & 0x20)
                mat = {'name':key,'pbrMetallicRoughness':{'metallicFactor':0.0,'roughnessFactor':0.5}}
                skin_like = key == SKIN_MAT or (skin_tex and tex == skin_tex)
                if skin_like: tex = None; mat['name'] = SKIN_MAT   # skin padrao fora: o site aplica a skin enviada
                is_banner = key == BANNER_MAT or 'BANNER' in key.upper()
                if is_banner and vidro_motor and tex and not banner:
                    def _vidro(im):   # parte escura semitransparente da textura (vidro do motor) fica transparente como vidro
                        a = np.asarray(im.convert('RGBA')).copy(); r, g, b = (a[..., i].astype(int) for i in range(3))
                        vidro = (a[..., 3] > 0) & ((r + g + b) < 40)
                        vidro[: int(a.shape[0] * 0.42)] = False   # so a metade de baixo (a faixa fica intacta)
                        a[vidro, 3] = 90; return Image.fromarray(a, 'RGBA')
                    info = image(tex, _vidro)
                elif is_banner and faixa_sem_verde and tex and not banner:
                    def _sem_verde(im):   # pinta de preto as partes verdes da faixa original
                        a = np.asarray(im.convert('RGBA')).copy(); r, g, b = (a[..., i].astype(int) for i in range(3))
                        verde = (g > r + 30) & (g > b + 30)
                        escuros = a[..., :3][(r + g + b) < 90]
                        fundo = np.median(escuros, 0).astype(np.uint8) if len(escuros) else np.array([18, 18, 18], np.uint8)
                        a[verde, :3] = fundo; return Image.fromarray(a, 'RGBA')
                    info = image(tex, _sem_verde)
                elif is_banner and banner and tex:
                    def _banner(im):   # mantem o alfa original (formato da faixa)
                        new = _orient(make_banner(_orient(im.convert('RGB')), banner, _orient(im.getchannel('A')))).convert('RGBA'); new.putalpha(im.getchannel('A')); return new
                    info = image(tex, _banner)
                else:
                    info = image(tex) if tex else None
                if skin_like: mat['pbrMetallicRoughness']['baseColorFactor'] = [0.02,0.02,0.02,1]
                elif info and info[3] and all(0 <= c <= 1.0 for c in m['diffuse'][:3]) and min(m['diffuse'][:3]) < 0.98:
                    # cor do material (alguns modelos usam textura branca + cor no material)
                    mat['pbrMetallicRoughness']['baseColorFactor'] = [round(c ** 2.2, 4) for c in m['diffuse'][:3]] + [1]
                if info: mat['pbrMetallicRoughness']['baseColorTexture'] = {'index':info[0]}
                elif re.search(r'TIRE|TYRE', key.upper()): mat['pbrMetallicRoughness']['baseColorFactor'] = [0.06,0.06,0.06,1]
                elif re.search(r'RIM|WHEEL|DISC', key.upper()): mat['pbrMetallicRoughness']['baseColorFactor'] = [0.25,0.25,0.25,1]
                if blend: mat['alphaMode'] = 'BLEND'; mat['doubleSided'] = True
                elif info and info[2] and 'DECAL' in (key + (tex or '')).upper():
                    mat['alphaMode'] = 'MASK'; mat['alphaCutoff'] = 0.5   # decal sem flag, recorta pelo alfa
                mats.append(mat); matidx[key] = len(mats)-1
            if len(s['idx']) <= 3: continue   # secao vazia ou com 1 triangulo solto (restos de malha)
            A = np.frombuffer(s['A'], '<f4').reshape(-1,8); B = np.frombuffer(s['B'], '<f4').reshape(-1,8)
            if 'BODY' in f.upper() and re.search(r'WINDOW|GLASS', key.upper()) and (m['flags'] & 0x20):
                glass.append(A[:,:3][np.array(s['idx']).reshape(-1,3)].astype(float))
            pos = A[:,0:3].copy(); nrm = A[:,3:6].copy(); uv = B[:,0:2].copy()
            uv[:,1] += np.where(uv[:,1] < 0, 1.0, 0.0)
            if faixa_skin: uv = (uv - np.array(faixa_crop[:2])) / np.array(faixa_crop[2:])
            pos[:,2] += dz
            pos[:,0] *= -1; nrm[:,0] *= -1        # rFactor e mao-esquerda: espelha X (ja corrige o sentido das faces)
            l = np.linalg.norm(nrm, axis=1, keepdims=True); l[l == 0] = 1; nrm = (nrm/l).astype('<f4')
            idx = np.array(s['idx'], '<u2')
            prims.append({'attributes':{'POSITION':addacc(pos.astype('<f4'),'VEC3',5126,34962,True),
                          'NORMAL':addacc(nrm,'VEC3',5126,34962),'TEXCOORD_0':addacc(uv.astype('<f4'),'VEC2',5126,34962)},
                          'indices':addacc(idx,'SCALAR',5123,34963),'material':matidx[key]})
        if prims:
            meshes.append({'name':os.path.splitext(f)[0],'primitives':prims}); nodes.append({'name':meshes[-1]['name'],'mesh':len(meshes)-1})
    if banner and gen_banner and not any(k == BANNER_MAT or 'BANNER' in k.upper() for k in matidx) and glass:
        strip = make_strip(np.concatenate(glass))
        if strip:
            pos, uv, idx, aspect = strip
            im = make_banner(Image.new('RGB', (1024, max(64, int(round(1024/aspect))))), banner).convert('RGBA')
            buf = io.BytesIO(); im.save(buf, 'PNG', optimize=True)
            images.append({'bufferView':addview(buf.getvalue()),'mimeType':'image/png','name':'banner_gerado.png'})
            texs.append({'source':len(images)-1,'sampler':0})
            mats.append({'name':'BANNER_GERADO','doubleSided':True,'pbrMetallicRoughness':{'metallicFactor':0.0,'roughnessFactor':0.9,'baseColorTexture':{'index':len(texs)-1}}})
            pos = pos.copy(); pos[:,0] *= -1
            nrm = np.tile(np.array([0,1,0],'<f4'), (len(pos),1))
            prim = {'attributes':{'POSITION':addacc(pos,'VEC3',5126,34962,True),'NORMAL':addacc(nrm,'VEC3',5126,34962),'TEXCOORD_0':addacc(uv,'VEC2',5126,34962)},
                    'indices':addacc(idx,'SCALAR',5123,34963),'material':len(mats)-1}
            meshes.append({'name':'BANNER_GERADO','primitives':[prim]}); nodes.append({'name':'BANNER_GERADO','mesh':len(meshes)-1})
            log('  faixa de para-brisa gerada sobre o vidro')
    gl = {'asset':{'version':'2.0','generator':'sparking-livery-viewer gmt2glb'},'scene':0,'scenes':[{'nodes':list(range(len(nodes)))}],
          'nodes':nodes,'meshes':meshes,'materials':mats,'accessors':accs,'bufferViews':bviews,'buffers':[{'byteLength':len(bin_)}],
          'images':images,'textures':texs,'samplers':[{'magFilter':9729,'minFilter':9987,'wrapS':10497,'wrapT':10497}]}
    j = json.dumps(gl, separators=(',',':')).encode()
    while len(j) % 4: j += b' '
    while len(bin_) % 4: bin_.append(0)
    open(out,'wb').write(struct.pack('<III',0x46546C67,2,28+len(j)+len(bin_))+struct.pack('<II',len(j),0x4E4F534A)+j+struct.pack('<II',len(bin_),0x004E4942)+bin_)
    return [m['name'] for m in mats]
