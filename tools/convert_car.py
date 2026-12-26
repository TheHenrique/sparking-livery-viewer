"""Converte um carro do rFactor 1 (pasta com .mas + Graphics.gen) em .glb para o site.
uso: python3 convert_car.py "<pasta do carro>" <saida.glb> [--banner TEXTO] [--front DZ] [--rear DZ] [--no-auto]
- escolhe as malhas do maior LOD lendo o *Graphics.gen (sem piloto, capacete, cockpit, sombra, colisao)
- --banner: troca a faixa do para-brisa (WCEXTRA1) por fundo preto com o TEXTO em branco
- mede o centro dos arcos na carroceria e centraliza as rodas (DZ em metros, + = para tras)"""
import os, sys, re, glob, tempfile, argparse
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from mas import extract
from gmt import parse
from build import build, corner

EXCLUDE = re.compile(r'(COLLISION|SHADOW|DRIVER|HELMET|COCKPIT|BACKFIRE|GLO(_|\.)|GLOW|STEERING|SWHEEL|DIRTSCREEN|_LOD[2-9]|_LOD[B-Z])', re.I)
LOD = re.compile(r'_(EXP|A|B|C|LOD1|LODA)(?=(_|\.GMT$))', re.I)

VIEW_DIST = 5.0

def pick_meshes(gen, available):
    """Malhas que o jogo mostra de perto no detalhe maximo: todas as instancias exceto cockpit, volante, piloto, capacete,
    escapamento e brilho das luzes;
    linhas <MAX> (ou sem tag) visiveis a VIEW_DIST metros. Fica de fora: cockpit, volante, piloto, capacete, luzes de brilho,
    sombra e colisao."""
    names, inst = [], ''
    for line in open(gen, errors='ignore'):
        l = line.split('//')[0]
        m = re.match(r'\s*INSTANCE\s*=\s*(\S+)', l, re.I)
        if m: inst = m.group(1).upper(); continue
        m = re.search(r'MESHFILE\s*=\s*([^\s]+)', l, re.I)
        if not m: continue
        if re.match(r'(COCKPIT|WHEEL|WHEELEXT|DRIVER|HELMET|BACKFIRE|HLIGHT|BLIGHT|REVERSELIGHT)', inst): continue
        if re.search(r'RENDER\s*=\s*FALSE', l, re.I): continue
        tag = re.match(r'\s*<(\w+)>', l)
        if tag and tag.group(1).upper() != 'MAX': continue
        # malha que o jogo mostra a VIEW_DIST metros (distancia da camera do site)
        lin = re.search(r'LODIN\s*=\s*\(\s*([\d.]+)', l, re.I); lout = re.search(r'LODOUT\s*=\s*\(\s*([\d.]+)', l, re.I)
        if lin and float(lin.group(1)) > VIEW_DIST: continue
        if lout and float(lout.group(1)) <= VIEW_DIST: continue
        u = m.group(1).upper()
        if u in available and u not in names and not EXCLUDE.search(u): names.append(u)
    return names

def verts(path):
    s, _ = parse(path)
    return np.concatenate([np.frombuffer(x['A'], '<f4').reshape(-1,8)[:,:3] for x in s]) if s else np.zeros((0,3))

def arch_offsets(ext, files):
    body = [f for f in files if re.search(r'BODY|BUMPER|HOOD', f) and not corner(f)]
    tyres = {corner(f): f for f in files if corner(f) and re.search(r'TYRE|TIRE', f)}
    if not body or len(tyres) < 4: return None
    B = np.concatenate([verts(os.path.join(ext, f)) for f in body])
    res = {}
    for c, f in tyres.items():
        W = verts(os.path.join(ext, f))
        zc = (W[:,2].min()+W[:,2].max())/2; yc = (W[:,1].min()+W[:,1].max())/2
        xo = np.abs(W[:,0]).max(); sgn = np.sign(W[:,0].mean())
        mids = []
        for dy in (0.0, 0.1, 0.2):
            sel = B[(np.abs(B[:,0]) > xo-0.12) & (np.sign(B[:,0]) == sgn) & (np.abs(B[:,1]-(yc+dy)) < 0.02) & (np.abs(B[:,2]-zc) < 0.8)]
            z = np.sort(sel[:,2])
            if len(z) < 2: continue
            i = np.argmax(np.diff(z)); gap = z[i+1]-z[i]
            if 0.45 < gap < 1.1 and z[i] < zc < z[i+1]: mids.append((z[i]+z[i+1])/2)
        res[c] = (float(np.median(mids)) - zc) if mids else None
    return res

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('car'); ap.add_argument('out')
    ap.add_argument('--front', type=float); ap.add_argument('--rear', type=float)
    ap.add_argument('--no-auto', action='store_true')
    ap.add_argument('--banner')
    ap.add_argument('--faixa-da-skin', metavar='DDS', help='faixa pintada na skin (Acura): recorta dessa skin e mostra sempre')
    ap.add_argument('--vidro-motor', action='store_true', help='deixa transparente o vidro do motor que vem na textura da faixa (Audi)')
    ap.add_argument('--faixa-sem-verde', action='store_true', help='pinta de preto as partes verdes da faixa original')
    ap.add_argument('--gerar-faixa', action='store_true', help='cria faixa sobre o vidro se o carro nao tiver uma')
    a = ap.parse_args()
    gen = glob.glob(os.path.join(a.car, '*raphics.gen'))[0]
    masname = [m for m in re.findall(r'MASFILE\s*=\s*([^\s]+)', open(gen, errors='ignore').read(), re.I) if os.path.exists(os.path.join(a.car, m))][0]
    ext = tempfile.mkdtemp(prefix='gmt_')
    extract(os.path.join(a.car, masname), ext)
    files = pick_meshes(gen, set(os.listdir(ext)))
    print('malhas:', ' '.join(files))
    front = a.front or 0.0; rear = a.rear or 0.0
    if not a.no_auto and a.front is None and a.rear is None:
        off = arch_offsets(ext, files)
        print('desvio roda->arco (m):', {k: (round(v,3) if v is not None else None) for k,v in (off or {}).items()})
        if off:
            f = [v for k,v in off.items() if k in ('LF','RF') and v is not None]
            r = [v for k,v in off.items() if k in ('LR','RR') and v is not None]
            if f and abs(np.mean(f)) > 0.03: front = round(float(np.mean(f)), 3)
            if r and abs(np.mean(r)) > 0.03: rear = round(float(np.mean(r)), 3)
    print('ajuste aplicado: dianteiras', front, 'traseiras', rear)
    mats = build(ext, files, a.out, front, rear, banner=a.banner, gen_banner=a.gerar_faixa, faixa_sem_verde=a.faixa_sem_verde, vidro_motor=a.vidro_motor, faixa_da_skin=a.faixa_da_skin)
    if a.banner and not any(m == 'WCEXTRA1' or 'BANNER' in m.upper() for m in mats): print('aviso: este carro nao tem faixa de para-brisa propria (mantido como no mod)')
    print('materiais:', ' '.join(mats))
    print('OK', a.out, round(os.path.getsize(a.out)/1e6, 2), 'MB')

if __name__ == '__main__': main()
