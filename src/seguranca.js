// Regras de seguranca compartilhadas pelas duas paginas.
export const SKIN_MAX_MB = 20;          // tamanho maximo do arquivo da skin
export const SKIN_MAX_PX = 4096;        // largura/altura maxima da skin
export const FOTO_MAX_LARGURA = 7680;   // foto exportada: no maximo ~8K de largura

const ASSINATURA_PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

// Confere se o arquivo e um PNG de verdade (pelos bytes, nao pela extensao), dentro dos limites.
// Retorna { bmp } se estiver ok, ou { erro } com a mensagem para o usuario.
export async function lerSkin(file) {
  if (!file) return { erro: 'Nenhum arquivo escolhido.' };
  if (file.size > SKIN_MAX_MB * 1024 * 1024) return { erro: `A skin tem ${(file.size / 1048576).toFixed(1)} MB. O máximo é ${SKIN_MAX_MB} MB.` };
  const cab = new Uint8Array(await file.slice(0, 8).arrayBuffer());
  if (cab.length < 8 || ASSINATURA_PNG.some((b, i) => cab[i] !== b)) return { erro: 'O arquivo precisa ser uma imagem PNG.' };
  // le largura/altura direto do cabecalho (IHDR) antes de decodificar a imagem inteira
  const ihdr = new DataView(await file.slice(16, 24).arrayBuffer());
  const w = ihdr.getUint32(0), h = ihdr.getUint32(4);
  if (w > SKIN_MAX_PX || h > SKIN_MAX_PX) return { erro: `A skin tem ${w}×${h}. O máximo é ${SKIN_MAX_PX}×${SKIN_MAX_PX}.` };
  try {
    const bmp = await createImageBitmap(file, { imageOrientation: 'none' });
    return { bmp };
  } catch { return { erro: 'Não foi possível ler a imagem.' }; }
}
