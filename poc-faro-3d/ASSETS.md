# Assets — PoC Faro 3D

Todos os assets desta PoC são locais em `poc-faro-3d/` e gratuitos, baixados diretamente de fontes públicas.

| Arquivo | Descrição | Fonte original | Licença | Tamanho |
|---|---|---|---|---|
| `camiseta.glb` | Camiseta ghost mannequin com dobras realistas, mapa normal de trama (`normalTexture` com tiling 8×8), `occlusionTexture` (AO das dobras) e UV limpo sem sobreposição entre frente e costas | [adrianhajdin/project_threejs_ai](https://github.com/adrianhajdin/project_threejs_ai/blob/main/client/public/shirt_baked.glb) (também espelhado em [Starklord17/threejs-t-shirt](https://github.com/Starklord17/threejs-t-shirt)) | Repositório público open-source (sem arquivo `LICENSE` explícito na origem; uso educacional/PoC) | 1.048.108 bytes (~1,00 MB) |
| `studio.hdr` | HDRI 1K de estúdio (`studio_small_09_1k.hdr`) para iluminação IBL realista | [Poly Haven — studio_small_09](https://polyhaven.com/a/studio_small_09) (`https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/1k/studio_small_09_1k.hdr`) | **CC0 1.0** (Domínio Público) | 1.615.248 bytes (~1,54 MB) |

## Mapeamento UV (`camiseta.glb`)
- **Frente (peito)**: `U ∈ [0.13, 0.39]`, `V ∈ [0.15, 0.62]` (centro do peito em `U ≈ 0.257`, `V ≈ 0.295`), `flipY = false`.
- **Costas**: ilha UV separada (`U ∈ [0.69, 0.80]`), garantindo que a estampa frontal nunca duplique nas costas.
- **Trama e dobras**: preservadas via `normalMap` original + `aoMap` original + composição `multiply` sobre o `CanvasTexture` 1024×1024.
