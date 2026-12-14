# Loja VR Control4

Protótipo de loja de roupas em WebXR (Three.js): desktop (teclado/mouse) e botão **Entrar em VR**.
Loja no ar: https://viniciuswnbr.github.io/loja-vr/

As araras, as peças, os preços e as fotos vêm do arquivo **`catalogo.json`**. Para trocar ou adicionar produto **não é preciso mexer no código**.

## Como o lojista adiciona um produto

1. **Guarde a foto** (a que chegou pelo WhatsApp serve) na pasta `produtos/`.
   - Prefira foto da peça inteira, em pé ou aberta sobre fundo liso, na vertical (proporção 3:4).
   - Formato `.jpg` ou `.png`, nome sem espaço nem acento (`camiseta-verde.jpg`) e, de preferência, até ~500 KB.
2. **Abra `catalogo.json`** e copie um bloco de produto dentro de `"produtos"`. Edite os campos:

```json
{
  "id": "camiseta-verde",
  "nome": "Camiseta Verde Lisa",
  "preco": 89.9,
  "categoria": "Camisetas",
  "tipo": "camisa",
  "foto": "produtos/camiseta-verde.jpg",
  "cor": "#2fb36d",
  "modelo3d": "modelos/corpo-homem.glb"
}
```

| Campo | O que é |
|---|---|
| `id` | Identificador único, sem espaços. |
| `nome` | Nome que aparece na etiqueta, na lista e no provador. |
| `preco` | Número com ponto (`89.9`) ou texto pronto (`"R$ 89,90"`). |
| `categoria` | Define a arara: peças com a mesma categoria ficam juntas (3 por arara; passou disso abre outra arara). Categoria nova = arara nova. |
| `tipo` | Forma do modelo de reserva: `camisa`, `blusa`, `casaco`, `vestido`, `jeans`, `short` ou `tenis`. Se faltar, é deduzido da categoria/nome. |
| `foto` | Caminho (`produtos/arquivo.jpg`) ou URL `https://...`. Vazio (`""`) = sem foto. |
| `cor` | Cor de reserva (`#rrggbb`). Usada se não houver foto ou se ela não carregar. |
| `modelo3d` | **Opcional.** Corpo 3D do provador: `modelos/corpo-homem.glb`, `modelos/corpo-mulher.glb` ou `modelos/corpo-vestido.glb` (ver `MODELOS-3D.md`). Vazio/ausente = tipo deduzido; se o arquivo não carregar, volta ao manequim reserva. |
| `whatsapp` | **Fora dos produtos**, no topo do `catalogo.json`: telefone que recebe o pedido, só números (com DDI), ex. `"5511999999999"` (55 = Brasil + DDD 11 + número). Vazio = o botão "Pedir orçamento" abre o WhatsApp sem destinatário (a pessoa escolhe/envia). **Atenção:** o repo é público — só coloque um número comercial que possa ficar visível. |

3. **Vírgulas:** todo produto termina com `,` exceto o último da lista. Confira o JSON em https://jsonlint.com.
4. **Publicar:** envie `catalogo.json` e a foto (commit + push no GitHub, ou "Add file → Upload files" no site do GitHub). Em ~1 minuto a loja atualiza (use Ctrl+F5 se vir a versão antiga).

Para **remover**, apague o bloco do produto. Para **trocar a foto**, substitua o arquivo em `produtos/` (ou mude o campo `foto`).

## O que o cliente vê
- A foto aparece como a peça pendurada na arara, com a etiqueta de preço.
- Clique na peça (ou na lista à esquerda) para pegá-la; no **Provador** a foto aparece em destaque (cartão na tela e painel na parede) e a peça veste o manequim.
- Sem foto, a loja usa o modelo 3D colorido com a `cor` de reserva.
- **Provador (Etapa 5):** o corpo humano 3D (GLB gratuito CC0, ver `MODELOS-3D.md`) veste a peça selecionada, com a cor do produto; teclas **M/F/V** trocam o corpo (Homem/Mulher/Vestido) dentro do provador. Se o modelo não carregar, o provador volta ao manequim anterior automaticamente.
- **Estampa personalizada (no Provador):** o painel à direita, "🎨 Estampa personalizada", permite **enviar a própria arte** (PNG/JPG, só no navegador — nada vai para servidor) ou usar uma das 3 artes de exemplo. Dá para ajustar **tamanho** (pequena/média/grande), **posição** (peito/centro) e **cor da peça base** (branca, preta, azul, vermelha) sem perder a arte. A prévia aparece no painel, no quadro 3D do provador e no manequim diante do espelho (vale para camisetas, blusas, casacos e vestidos; em outras peças o preview 2D continua valendo).
- **Pedir orçamento:** o botão verde monta a mensagem pronta (peça, cor, estampa com tamanho/posição e preço do catálogo) e abre o WhatsApp pelo link `wa.me` com o número do campo `whatsapp` do `catalogo.json`. A arte em si **não** é anexada (o site não tem servidor): a mensagem diz "vou enviar a arte por aqui" para a pessoa anexar o arquivo na conversa.

## Rodar localmente
O catálogo é carregado por `fetch`, então abra por um servidor (não por `file://`):

```
python -m http.server 8000
# http://localhost:8000
```

## Controles (desktop)
WASD/Setas mover · mouse girar · scroll zoom · clique/Espaço pegar/deixar · T trocar peça no provador · R resetar.

## Notas
- Custo zero: site estático no GitHub Pages, Three.js via CDN. Nenhum segredo no repositório (é público): não coloque chaves nem dados de clientes.
- Fotos de exemplo geradas por IA, só para demonstração.
