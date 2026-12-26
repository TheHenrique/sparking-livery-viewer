// Cenarios 3D prontos do modo Scapes: praia, box e cidade.
// Tudo e gerado no navegador (geometria simples + texturas desenhadas em canvas), sem fotos externas.
// Coordenadas: carro no centro, frente para -Z, chao em y = 0.
import * as THREE from 'three';
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';

RectAreaLightUniformsLib.init();

// gerador de numeros "aleatorios" fixo, para o cenario sair sempre igual
function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

function canvasTex(w, h, draw, { repeat = [1, 1], srgb = true } = {}) {
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  draw(cv.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...repeat);
  t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
function ruido(g, w, h, n, cores, tam, r) {
  for (let i = 0; i < n; i++) { g.fillStyle = cores[Math.floor(r() * cores.length)]; g.fillRect(r() * w, r() * h, tam * (0.5 + r()), tam * (0.5 + r())); }
}
function sombreia(o) { o.traverse((m) => { if (m.isMesh) { m.castShadow = m.userData.semSombra ? false : true; m.receiveShadow = true; } }); return o; }

// =============================================================== PRAIA
export function criarPraia() {
  const r = rng(7);
  const g = new THREE.Group(); g.name = 'praia';

  const areia = canvasTex(512, 512, (c, w, h) => {
    c.fillStyle = '#cdb48a'; c.fillRect(0, 0, w, h);
    ruido(c, w, h, 9000, ['#d9c29a', '#bfa47a', '#e3cfa8', '#b39669'], 2, r);
  }, { repeat: [120, 120] });
  const chao = new THREE.Mesh(new THREE.PlaneGeometry(900, 900).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({ map: areia, roughness: 0.95 }));
  chao.position.x = -12 + 450; g.add(chao);   // areia de x = -12 (beira do mar) para dentro

  // faixa de areia molhada perto do mar (mais escura e com brilho)
  const molhada = new THREE.Mesh(new THREE.PlaneGeometry(9, 900).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: 0x8f7a58, roughness: 0.35, metalness: 0 }));
  molhada.position.set(-7.6, 0.004, 0); g.add(molhada);

  // mar (lado -X), com ondulacao animada pelo mapa de normais
  const normal = canvasTex(256, 256, (c, w, h) => {
    c.fillStyle = 'rgb(128,128,255)'; c.fillRect(0, 0, w, h);
    for (let i = 0; i < 1400; i++) {
      const x = r() * w, y = r() * h, rr = 4 + r() * 14;
      const gr = c.createRadialGradient(x, y, 0, x, y, rr);
      gr.addColorStop(0, `rgba(${100 + r() * 60},${100 + r() * 60},255,0.5)`); gr.addColorStop(1, 'rgba(128,128,255,0)');
      c.fillStyle = gr; c.fillRect(x - rr, y - rr, rr * 2, rr * 2);
    }
  }, { repeat: [60, 60], srgb: false });
  const marMat = new THREE.MeshStandardMaterial({ color: 0x0e5a73, roughness: 0.06, metalness: 0.15, normalMap: normal, normalScale: new THREE.Vector2(0.6, 0.6) });
  const mar = new THREE.Mesh(new THREE.PlaneGeometry(900, 900).rotateX(-Math.PI / 2), marMat);
  mar.position.set(-462, -0.03, 0); mar.receiveShadow = true; g.add(mar);

  // espuma na beira da agua
  const espumaTex = canvasTex(512, 64, (c, w, h) => {
    c.clearRect(0, 0, w, h);
    for (let i = 0; i < 2500; i++) { c.fillStyle = `rgba(255,255,255,${0.15 + r() * 0.5})`; c.fillRect(r() * w, r() * h * (0.3 + r() * 0.7), 2 + r() * 6, 1 + r() * 3); }
  }, { repeat: [80, 1] });
  const espuma = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 900).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({ map: espumaTex, transparent: true, depthWrite: false, roughness: 0.6 }));
  espuma.rotation.y = 0; espuma.position.set(-12.1, 0.01, 0); g.add(espuma);

  // coqueiros
  const troncoMat = new THREE.MeshStandardMaterial({ color: 0x6b5236, roughness: 0.9 });
  const folhaMat = new THREE.MeshStandardMaterial({ color: 0x2f5a26, roughness: 0.8, side: THREE.DoubleSide });
  function coqueiro(x, z, alt, incl) {
    const p = new THREE.Group();
    const curva = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0), new THREE.Vector3(incl * 0.3, alt * 0.4, 0),
      new THREE.Vector3(incl * 0.75, alt * 0.75, 0), new THREE.Vector3(incl, alt, 0)]);
    p.add(new THREE.Mesh(new THREE.TubeGeometry(curva, 16, 0.16, 8), troncoMat));
    const topo = curva.getPoint(1);
    for (let i = 0; i < 9; i++) {
      const folha = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 0.7, 6, 1), folhaMat);
      const pos = folha.geometry.attributes.position;
      for (let k = 0; k < pos.count; k++) { const fx = pos.getX(k) + 1.6; pos.setY(k, pos.getY(k) * (1 - fx / 3.4)); pos.setZ(k, -0.12 * fx * fx); }
      folha.geometry.translate(1.6, 0, 0); folha.geometry.computeVertexNormals();
      folha.rotation.set(-Math.PI / 2 + 0.25, (i / 9) * Math.PI * 2, 0);
      folha.position.copy(topo); p.add(folha);
    }
    p.position.set(x, 0, z); p.rotation.y = r() * Math.PI * 2; g.add(p);
  }
  coqueiro(-5.5, 8, 5.2, 1.1); coqueiro(-4.5, 12.5, 4.6, -0.9); coqueiro(7, 11, 5.6, 1.3); coqueiro(-6, -9, 5, 0.8);
  coqueiro(8, -10, 5.4, -1.1); coqueiro(12, 2, 4.8, 0.9); coqueiro(-3, 22, 6, 1); coqueiro(10, -24, 5.2, -0.7);

  // calcadao de madeira atras (lado +X)
  const madeira = canvasTex(256, 256, (c, w, h) => {
    for (let i = 0; i < 8; i++) { c.fillStyle = ['#8a6a48', '#7b5c3d', '#94734f'][i % 3]; c.fillRect(0, i * 32, w, 30); c.fillStyle = '#4d3723'; c.fillRect(0, i * 32 + 30, w, 2); }
  }, { repeat: [1, 200] });
  const deck = new THREE.Mesh(new THREE.BoxGeometry(4, 0.25, 900), new THREE.MeshStandardMaterial({ map: madeira, roughness: 0.85 }));
  deck.position.set(22, 0.12, 0); g.add(deck);

  sombreia(g);
  mar.castShadow = false; molhada.castShadow = false; espuma.castShadow = false; chao.castShadow = false;
  return {
    grupo: g, ceu: true,
    luz: { 'sol-az': 245, 'sol-el': 11, 'sol-int': 3.2, 'sol-k': 3300, amb: 0.45, env: 0.8, expo: 1.1 },
    update(dt) { normal.offset.x += dt * 0.012; normal.offset.y += dt * 0.007; espuma.material.opacity = 0.75 + Math.sin(performance.now() / 900) * 0.2; },
  };
}

// =============================================================== BOX (garagem do pit)
export function criarBox() {
  const r = rng(11);
  const g = new THREE.Group(); g.name = 'box';
  const L = 10, P = 14, A = 4.6;            // largura, profundidade, altura

  const piso = canvasTex(1024, 1024, (c, w, h) => {
    c.fillStyle = '#5d6166'; c.fillRect(0, 0, w, h);
    ruido(c, w, h, 6000, ['#62666b', '#575b60', '#666a6f'], 3, r);
    c.strokeStyle = '#d8b72a'; c.lineWidth = 10;                       // vaga amarela do carro
    c.strokeRect(w * 0.24, h * 0.16, w * 0.52, h * 0.68);
    c.fillStyle = '#e8e8e8'; for (let i = 0; i < 4; i++) c.fillRect(w * 0.1 + i * w * 0.27, h * 0.94, w * 0.18, 10);
  });
  const chao = new THREE.Mesh(new THREE.PlaneGeometry(L, P).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({ map: piso, roughness: 0.28, metalness: 0.05 }));
  g.add(chao);

  const paredeTex = canvasTex(1024, 512, (c, w, h) => {
    c.fillStyle = '#202327'; c.fillRect(0, 0, w, h);
    c.fillStyle = '#2a2e33'; for (let x = 0; x < w; x += 128) c.fillRect(x + 2, 0, 124, h);
    c.fillStyle = '#c8102e'; c.fillRect(0, h * 0.62, w, 10);
  });
  const paredeMat = new THREE.MeshStandardMaterial({ map: paredeTex, roughness: 0.7 });
  const fundo = new THREE.Mesh(new THREE.PlaneGeometry(L, A), paredeMat); fundo.position.set(0, A / 2, P / 2); fundo.rotation.y = Math.PI; g.add(fundo);
  for (const s of [-1, 1]) {
    const p = new THREE.Mesh(new THREE.PlaneGeometry(P, A), paredeMat); p.position.set(s * L / 2, A / 2, 0); p.rotation.y = -s * Math.PI / 2; g.add(p);
  }
  const teto = new THREE.Mesh(new THREE.PlaneGeometry(L, P).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x15171a, roughness: 0.9 }));
  teto.position.y = A; g.add(teto);

  // painel da liga na parede do fundo
  const painel = canvasTex(1024, 256, (c, w, h) => {
    c.fillStyle = '#0d0d0f'; c.fillRect(0, 0, w, h);
    c.fillStyle = '#c8102e'; c.fillRect(0, h - 18, w, 18);
    c.fillStyle = '#ffffff'; c.font = 'bold 96px system-ui, Arial'; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText('SPARKING GT3', w / 2, h * 0.42);
    c.fillStyle = '#9a9a9a'; c.font = '600 34px system-ui, Arial'; c.fillText('WORLD CHALLENGE', w / 2, h * 0.78);
  });
  const banner = new THREE.Mesh(new THREE.PlaneGeometry(6, 1.5), new THREE.MeshStandardMaterial({ map: painel, roughness: 0.5, emissive: 0xffffff, emissiveMap: painel, emissiveIntensity: 0.25 }));
  banner.position.set(0, 3.1, P / 2 - 0.02); banner.rotation.y = Math.PI; banner.userData.semSombra = true; g.add(banner);

  // armarios de ferramentas no fundo
  const gaveta = canvasTex(256, 256, (c, w, h) => {
    c.fillStyle = '#8f1020'; c.fillRect(0, 0, w, h);
    for (let i = 0; i < 6; i++) { c.fillStyle = '#6d0b17'; c.fillRect(8, 10 + i * 41, w - 16, 3); c.fillStyle = '#d0d0d0'; c.fillRect(w * 0.35, 24 + i * 41, w * 0.3, 5); }
  });
  const armMat = new THREE.MeshStandardMaterial({ map: gaveta, roughness: 0.35, metalness: 0.3 });
  for (const x of [-3.6, -2.4, 2.4, 3.6]) {
    const a = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.05, 0.6), armMat); a.position.set(x, 0.525, P / 2 - 0.4); g.add(a);
  }
  // bancada e monitores
  const bancada = new THREE.Mesh(new THREE.BoxGeometry(3, 0.08, 0.8), new THREE.MeshStandardMaterial({ color: 0x3a3d42, roughness: 0.4, metalness: 0.6 }));
  bancada.position.set(0, 0.95, P / 2 - 0.5); g.add(bancada);
  const telaTex = canvasTex(256, 160, (c, w, h) => {
    c.fillStyle = '#05080c'; c.fillRect(0, 0, w, h); c.strokeStyle = '#2bd17e'; c.lineWidth = 2; c.beginPath();
    for (let x = 0; x < w; x += 4) c.lineTo(x, h * 0.6 - Math.sin(x / 18) * 20 - r() * 8); c.stroke();
    c.fillStyle = '#e8e8e8'; c.font = '16px monospace'; c.fillText('LAP 1:58.412', 10, 22);
  });
  for (const x of [-0.8, 0.8]) {
    const tela = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.55), new THREE.MeshBasicMaterial({ map: telaTex }));
    tela.position.set(x, 1.45, P / 2 - 0.62); tela.rotation.y = Math.PI; tela.userData.semSombra = true; g.add(tela);
  }

  // pilhas de pneus nas laterais
  const pneuMat = new THREE.MeshStandardMaterial({ color: 0x141414, roughness: 0.85 });
  const pneuGeo = new THREE.TorusGeometry(0.3, 0.14, 12, 28).rotateX(Math.PI / 2);
  for (const [x, z, n] of [[-4.2, 2, 4], [-4.2, 3.1, 3], [4.2, 2.4, 4], [4.2, 3.5, 2], [-4.2, -2.5, 4]]) {
    for (let i = 0; i < n; i++) { const p = new THREE.Mesh(pneuGeo, pneuMat); p.position.set(x, 0.14 + i * 0.28, z); g.add(p); }
  }
  // macacos e cavaletes
  const metal = new THREE.MeshStandardMaterial({ color: 0x9aa0a6, roughness: 0.3, metalness: 0.9 });
  const macaco = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.12, 1.3), metal); macaco.position.set(3.4, 0.06, -3); g.add(macaco);

  // luminarias no teto (com luzes de area para reflexos bonitos na pintura)
  const lumMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  for (const x of [-2.2, 0, 2.2]) {
    const lum = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.05, 6), lumMat); lum.position.set(x, A - 0.05, 0); lum.userData.semSombra = true; g.add(lum);
    const ra = new THREE.RectAreaLight(0xffffff, 3.2, 0.5, 6); ra.position.set(x, A - 0.1, 0); ra.lookAt(x, 0, 0); g.add(ra);
  }

  // pit lane e muro, do lado aberto (-Z)
  const asf = canvasTex(512, 512, (c, w, h) => { c.fillStyle = '#3a3b3d'; c.fillRect(0, 0, w, h); ruido(c, w, h, 12000, ['#444547', '#333436', '#4a4b4d'], 2, r); }, { repeat: [40, 10] });
  const pit = new THREE.Mesh(new THREE.PlaneGeometry(200, 40).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: asf, roughness: 0.9 }));
  pit.position.set(0, -0.01, -P / 2 - 20); g.add(pit);
  const linha = new THREE.Mesh(new THREE.PlaneGeometry(200, 0.2).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xdddddd }));
  linha.position.set(0, 0.002, -P / 2 - 6); g.add(linha);
  const muro = new THREE.Mesh(new THREE.BoxGeometry(200, 1.1, 0.5), new THREE.MeshStandardMaterial({ color: 0xbfc3c7, roughness: 0.8 }));
  muro.position.set(0, 0.55, -P / 2 - 14); g.add(muro);
  const tela = new THREE.Mesh(new THREE.PlaneGeometry(200, 3), new THREE.MeshStandardMaterial({ color: 0x8a8f94, transparent: true, opacity: 0.25, roughness: 0.6, side: THREE.DoubleSide }));
  tela.position.set(0, 2.6, -P / 2 - 14); tela.userData.semSombra = true; g.add(tela);
  // fachada dos boxes vizinhos, com o vao do nosso box aberto
  for (const s of [-1, 1]) {
    const v = new THREE.Mesh(new THREE.BoxGeometry(35, 6, 0.6), new THREE.MeshStandardMaterial({ color: 0x2b2f34, roughness: 0.7 }));
    v.position.set(s * (L / 2 + 17.5), 3, -P / 2); g.add(v);
  }
  const verga = new THREE.Mesh(new THREE.BoxGeometry(L, 1.4, 0.6), new THREE.MeshStandardMaterial({ color: 0x2b2f34, roughness: 0.7 }));
  verga.position.set(0, A + 0.7 - 0.0, -P / 2); g.add(verga);

  sombreia(g);
  teto.castShadow = false;
  return {
    grupo: g, ceu: true, envProprio: true,
    luz: { 'sol-az': 10, 'sol-el': 32, 'sol-int': 2.2, 'sol-k': 5600, amb: 0.45, env: 0.9, expo: 1.0 },
    update() {},
  };
}

// =============================================================== CIDADE (noite)
export function criarCidade() {
  const r = rng(23);
  const g = new THREE.Group(); g.name = 'cidade';
  const LARG = 11;   // largura da rua

  const asfalto = canvasTex(512, 2048, (c, w, h) => {
    c.fillStyle = '#26272a'; c.fillRect(0, 0, w, h);
    ruido(c, w, h, 30000, ['#2d2e31', '#1f2022', '#323336', '#2a2a2c'], 2, r);
    c.fillStyle = '#d9d9d9';                                         // faixas
    c.fillRect(w * 0.06, 0, 5, h); c.fillRect(w * 0.94 - 5, 0, 5, h);
    for (let y = 0; y < h; y += 160) c.fillRect(w / 2 - 4, y, 8, 90);
  }, { repeat: [1, 30] });
  const rua = new THREE.Mesh(new THREE.PlaneGeometry(LARG, 600).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({ map: asfalto, roughness: 0.32, metalness: 0.05 }));    // asfalto molhado
  g.add(rua);

  const calcTex = canvasTex(256, 256, (c, w, h) => {
    c.fillStyle = '#55575a'; c.fillRect(0, 0, w, h);
    c.strokeStyle = '#46484b'; c.lineWidth = 3; for (let i = 0; i <= w; i += 64) { c.beginPath(); c.moveTo(i, 0); c.lineTo(i, h); c.stroke(); c.beginPath(); c.moveTo(0, i); c.lineTo(w, i); c.stroke(); }
  }, { repeat: [2, 150] });
  const calcMat = new THREE.MeshStandardMaterial({ map: calcTex, roughness: 0.75 });
  for (const s of [-1, 1]) {
    const calc = new THREE.Mesh(new THREE.BoxGeometry(4, 0.16, 600), calcMat); calc.position.set(s * (LARG / 2 + 2), 0.08, 0); g.add(calc);
  }

  // texturas de fachada com janelas acesas/apagadas
  function fachada(seed, cor, acesa) {
    const rr = rng(seed);
    const t = canvasTex(256, 512, (c, w, h) => {
      c.fillStyle = cor; c.fillRect(0, 0, w, h);
      for (let y = 8; y < h - 8; y += 32) for (let x = 8; x < w - 8; x += 32) {
        const on = rr() < acesa; c.fillStyle = on ? ['#ffd59a', '#ffe9c4', '#cfe3ff', '#ffc879'][Math.floor(rr() * 4)] : '#101216';
        c.fillRect(x, y, 20, 22);
      }
    });
    const e = canvasTex(256, 512, (c, w, h) => {
      c.fillStyle = '#000'; c.fillRect(0, 0, w, h);
      const r2 = rng(seed);
      for (let y = 8; y < h - 8; y += 32) for (let x = 8; x < w - 8; x += 32) {
        const on = r2() < acesa; const k = Math.floor(r2() * 4);
        if (on) { c.fillStyle = ['#ffd59a', '#ffe9c4', '#cfe3ff', '#ffc879'][k]; c.fillRect(x, y, 20, 22); }
      }
    });
    return { t, e };
  }
  const fachadas = [fachada(1, '#2a2d33', 0.35), fachada(2, '#3a3530', 0.25), fachada(3, '#1f2328', 0.45), fachada(4, '#34383e', 0.3)];
  for (const s of [-1, 1]) {
    let z = -260;
    while (z < 260) {
      const prof = 10 + r() * 12, larg = 8 + r() * 14, alt = 10 + r() * 38;
      const f = fachadas[Math.floor(r() * fachadas.length)];
      const t = f.t.clone(), e = f.e.clone(); t.needsUpdate = e.needsUpdate = true;
      t.repeat.set(larg / 12, alt / 51); e.repeat.copy(t.repeat);
      const mat = new THREE.MeshStandardMaterial({ map: t, emissive: 0xffffff, emissiveMap: e, emissiveIntensity: 1.1, roughness: 0.6 });
      const pr = new THREE.Mesh(new THREE.BoxGeometry(prof, alt, larg), mat);
      pr.position.set(s * (LARG / 2 + 4 + prof / 2), alt / 2, z + larg / 2); g.add(pr);
      z += larg + 0.4;
    }
  }

  // postes de luz (todos com lampada acesa; so os mais perto do carro iluminam de verdade)
  const posteMat = new THREE.MeshStandardMaterial({ color: 0x2a2c2f, roughness: 0.5, metalness: 0.7 });
  const lampMat = new THREE.MeshBasicMaterial({ color: 0xffd8a0 });
  for (const s of [-1, 1]) {
    for (let z = -240; z <= 240; z += 24) {
      const zz = z + (s > 0 ? 12 : 0);
      const poste = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.11, 7, 8), posteMat); poste.position.set(s * (LARG / 2 + 0.6), 3.5, zz); g.add(poste);
      const braco = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.08, 0.08), posteMat); braco.position.set(s * (LARG / 2 - 0.25), 6.95, zz); g.add(braco);
      const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.08, 0.25), lampMat); lamp.position.set(s * (LARG / 2 - 1.0), 6.88, zz); lamp.userData.semSombra = true; g.add(lamp);
      if (Math.abs(zz) <= 14) {
        const sp = new THREE.SpotLight(0xffd2a0, 60, 26, deg(55), 0.6, 1.6);
        sp.position.set(s * (LARG / 2 - 1.0), 6.8, zz); sp.target.position.set(s * (LARG / 2 - 2.5), 0, zz); g.add(sp, sp.target);
      }
    }
  }
  sombreia(g);
  rua.castShadow = false;
  return {
    grupo: g, ceu: false, envProprio: true,
    fundo: canvasTex(2, 512, (c, w, h) => { const gr = c.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#05070d'); gr.addColorStop(0.55, '#121a2c'); gr.addColorStop(1, '#2a2430'); c.fillStyle = gr; c.fillRect(0, 0, w, h); }),
    neblina: new THREE.Fog(0x161a26, 60, 260),
    luz: { 'sol-az': 140, 'sol-el': 38, 'sol-int': 0.45, 'sol-k': 9000, amb: 0.22, env: 0.9, expo: 1.15 },
    update() {},
  };
}
const deg = THREE.MathUtils.degToRad;
