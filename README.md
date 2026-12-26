# Sparking GT3 · Livery Viewer

Site estático para visualizar skins (PNG, qualquer resolução) nos carros GT3 do mod Sparking GT3 do rFactor 1, em 3D, no navegador.

- `index.html`, `style.css`, `src/main.js` — o site (Three.js via CDN, sem build).
- `cars.json` — lista de carros; `skinMaterial` é o material do .gmt que recebe a skin.
- `models/` — modelos convertidos (.glb).
- `tools/` — conversão do jogo para .glb (Python + numpy + Pillow):
  ```
  python3 tools/convert_car.py "<pasta do carro>" models/<id>.glb
  ```
  Lê o `*Graphics.gen`, pega as malhas do maior LOD (sem piloto, capacete e cockpit) e centraliza as rodas nos arcos automaticamente
  (ajuste manual: `--front` / `--rear` em metros, + = para trás).
  A faixa do para-brisa fica igual à do mod (Lamborghini: `--faixa-sem-verde`, que pinta de preto as laterais verdes; Audi: `--vidro-motor`, que deixa transparente o vidro do motor, que vem preto na textura da faixa; Acura: `--faixa-da-skin "<pasta do carro>/GRADIENT RACING/acura_nsx_imsa_2466.dds"`, porque a faixa vem pintada na skin). Opcional: `--banner "NOME"` troca por fundo preto com o nome em branco.
  Acura, Aston Martin, Corvette e Toyota não têm faixa própria e ficaram como no mod (`--gerar-faixa` cria uma sobre o vidro, se quiser).
  As malhas usadas são as que o jogo mostra a 5 m no detalhe máximo (lidas do `*Graphics.gen`).
  Fonte: Poppins Bold (`tools/fonts`, licença SIL Open Font License).

Rodar localmente: `python -m http.server` na raiz e abrir http://localhost:8000.
O Three.js (r170, licença MIT) fica em `vendor/three`, sem depender de CDN.
Deploy: importar o repositório na Vercel (Framework preset: Other, sem build).

A carroceria (material `WCCARBODY`) sai preta, sem a skin padrão do mod; o site aplica a skin enviada.

## Modo Scapes (`scapes.html`)
Página separada para fotos e vídeos de apresentação da pintura:
- câmera em órbita ou livre (WASD, Q/E, Shift), ângulos prontos e lente de 14 a 200 mm;
- trajeto de câmera por pontos, com gravação automática do trajeto;
- cenários: estúdio, céu aberto, cor/degradê e três cenários 3D prontos (praia, box do pit e rua da cidade à noite), em `src/cenarios.js`;
- luz do sol (direção, altura, força, temperatura) com sombra, luz ambiente e presets;
- efeitos: exposição, curva de cor, contraste, saturação, desfoque de fundo, bloom e vinheta;
- esterço das rodas dianteiras e giro automático do carro;
- captura: foto PNG (1x/2x/4x) e vídeo de até 15 s (MP4 ou WebM, conforme o navegador). H esconde o painel.

## Segurança
- skin: só PNG de verdade (conferido pelos bytes), até 20 MB e no máximo 4096×4096 (`src/seguranca.js`);
- tudo roda no navegador: a skin não é enviada para nenhum servidor;
- foto exportada com no máximo ~8K de largura; vídeo de até 15 s, que para se a aba sair da tela;
- `vercel.json` com cabeçalhos de segurança (CSP só com o próprio site, sem iframe de outros sites, sem câmera/microfone/localização).
  Se mudar o `<script type="importmap">` das páginas, atualize o hash dele no CSP do `vercel.json`.
